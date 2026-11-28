"""Coerced model output is flagged; cited-pages context selects only relevant pages."""

import pytest

from app.agents.evidence import cited_pages_block, specialist_prompt
from app.config import settings
from app.llm.run_context import run_scope
from app.orchestrator.bundle import default_agents
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import AnalyzeRequest, ExtractedCommitment
from app.schemas.documents import DocumentInput, PageText
from tests.fixtures.northwind import NORTHWIND_DOCUMENTS
from tests.support.scenario_handlers import northwind_script_handlers
from tests.support.scripted_llm import ScriptedLLMClient


@pytest.mark.asyncio
async def test_coerced_values_surface_as_quality_flags(enable_ai):
    handlers = northwind_script_handlers()
    original_engineering = handlers["engineering"]

    def engineering(user):
        data = original_engineering(user)
        data["findings"][0]["timeline_risk"] = "catastrophic"
        return data

    handlers["engineering"] = engineering
    llm = ScriptedLLMClient(handlers)
    result = await WorkflowOrchestrator(agents=default_agents(llm), llm=llm).run_analysis(
        AnalyzeRequest(project_id="n", documents=NORTHWIND_DOCUMENTS)
    )
    coerced = [f for f in result.quality_flags if f.code == "coerced_output"]
    assert any(
        f.agent_id == "engineering" and "timeline_risk" in f.message and "catastrophic" in f.message
        for f in coerced
    )
    assert result.engineering[0].timeline_risk == "unknown"


def test_no_flags_outside_a_run():
    ExtractedCommitment.model_validate(
        {
            "commitment_id": "C",
            "title": "t",
            "description": "d",
            "category": "weird",
            "source_document": "a",
            "source_pages": [1],
            "evidence_snippet": "s",
            "evidence_type": "nonsense",
        }
    )


DOCS = [
    DocumentInput(name="a.pdf", pages=[PageText(page=i, text=f"page {i} " + "x" * 500) for i in range(1, 21)]),
    DocumentInput(name="b.pdf", pages=[PageText(page=1, text="b1 " + "y" * 500)]),
]


def _c(cid, doc, pages):
    return ExtractedCommitment(
        commitment_id=cid,
        title="t",
        description="d",
        source_document=doc,
        source_pages=pages,
        evidence_snippet="s",
        evidence_type="fact",
    )


def test_cited_pages_block_selects_cited_and_neighbour_pages_only():
    block = cited_pages_block(DOCS, [_c("C1", "a.pdf", [10])], max_chars=100_000)
    assert "[Page 9]" in block and "[Page 10]" in block and "[Page 11]" in block
    assert "[Page 8]" not in block and "[Page 12]" not in block and "b.pdf" not in block


def test_cited_pages_block_falls_back_to_full_context_when_reference_unresolved():
    block = cited_pages_block(DOCS, [_c("C1", "missing.pdf", [1])], max_chars=100_000)
    assert "[Page 20]" in block and "b.pdf" in block


def test_specialist_prompt_cited_mode_is_smaller(monkeypatch):
    commitments = [_c("C1", "a.pdf", [3]), _c("C2", "b.pdf", [1])]
    full = specialist_prompt(DOCS, commitments, agent_id="architecture")
    monkeypatch.setattr(settings, "specialist_context", "cited_pages")
    with run_scope(token_budget=1, timeout_seconds=60):
        cited = specialist_prompt(DOCS, commitments, agent_id="architecture")
    assert len(cited) < len(full) / 3
    assert "[Page 3]" in cited and "b1" in cited
