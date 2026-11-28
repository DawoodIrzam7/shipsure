import asyncio

from langgraph.graph.state import CompiledStateGraph

from app.config import settings
from app.llm.client import LLMClient
from app.llm.run_context import RunContext, run_scope
from app.llm.usage_ledger import UsageLedger
from app.orchestrator.bundle import AgentBundle, default_agents
from app.orchestrator.langgraph_workflow import build_shipsure_graph
from app.orchestrator.state import WorkflowState
from app.schemas.analysis import (
    AgentStep,
    AgentStepStatus,
    AnalyzeRequest,
    AnalyzeResponse,
    ImpactRequest,
    ImpactResponse,
    QualityFlag,
    TokenUsageSummary,
)
from app.agents.remediation import RemediationPlannerAgent
from app.quality.impact_diff import diff_ledgers
from app.schemas.documents import DocumentInput
from app.schemas.recommendations import RecommendationsRequest, RecommendationsResponse


def bounded_char_count(documents: list[DocumentInput], max_total: int) -> int:
    total = 0
    for doc in documents:
        for page in doc.pages:
            total += len(page.text)
            if total > max_total:
                return total
    return total


def estimate_run_tokens(total_chars: int) -> int:
    """Upper-bound estimate of one run before any spend (inputs + max outputs, no retries)."""
    specialist_in = min(settings.specialist_char_budget, total_chars) // 4 + 3_000
    audit_in = (
        min(settings.audit_evidence_char_budget, total_chars) + settings.audit_findings_char_budget
    ) // 4 + 3_000
    return (
        total_chars // 4
        + settings.max_output_tokens_extract
        + 3 * (specialist_in + settings.max_output_tokens_specialist)
        + audit_in
        + settings.max_output_tokens_audit
    )


def initial_agent_steps(agents: AgentBundle) -> list[AgentStep]:
    return [
        AgentStep(agent_id="extract", label=agents.extract.label, status=AgentStepStatus.PENDING),
        AgentStep(
            agent_id="architecture",
            label=agents.architecture.label,
            status=AgentStepStatus.PENDING,
        ),
        AgentStep(
            agent_id="engineering",
            label=agents.engineering.label,
            status=AgentStepStatus.PENDING,
        ),
        AgentStep(
            agent_id="dependencies",
            label=agents.dependencies.label,
            status=AgentStepStatus.PENDING,
        ),
        AgentStep(agent_id="audit", label=agents.audit.label, status=AgentStepStatus.PENDING),
    ]


def _enrich_steps_from_ledger(steps: list[AgentStep], ledger: UsageLedger) -> None:
    """Sum every call per agent (retries included), not just the last one."""
    for step in steps:
        records = [r for r in ledger.calls if r.agent_id == step.agent_id]
        if not records:
            continue
        step.model = records[-1].model
        step.llm_calls = len(records)
        step.prompt_tokens = sum(r.usage.prompt_tokens for r in records)
        step.completion_tokens = sum(r.usage.completion_tokens for r in records)
        step.total_tokens = sum(r.usage.total_tokens for r in records)


def _usage_summary(ledger: UsageLedger) -> TokenUsageSummary | None:
    if not ledger.calls:
        return None
    data = ledger.to_dict()
    return TokenUsageSummary(
        total_tokens=int(data["total_tokens"]),
        by_agent=list(data["by_agent"]),
    )


class WorkflowOrchestrator:
    """LangGraph-backed multi-agent workflow (extract → specialists → audit).

    Stateless across requests: all per-run state lives in a RunContext.
    """

    def __init__(self, agents: AgentBundle | None = None, llm: LLMClient | None = None):
        self._llm = llm or LLMClient()
        self.agents = agents or default_agents(self._llm)
        self.recommender = RemediationPlannerAgent(self._llm)
        self._graph: CompiledStateGraph = build_shipsure_graph(self.agents)

    def _ensure_ai_enabled(self) -> None:
        if not settings.ai_enabled:
            raise RuntimeError("AI execution is disabled for this deployment")

    async def _execute(
        self,
        project_id: str,
        documents: list[DocumentInput],
        change_description: str | None,
    ) -> AnalyzeResponse:
        self._ensure_ai_enabled()
        with run_scope(
            token_budget=settings.max_tokens_per_workflow,
            timeout_seconds=settings.request_timeout_seconds,
        ) as ctx:
            initial: WorkflowState = {
                "project_id": project_id,
                "documents": documents,
                "change_description": change_description,
                "agent_steps": initial_agent_steps(self.agents),
            }
            final = await asyncio.wait_for(
                self._graph.ainvoke(initial),
                timeout=settings.request_timeout_seconds,
            )
            if final.get("workflow_error"):
                raise RuntimeError(final["workflow_error"])
            return _build_response(project_id, final, ctx)

    async def run_analysis(self, request: AnalyzeRequest) -> AnalyzeResponse:
        return await self._execute(request.project_id, request.documents, None)

    async def run_impact(self, request: ImpactRequest) -> ImpactResponse:
        analysis = await self._execute(
            request.project_id, request.documents, request.change_description
        )
        diff = diff_ledgers(request.previous_ledger, analysis.ledger)
        return ImpactResponse(
            project_id=request.project_id,
            change_description=request.change_description,
            analysis=analysis,
            status_changes=diff.status_changes,
            added=diff.added,
            removed=diff.removed,
            unchanged_count=diff.unchanged_count,
        )

    async def run_recommendations(self, request: RecommendationsRequest) -> RecommendationsResponse:
        self._ensure_ai_enabled()
        with run_scope(
            token_budget=settings.max_tokens_per_workflow,
            timeout_seconds=settings.request_timeout_seconds,
        ) as ctx:
            response = await asyncio.wait_for(
                self.recommender.run(request),
                timeout=settings.request_timeout_seconds,
            )
            response.run_id = ctx.run_id
            response.token_usage = _usage_summary(ctx.ledger)
            response.warnings = list(ctx.warnings)
            response.quality_flags = [QualityFlag(**f) for f in ctx.quality_flags]
            return response


def _build_response(project_id: str, final: WorkflowState, ctx: RunContext) -> AnalyzeResponse:
    steps = final["agent_steps"]
    _enrich_steps_from_ledger(steps, ctx.ledger)
    failed = [
        s.agent_id
        for s in steps
        if s.status in (AgentStepStatus.FAILED, AgentStepStatus.SKIPPED)
    ]
    return AnalyzeResponse(
        project_id=project_id,
        run_id=ctx.run_id,
        commitments=final["commitments"],
        architecture=final.get("architecture") or [],
        engineering=final.get("engineering") or [],
        dependencies=final.get("dependencies") or [],
        ledger=final["ledger"],
        agent_steps=steps,
        token_usage=_usage_summary(ctx.ledger),
        partial=bool(failed),
        failed_agents=failed,
        warnings=list(ctx.warnings),
        quality_flags=[QualityFlag(**f) for f in ctx.quality_flags],
    )
