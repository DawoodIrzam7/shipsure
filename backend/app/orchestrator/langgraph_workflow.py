"""LangGraph: extract → parallel specialists (3 nodes) → adversarial audit."""

import time
from typing import Callable

from langgraph.graph import END, START, StateGraph

from app.agents.auditor import SPECIALISTS, AuditInput, unverified_entry
from app.orchestrator.bundle import AgentBundle
from app.orchestrator.state import WorkflowState
from app.quality.grounding import apply_grounding_policy, ground_commitments
from app.schemas.analysis import AgentStep, AgentStepStatus


def _set_step(
    steps: list[AgentStep],
    agent_id: str,
    status: AgentStepStatus,
    *,
    error: str | None = None,
    duration_ms: int | None = None,
) -> None:
    for step in steps:
        if step.agent_id == agent_id:
            step.status = status
            step.error = error
            if duration_ms is not None:
                step.duration_ms = duration_ms
            break


def _copy_steps(state: WorkflowState) -> list[AgentStep]:
    return [s.model_copy() for s in (state.get("agent_steps") or [])]


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)


def build_shipsure_graph(agents: AgentBundle) -> Callable:
    async def extract_node(state: WorkflowState) -> WorkflowState:
        steps = _copy_steps(state)
        started = time.perf_counter()
        try:
            commitments = await agents.extract.run(
                state["documents"],
                change_description=state.get("change_description"),
            )
            if not commitments:
                raise ValueError("Extractor returned no commitments")
            commitments = ground_commitments(commitments, state["documents"])
            _set_step(
                steps, "extract", AgentStepStatus.COMPLETED, duration_ms=_elapsed_ms(started)
            )
            return {"commitments": commitments, "agent_steps": steps}
        except Exception as e:
            _set_step(
                steps,
                "extract",
                AgentStepStatus.FAILED,
                error=str(e),
                duration_ms=_elapsed_ms(started),
            )
            return {"agent_steps": steps, "workflow_error": f"extract: {e}"}

    def specialist_node(agent_id: str):
        agent = getattr(agents, agent_id)

        async def node(state: WorkflowState) -> WorkflowState:
            if state.get("workflow_error") or not state.get("commitments"):
                return {agent_id: []}
            started = time.perf_counter()
            error: str | None = None
            try:
                findings = await agent.run((state["documents"], state["commitments"]))
                if not findings:
                    error = "No findings returned"
            except Exception as e:
                findings, error = [], str(e) or type(e).__name__
            update: WorkflowState = {
                agent_id: findings,
                "agent_durations": {agent_id: _elapsed_ms(started)},
            }
            if error:
                update["agent_errors"] = {agent_id: error}
            return update

        return node

    async def audit_node(state: WorkflowState) -> WorkflowState:
        steps = _copy_steps(state)
        if state.get("workflow_error"):
            _set_step(steps, "audit", AgentStepStatus.SKIPPED, error="Prior agent failed")
            for aid in SPECIALISTS:
                _set_step(steps, aid, AgentStepStatus.SKIPPED, error="Prior agent failed")
            return {"ledger": [], "agent_steps": steps}

        errors = state.get("agent_errors") or {}
        durations = state.get("agent_durations") or {}
        for aid in SPECIALISTS:
            if aid in errors:
                _set_step(
                    steps, aid, AgentStepStatus.FAILED, error=errors[aid], duration_ms=durations.get(aid)
                )
            else:
                _set_step(steps, aid, AgentStepStatus.COMPLETED, duration_ms=durations.get(aid))

        started = time.perf_counter()
        commitments = state["commitments"]
        try:
            ledger = await agents.audit.run(
                AuditInput(
                    documents=state["documents"],
                    commitments=commitments,
                    architecture=state.get("architecture") or [],
                    engineering=state.get("engineering") or [],
                    dependencies=state.get("dependencies") or [],
                    change_description=state.get("change_description"),
                    unavailable_reviews=[aid for aid in SPECIALISTS if aid in errors],
                )
            )
            _set_step(steps, "audit", AgentStepStatus.COMPLETED, duration_ms=_elapsed_ms(started))
        except Exception as e:
            _set_step(
                steps, "audit", AgentStepStatus.FAILED, error=str(e), duration_ms=_elapsed_ms(started)
            )
            ledger = [unverified_entry(c, f"Audit agent failed: {e}") for c in commitments]
        return {"ledger": apply_grounding_policy(ledger, commitments), "agent_steps": steps}

    graph = StateGraph(WorkflowState)
    graph.add_node("extract", extract_node)
    for aid in SPECIALISTS:
        graph.add_node(aid, specialist_node(aid))
    graph.add_node("audit", audit_node)

    graph.add_edge(START, "extract")
    for aid in SPECIALISTS:
        graph.add_edge("extract", aid)
    graph.add_edge(list(SPECIALISTS), "audit")
    graph.add_edge("audit", END)

    return graph.compile()
