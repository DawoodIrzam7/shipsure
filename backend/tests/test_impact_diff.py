"""Change Impact: matching across runs must not rely on model-assigned commitment IDs."""

import pytest

from app.orchestrator.bundle import default_agents
from app.orchestrator.workflow import WorkflowOrchestrator
from app.quality.grounding import stable_key_for
from app.quality.impact_diff import diff_ledgers
from app.schemas.analysis import AnalyzeRequest, CommitmentStatus, ImpactRequest, LedgerCommitment
from tests.fixtures.northwind import NORTHWIND_DOCUMENTS
from tests.support.scenario_handlers import northwind_script_handlers
from tests.support.scripted_llm import ScriptedLLMClient


def row(cid, snippet, status=CommitmentStatus.SUPPORTED, title="t", doc="proposal.pdf", key=True):
    return LedgerCommitment(
        commitment_id=cid,
        title=title,
        description="d",
        source_document=doc,
        source_pages=[1],
        evidence_snippet=snippet,
        evidence_type="fact",
        status=status,
        confidence="high",
        risk="r",
        recommendation="x",
        audit_notes=f"note for {cid}",
        stable_key=stable_key_for(doc, snippet) if key else None,
    )


def test_stable_key_ignores_model_ids_and_formatting():
    assert stable_key_for("Proposal.pdf", "Within 12 weeks.") == stable_key_for("proposal", "within 12 weeks")


def test_reused_ids_for_different_commitments_are_not_confused():
    previous = [row("CMT-001", "within 12 weeks"), row("CMT-002", "99.9% monthly availability")]
    current = [
        row("CMT-001", "99.9% monthly availability", status=CommitmentStatus.UNSUPPORTED),
        row("CMT-002", "within 12 weeks"),
    ]
    diff = diff_ledgers(previous, current)
    assert diff.unchanged_count == 1
    assert len(diff.status_changes) == 1
    change = diff.status_changes[0]
    assert change.match == "stable_key"
    assert change.previous_commitment_id == "CMT-002" and change.commitment_id == "CMT-001"
    assert change.previous_evidence.evidence_snippet == "99.9% monthly availability"
    assert change.new_status == CommitmentStatus.UNSUPPORTED


def test_added_and_removed_commitments_are_reported_with_evidence():
    previous = [row("A", "within 12 weeks"), row("B", "SSO and MFA for all users")]
    current = [row("X", "within 12 weeks"), row("Y", "Dynamics 365 integration added")]
    diff = diff_ledgers(previous, current)
    assert [d.evidence.evidence_snippet for d in diff.added] == ["Dynamics 365 integration added"]
    assert [d.commitment_id for d in diff.removed] == ["B"]
    assert diff.removed[0].evidence.source_document == "proposal.pdf"


def test_slightly_different_quote_matches_by_similarity():
    previous = [row("A", "go-live within 12 weeks of signature", title="12 week delivery", key=False)]
    current = [
        row("Z", "go live within 12 weeks of contract signature", title="12-week delivery",
            status=CommitmentStatus.PARTIALLY_SUPPORTED)
    ]
    diff = diff_ledgers(previous, current)
    assert not diff.added and not diff.removed
    assert diff.status_changes[0].match == "similar"


def test_same_quote_in_different_documents_does_not_match():
    diff = diff_ledgers([row("A", "within 12 weeks", doc="a.pdf")], [row("A", "within 12 weeks", doc="b.pdf")])
    assert len(diff.added) == 1 and len(diff.removed) == 1


def test_legacy_baseline_without_stable_keys_still_matches():
    previous = [row("OLD-7", "within 12 weeks", key=False)]
    current = [row("NEW-1", "within 12 weeks", status=CommitmentStatus.UNSUPPORTED)]
    diff = diff_ledgers(previous, current)
    assert diff.status_changes[0].match == "stable_key"


@pytest.mark.asyncio
async def test_impact_endpoint_logic_returns_full_diff(enable_ai):
    llm = ScriptedLLMClient(northwind_script_handlers())
    orch = WorkflowOrchestrator(agents=default_agents(llm), llm=llm)
    base = await orch.run_analysis(AnalyzeRequest(project_id="n", documents=NORTHWIND_DOCUMENTS))
    assert all(r.stable_key for r in base.ledger)
    previous = [r.model_copy(update={"commitment_id": f"OLD-{i}"}) for i, r in enumerate(base.ledger)]
    previous[0] = previous[0].model_copy(update={"status": CommitmentStatus.SUPPORTED})
    previous.append(row("GONE", "a commitment that no longer exists anywhere"))
    impact = await orch.run_impact(
        ImpactRequest(
            project_id="n",
            change_description="Add Dynamics 365 integration",
            documents=NORTHWIND_DOCUMENTS,
            previous_ledger=previous,
        )
    )
    assert impact.unchanged_count == len(base.ledger) - 1
    assert len(impact.status_changes) == 1 and impact.status_changes[0].previous_commitment_id == "OLD-0"
    assert [d.commitment_id for d in impact.removed] == ["GONE"]
    assert impact.added == []
