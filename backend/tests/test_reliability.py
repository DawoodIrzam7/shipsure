"""Regression tests for the production-hardening audit findings (no network, no LLM)."""

import asyncio
import json

import pytest
from fastapi.testclient import TestClient

import app.agents.llm_support as llm_support
import app.routers.projects as projects_router
from app.agents.architecture import ArchitectureReviewerAgent
from app.agents.auditor import AdversarialAuditorAgent, AuditInput, findings_block
from app.agents.dependencies import DependencyInvestigatorAgent
from app.agents.engineering import EngineeringEstimatorAgent
from app.agents.evidence import format_documents_block, page_ranges
from app.agents.extractor import CommitmentExtractorAgent
from app.config import settings
from app.llm.client import LLMClient, ProviderError
from app.llm.run_context import BudgetExceededError, DeadlineExceededError, run_scope
from app.llm.usage_ledger import TokenUsage
from app.main import app
from app.orchestrator.bundle import AgentBundle
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import (
    AnalyzeRequest,
    ArchitectureFinding,
    CommitmentStatus,
    DependencyFinding,
    EngineeringFinding,
    ExtractedCommitment,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput, PageText
from app.schemas.llm_outputs import ExtractOutput
from app.security.limits import run_limiter
from tests.fixtures.northwind import NORTHWIND_DOCUMENTS
from tests.support.scenario_handlers import northwind_script_handlers
from tests.support.scripted_llm import ScriptedLLMClient

DOCS = [DocumentInput(name="a.pdf", pages=[PageText(page=1, text="We deliver in 12 weeks.")])]


def commitment(cid: str = "CMT-001") -> ExtractedCommitment:
    return ExtractedCommitment(
        commitment_id=cid,
        title="t",
        description="d",
        source_document="a.pdf",
        source_pages=[1],
        evidence_snippet="We deliver in 12 weeks",
        evidence_type="fact",
    )


def ledger_row(c: ExtractedCommitment) -> LedgerCommitment:
    return LedgerCommitment(
        commitment_id=c.commitment_id,
        title=c.title,
        description=c.description,
        source_document=c.source_document,
        source_pages=c.source_pages,
        evidence_snippet=c.evidence_snippet,
        evidence_type=c.evidence_type,
        status=CommitmentStatus.SUPPORTED,
        confidence="high",
        risk="r",
        recommendation="x",
    )


def build(
    llm: LLMClient,
    *,
    delays: dict[str, float] | None = None,
    fail: set[str] | None = None,
    events: list[str] | None = None,
    audit_inputs: list[AuditInput] | None = None,
) -> WorkflowOrchestrator:
    delays = delays or {}
    fail = fail or set()
    events = events if events is not None else []

    async def step(agent_id: str) -> None:
        events.append(f"{agent_id}:start")
        await asyncio.sleep(delays.get(agent_id, 0))
        if agent_id in fail:
            raise RuntimeError(f"{agent_id} boom")
        llm.usage_ledger.record(agent_id, "m", TokenUsage(total_tokens=100))
        events.append(f"{agent_id}:end")

    class FX(CommitmentExtractorAgent):
        async def run(self, documents, *, change_description=None):
            await step("extract")
            return [commitment()]

    class FA(ArchitectureReviewerAgent):
        async def run(self, payload):
            await step("architecture")
            return [ArchitectureFinding(commitment_id="CMT-001", supports_commitment=True, summary="s")]

    class FE(EngineeringEstimatorAgent):
        async def run(self, payload):
            await step("engineering")
            return [EngineeringFinding(commitment_id="CMT-001", timeline_risk="low", summary="s")]

    class FD(DependencyInvestigatorAgent):
        async def run(self, payload):
            await step("dependencies")
            return [DependencyFinding(commitment_id="CMT-001", summary="s")]

    class FU(AdversarialAuditorAgent):
        async def run(self, payload):
            if audit_inputs is not None:
                audit_inputs.append(payload)
            await step("audit")
            return [ledger_row(c) for c in payload.commitments]

    bundle = AgentBundle(
        extract=FX(llm), architecture=FA(llm), engineering=FE(llm), dependencies=FD(llm), audit=FU(llm)
    )
    return WorkflowOrchestrator(agents=bundle, llm=llm)


@pytest.fixture(autouse=True)
def _reset_limiter():
    run_limiter.reset()
    yield
    run_limiter.reset()


# --- Ledger isolation (audit: shared singleton ledger) -------------------------------------


@pytest.mark.asyncio
async def test_concurrent_runs_have_isolated_token_ledgers(enable_ai):
    llm = LLMClient()
    orch = build(llm, delays={"extract": 0.05, "architecture": 0.1, "engineering": 0.1, "dependencies": 0.1})

    async def run(delay: float) -> int:
        await asyncio.sleep(delay)
        result = await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
        return result.token_usage.total_tokens

    a, b = await asyncio.gather(run(0.0), run(0.07))
    assert (a, b) == (500, 500)


@pytest.mark.asyncio
async def test_each_run_gets_a_distinct_run_id(enable_ai):
    orch = build(LLMClient())
    r1 = await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
    r2 = await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
    assert r1.run_id and r2.run_id and r1.run_id != r2.run_id


@pytest.mark.asyncio
async def test_per_agent_tokens_sum_all_calls(enable_ai):
    class TwoCallLLM(ScriptedLLMClient):
        async def complete_structured(self, **kwargs):
            if kwargs["agent_id"] == "extract":
                self.usage_ledger.record("extract", "m", TokenUsage(total_tokens=40))
            return await super().complete_structured(**kwargs)

    from app.orchestrator.bundle import default_agents

    llm = TwoCallLLM(northwind_script_handlers())
    result = await WorkflowOrchestrator(agents=default_agents(llm), llm=llm).run_analysis(
        AnalyzeRequest(project_id="n", documents=NORTHWIND_DOCUMENTS)
    )
    extract = next(s for s in result.agent_steps if s.agent_id == "extract")
    assert extract.total_tokens == 50 and extract.llm_calls == 2


# --- Orchestration: fan-in, partial results ------------------------------------------------


@pytest.mark.asyncio
async def test_audit_runs_once_after_all_specialists(enable_ai):
    events: list[str] = []
    orch = build(
        LLMClient(),
        delays={"architecture": 0.01, "engineering": 0.08, "dependencies": 0.04},
        events=events,
    )
    await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
    assert events.count("audit:start") == 1
    audit_at = events.index("audit:start")
    for aid in ("architecture", "engineering", "dependencies"):
        assert events.index(f"{aid}:end") < audit_at


@pytest.mark.asyncio
async def test_specialist_failure_returns_partial_results(enable_ai):
    audit_inputs: list[AuditInput] = []
    orch = build(LLMClient(), fail={"architecture"}, audit_inputs=audit_inputs)
    result = await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
    assert result.partial is True
    assert result.failed_agents == ["architecture"]
    assert len(result.engineering) == 1 and len(result.dependencies) == 1
    assert len(result.ledger) == 1
    steps = {s.agent_id: s for s in result.agent_steps}
    assert steps["architecture"].status.value == "failed"
    assert "boom" in (steps["architecture"].error or "")
    assert steps["engineering"].duration_ms is not None
    assert audit_inputs[0].unavailable_reviews == ["architecture"]


@pytest.mark.asyncio
async def test_audit_failure_marks_ledger_unverified_not_confident(enable_ai):
    orch = build(LLMClient(), fail={"audit"})
    result = await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))
    assert result.partial and result.failed_agents == ["audit"]
    row = result.ledger[0]
    assert row.status == CommitmentStatus.UNVERIFIED and row.confidence == "low"


@pytest.mark.asyncio
async def test_extract_failure_is_an_error(enable_ai):
    orch = build(LLMClient(), fail={"extract"})
    with pytest.raises(RuntimeError, match="extract"):
        await orch.run_analysis(AnalyzeRequest(project_id="p", documents=DOCS))


# --- Retries, budget, deadline -------------------------------------------------------------


class CountingLLM(LLMClient):
    def __init__(self, error: Exception | None):
        super().__init__()
        self.calls = 0
        self.error = error

    async def complete_structured(self, **kwargs):
        self.calls += 1
        if self.error:
            raise self.error
        return ExtractOutput(commitments=[]), TokenUsage(), "m"


async def _invoke(llm: LLMClient):
    return await llm_support.invoke_structured(
        llm, agent_id="extract", system="s", user="u", output_model=ExtractOutput, max_tokens=100
    )


@pytest.fixture
def no_sleep(monkeypatch):
    delays: list[float] = []

    async def fake_sleep(d):
        delays.append(d)

    monkeypatch.setattr(llm_support, "_sleep", fake_sleep)
    return delays


@pytest.mark.asyncio
async def test_non_retryable_4xx_is_not_retried(no_sleep):
    llm = CountingLLM(ProviderError("denied", status_code=403))
    with pytest.raises(ProviderError):
        await _invoke(llm)
    assert llm.calls == 1 and no_sleep == []


@pytest.mark.asyncio
async def test_retryable_errors_back_off_with_jitter(no_sleep, monkeypatch):
    monkeypatch.setattr(settings, "max_agent_retries", 2)
    llm = CountingLLM(ProviderError("busy", status_code=503))
    with pytest.raises(ProviderError):
        await _invoke(llm)
    assert llm.calls == 3
    assert len(no_sleep) == 2
    base = settings.retry_backoff_base_seconds
    assert base <= no_sleep[0] <= 2 * base and 2 * base <= no_sleep[1] <= 3 * base


@pytest.mark.asyncio
async def test_budget_is_enforced_before_spending(no_sleep):
    llm = CountingLLM(None)
    with run_scope(token_budget=50, timeout_seconds=60):
        with pytest.raises(BudgetExceededError):
            await _invoke(llm)
    assert llm.calls == 0


@pytest.mark.asyncio
async def test_no_call_started_without_enough_time_left(no_sleep):
    llm = CountingLLM(None)
    with run_scope(token_budget=10_000, timeout_seconds=1):
        with pytest.raises(DeadlineExceededError):
            await _invoke(llm)
    assert llm.calls == 0


# --- Auditor serialization, omissions -------------------------------------------------------


def test_findings_block_is_valid_json_and_keeps_every_commitment():
    commitments = [commitment(f"CMT-{i:03}") for i in range(30)]
    long = "x" * 2000
    payload = AuditInput(
        documents=DOCS,
        commitments=commitments,
        architecture=[
            ArchitectureFinding(commitment_id=c.commitment_id, supports_commitment=None, summary=long, gaps=[long] * 5)
            for c in commitments
        ],
        engineering=[],
        dependencies=[],
    )
    text = findings_block(payload, max_chars=12_000)
    data = json.loads(text)
    assert set(data) == {c.commitment_id for c in commitments}
    assert len(text) <= 12_000


@pytest.mark.asyncio
async def test_auditor_missing_verdict_becomes_unverified(enable_ai):
    def audit(_user):
        return {"ledger": [{"commitment_id": "CMT-001", "status": "Supported", "confidence": "high"}]}

    llm = ScriptedLLMClient({"audit": audit})
    payload = AuditInput(
        documents=DOCS,
        commitments=[commitment("CMT-001"), commitment("CMT-002")],
        architecture=[],
        engineering=[],
        dependencies=[],
    )
    with run_scope(token_budget=100_000, timeout_seconds=60) as ctx:
        ledger = await AdversarialAuditorAgent(llm).run(payload)
    statuses = {r.commitment_id: r.status for r in ledger}
    assert statuses == {"CMT-001": CommitmentStatus.SUPPORTED, "CMT-002": CommitmentStatus.UNVERIFIED}
    assert any(f["code"] == "audit_missing_verdict" for f in ctx.quality_flags)


def test_document_omissions_are_reported_not_silent():
    docs = [
        DocumentInput(name="a.pdf", pages=[PageText(page=i, text="y" * 100) for i in range(1, 6)]),
        DocumentInput(name="b.pdf", pages=[PageText(page=1, text="z" * 100)]),
    ]
    with run_scope(token_budget=1, timeout_seconds=60) as ctx:
        block = format_documents_block(docs, max_chars=250, agent_id="architecture")
    assert "[Page 2]" in block and "[Page 3]" not in block
    assert len(ctx.warnings) == 1
    assert "a.pdf pp. 3-5" in ctx.warnings[0] and "b.pdf p. 1" in ctx.warnings[0]


def test_page_ranges():
    assert page_ranges([1, 2, 3, 7, 9, 10]) == "pp. 1-3, 7, 9-10"
    assert page_ranges([4]) == "p. 4"


@pytest.mark.asyncio
async def test_extractor_reports_commitments_over_limit(enable_ai, monkeypatch):
    monkeypatch.setattr(settings, "max_commitments", 2)

    def extract(_user):
        return {"commitments": [commitment(f"C{i}").model_dump(mode="json") for i in range(5)]}

    with run_scope(token_budget=100_000, timeout_seconds=60) as ctx:
        result = await CommitmentExtractorAgent(ScriptedLLMClient({"extract": extract})).run(DOCS)
    assert [c.commitment_id for c in result] == ["C0", "C1"]
    assert any("3 commitment(s)" in w for w in ctx.warnings)


# --- HTTP layer: limits, timeouts, disclosure ------------------------------------------------


@pytest.fixture
def api(enable_ai, monkeypatch):
    monkeypatch.setattr(projects_router, "orchestrator", build(LLMClient()))
    return TestClient(app, raise_server_exceptions=False)


def _body(text_chars: int = 10, docs: int = 1):
    return {
        "project_id": "p",
        "documents": [
            {"name": f"d{i}.pdf", "pages": [{"page": 1, "text": "x" * text_chars}]} for i in range(docs)
        ],
    }


def test_analyze_ok_includes_new_fields(api):
    r = api.post("/api/projects/analyze", json=_body())
    assert r.status_code == 200
    data = r.json()
    assert data["run_id"] and data["partial"] is False and data["failed_agents"] == []


def test_timeout_maps_to_504(api, monkeypatch):
    monkeypatch.setattr(projects_router, "orchestrator", build(LLMClient(), delays={"extract": 1}))
    monkeypatch.setattr(settings, "request_timeout_seconds", 0.1)
    r = api.post("/api/projects/analyze", json=_body())
    assert r.status_code == 504
    assert "did not finish" in r.json()["detail"]


def test_impact_enforces_document_size_limit(api):
    body = {**_body(text_chars=20_000, docs=10), "change_description": "Add a fifth integration"}
    body["documents"][0]["pages"].append({"page": 2, "text": "x" * 20_000})
    r = api.post("/api/projects/p/impact", json=body)
    assert r.status_code == 413


def test_impact_rejects_oversized_previous_ledger(api):
    row = ledger_row(commitment()).model_dump(mode="json")
    body = {**_body(), "change_description": "change", "previous_ledger": [row] * 101}
    assert api.post("/api/projects/p/impact", json=body).status_code == 422


@pytest.mark.parametrize("pid", ["a" * 129, "../etc", "x y"])
def test_project_id_shape_is_validated(api, pid):
    assert api.post("/api/projects/analyze", json={**_body(), "project_id": pid}).status_code == 422


def test_body_size_limit(api):
    big = _body(text_chars=19_000, docs=10)
    for d in big["documents"]:
        d["pages"] = [{"page": p, "text": "x" * 19_000} for p in range(1, 17)]
    r = api.post("/api/projects/analyze", json=big)
    assert r.status_code == 413
    assert "Request body exceeds" in r.json()["detail"]


def test_rate_limit_per_client(api, monkeypatch):
    monkeypatch.setattr(settings, "max_runs_per_client_per_window", 2)
    codes = [api.post("/api/projects/analyze", json=_body()).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


@pytest.mark.asyncio
async def test_concurrency_limit(monkeypatch):
    monkeypatch.setattr(settings, "max_concurrent_runs", 1)
    async with run_limiter.slot("a"):
        with pytest.raises(Exception) as exc:
            async with run_limiter.slot("b"):
                pass
    assert getattr(exc.value, "status_code", None) == 429
    assert run_limiter.active == 0


def test_health_does_not_disclose_infrastructure(api):
    data = api.get("/api/health").json()
    assert set(data) == {"ok", "service", "ai_enabled"}


def test_ready_reports_missing_llm_config(api, monkeypatch):
    monkeypatch.setattr(settings, "litellm_api_key", None)
    r = api.get("/api/ready")
    assert r.status_code == 503 and r.json()["checks"]["llm_config"] == "missing"


def test_docs_disabled_in_vercel_production(monkeypatch):
    monkeypatch.setattr(settings, "vercel_env", "production")
    monkeypatch.setattr(settings, "expose_docs", None)
    assert settings.docs_enabled is False
    monkeypatch.setattr(settings, "vercel_env", "preview")
    assert settings.docs_enabled is True
