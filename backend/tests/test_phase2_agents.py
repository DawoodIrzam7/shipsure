import pytest

from app.agents.extractor import CommitmentExtractorAgent
from app.config import settings
from app.llm.client import LLMClient, StructuredOutputError, ensure_litellm_ready, parse_llm_json
from app.orchestrator.bundle import default_agents
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import AnalyzeRequest, CommitmentStatus
from tests.fixtures.northwind import NORTHWIND_DOCUMENTS
from tests.support.scenario_handlers import northwind_script_handlers
from tests.support.scripted_llm import ScriptedLLMClient


@pytest.fixture
def scripted_bundle(enable_ai):
    llm = ScriptedLLMClient(northwind_script_handlers())
    return default_agents(llm)


@pytest.mark.asyncio
async def test_extract_agent_validates_output(enable_ai, scripted_bundle):
    agent = scripted_bundle.extract
    commitments = await agent.run(NORTHWIND_DOCUMENTS)
    assert len(commitments) == 4
    assert commitments[0].commitment_id == "CMT-INT-4"
    assert commitments[0].source_pages == [1]
    assert commitments[0].source_document == "proposal.pdf"


@pytest.mark.asyncio
async def test_full_workflow_parallel_specialists(
    enable_ai, scripted_bundle, monkeypatch
):
    monkeypatch.setattr(
        settings, "litellm_base_url", "https://mock.test/v1"
    )
    monkeypatch.setattr(settings, "litellm_api_key", "test-key")
    orch = WorkflowOrchestrator(agents=scripted_bundle)
    result = await orch.run_analysis(
        AnalyzeRequest(project_id="northwind", documents=NORTHWIND_DOCUMENTS)
    )
    assert len(result.commitments) == 4
    assert len(result.ledger) == 4
    statuses = {row.commitment_id: row.status for row in result.ledger}
    assert statuses["CMT-TIME-12"] == CommitmentStatus.UNSUPPORTED
    assert statuses["CMT-INT-4"] == CommitmentStatus.PARTIALLY_SUPPORTED

    completed = [s for s in result.agent_steps if s.status.value == "completed"]
    assert len(completed) == 5
    assert all(s.agent_id in {"extract", "architecture", "engineering", "dependencies", "audit"} for s in completed)


def test_parse_llm_json_strips_markdown_fence():
    raw = '```json\n{"commitments": [{"commitment_id": "CMT-001"}]}\n```'
    data = parse_llm_json(raw)
    assert data["commitments"][0]["commitment_id"] == "CMT-001"


def test_schemas_tolerate_common_llm_quirks():
    from app.schemas.analysis import DependencyItem, ExtractedCommitment

    dep = DependencyItem.model_validate(
        {
            "name": "Salesforce",
            "status": "Unverified",
            "blocker_risk": "critical",
            "notes": ["API access pending", "no credentials"],
            "missing_information": "OAuth credentials",
            "source_pages": "1, 2",
            "recommended_action": None,
        }
    )
    assert dep.status == "unconfirmed"
    assert dep.blocker_risk == "high"
    assert dep.missing_information == ["OAuth credentials"]
    assert dep.source_pages == [1, 2]
    assert dep.notes == "API access pending; no credentials"
    assert dep.recommended_action == ""

    c = ExtractedCommitment.model_validate(
        {
            "commitment_id": "CMT-001",
            "title": "t",
            "description": "d",
            "category": "Timeline",
            "source_document": "a.pdf",
            "source_pages": 3,
            "evidence_snippet": "s",
            "evidence_type": "fact",
            "assumptions": None,
        }
    )
    assert c.source_pages == [3] and c.assumptions == []


@pytest.mark.parametrize(
    "raw,expected",
    [(True, True), (False, False), ("yes", True), ("No", False), ("partial", None), ("unclear", None), (None, None)],
)
def test_supports_commitment_is_tristate(raw, expected):
    from app.schemas.analysis import ArchitectureFinding

    f = ArchitectureFinding.model_validate(
        {"commitment_id": 7, "supports_commitment": raw, "summary": "s"}
    )
    assert f.supports_commitment is expected
    assert f.commitment_id == "7"


def test_llm_blocked_when_ai_disabled(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)
    with pytest.raises(RuntimeError, match="disabled"):
        ensure_litellm_ready()


@pytest.mark.asyncio
async def test_invalid_llm_json_retries_then_fails(enable_ai, monkeypatch):
    class BadLLM(LLMClient):
        async def complete_structured(self, **kwargs):  # type: ignore[override]
            raise StructuredOutputError("invalid json")

    monkeypatch.setattr(settings, "litellm_base_url", "https://mock.test/v1")
    monkeypatch.setattr(settings, "litellm_api_key", "test-key")
    agent = CommitmentExtractorAgent(BadLLM())
    with pytest.raises(StructuredOutputError):
        await agent.run(NORTHWIND_DOCUMENTS)


@pytest.mark.asyncio
async def test_change_impact_reuses_graph(enable_ai, scripted_bundle):
    from app.schemas.analysis import ImpactRequest, LedgerCommitment

    orch = WorkflowOrchestrator(agents=scripted_bundle)
    base = await orch.run_analysis(
        AnalyzeRequest(project_id="northwind", documents=NORTHWIND_DOCUMENTS)
    )
    prev = base.ledger[0]
    impact = await orch.run_impact(
        ImpactRequest(
            project_id="northwind",
            change_description="Add Dynamics 365 integration",
            documents=NORTHWIND_DOCUMENTS,
            previous_ledger=base.ledger,
        )
    )
    assert impact.change_description.startswith("Add Dynamics")
    assert isinstance(impact.analysis.ledger[0], LedgerCommitment)


@pytest.mark.asyncio
async def test_workflow_timeout(enable_ai, scripted_bundle, monkeypatch):
    monkeypatch.setattr(settings, "request_timeout_seconds", 0.001)
    orch = WorkflowOrchestrator(agents=scripted_bundle)
    with pytest.raises(Exception):
        await orch.run_analysis(
            AnalyzeRequest(project_id="t", documents=NORTHWIND_DOCUMENTS[:1])
        )