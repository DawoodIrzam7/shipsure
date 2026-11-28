"""Evidence grounding: quotes must exist on the cited page; unverifiable evidence is never confident."""

import pytest

from app.llm.run_context import run_scope
from app.quality.grounding import apply_grounding_policy, ground_commitments, normalize
from app.schemas.analysis import (
    CommitmentStatus,
    ExtractedCommitment,
    Grounding,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput, PageText

DOCS = [
    DocumentInput(
        name="Proposal.pdf",
        pages=[
            PageText(page=1, text="Executive summary.\nWe will deliver “four” integrations\u2014Salesforce, SAP."),
            PageText(page=2, text="Go-live within 12 weeks of contract signature. Availability 99.9% monthly."),
        ],
    )
]


def c(snippet: str, pages=(1,), doc: str = "Proposal.pdf", evidence_type: str = "fact") -> ExtractedCommitment:
    return ExtractedCommitment(
        commitment_id="C1",
        title="t",
        description="d",
        source_document=doc,
        source_pages=list(pages),
        evidence_snippet=snippet,
        evidence_type=evidence_type,
    )


def ground(commitment: ExtractedCommitment):
    with run_scope(token_budget=1, timeout_seconds=60) as ctx:
        result = ground_commitments([commitment], DOCS)[0]
    return result, {f["code"] for f in ctx.quality_flags}


def test_normalize_handles_typography_and_case():
    assert normalize('We will deliver "four" integrations-Salesforce') == normalize(
        "we will deliver “four” integrations—salesforce"
    )


def test_exact_quote_on_cited_page_is_verified():
    result, flags = ground(c('We will deliver "four" integrations'))
    assert result.grounding == Grounding.VERIFIED and result.source_pages == [1]
    assert flags == set()


def test_quote_on_wrong_page_is_corrected_and_flagged():
    result, flags = ground(c("within 12 weeks of contract signature", pages=(1,)))
    assert result.grounding == Grounding.VERIFIED
    assert result.source_pages == [2]
    assert "page_reference_corrected" in flags


def test_paraphrase_is_approximate():
    result, flags = ground(c("go-live within 12 weeks of signature contract", pages=(2,)))
    assert result.grounding == Grounding.APPROXIMATE
    assert "evidence_paraphrased" in flags


def test_fabricated_quote_is_not_found():
    result, flags = ground(c("Vendor guarantees 24/7 on-site support engineers"))
    assert result.grounding == Grounding.NOT_FOUND
    assert "evidence_not_found" in flags


def test_unknown_document_is_invalid_reference():
    result, flags = ground(c("four integrations", doc="contract.pdf"))
    assert result.grounding == Grounding.INVALID_REFERENCE
    assert "invalid_document_reference" in flags


def test_document_name_variant_is_corrected():
    result, flags = ground(c("four integrations", doc="proposal"))
    assert result.source_document == "Proposal.pdf"
    assert "document_name_corrected" in flags


def test_nonexistent_pages_are_invalid():
    result, flags = ground(c("nothing like this text appears anywhere", pages=(9,)))
    assert result.grounding == Grounding.INVALID_REFERENCE
    assert "invalid_page_reference" in flags


def test_empty_snippet_is_missing_evidence():
    result, flags = ground(c(""))
    assert result.grounding == Grounding.MISSING and "missing_evidence" in flags


def test_model_supplied_grounding_is_ignored():
    forged = c("Vendor guarantees 24/7 on-site support engineers")
    forged.grounding = Grounding.VERIFIED
    result, _ = ground(forged)
    assert result.grounding == Grounding.NOT_FOUND


def _row(commitment: ExtractedCommitment, status=CommitmentStatus.SUPPORTED, confidence="high"):
    return LedgerCommitment(
        commitment_id=commitment.commitment_id,
        title="t",
        description="d",
        source_document=commitment.source_document,
        source_pages=commitment.source_pages,
        evidence_snippet=commitment.evidence_snippet,
        evidence_type=commitment.evidence_type,
        status=status,
        confidence=confidence,
        risk="r",
        recommendation="x",
    )


@pytest.mark.parametrize(
    "grounding,expected_status,expected_conf",
    [
        (Grounding.VERIFIED, CommitmentStatus.SUPPORTED, "high"),
        (Grounding.APPROXIMATE, CommitmentStatus.SUPPORTED, "medium"),
        (Grounding.NOT_FOUND, CommitmentStatus.UNVERIFIED, "low"),
        (Grounding.INVALID_REFERENCE, CommitmentStatus.UNVERIFIED, "low"),
        (Grounding.MISSING, CommitmentStatus.UNVERIFIED, "low"),
    ],
)
def test_policy_never_leaves_unverifiable_evidence_confident(grounding, expected_status, expected_conf):
    commitment = c("x")
    commitment.grounding = grounding
    with run_scope(token_budget=1, timeout_seconds=60) as ctx:
        row = apply_grounding_policy([_row(commitment)], [commitment])[0]
    assert (row.status, row.confidence) == (expected_status, expected_conf)
    assert row.grounding == grounding
    downgraded = (expected_status, expected_conf) != (CommitmentStatus.SUPPORTED, "high")
    assert any(f["code"] == "verdict_downgraded" for f in ctx.quality_flags) == downgraded
    if downgraded:
        assert "Grounding check" in (row.audit_notes or "")


def test_policy_keeps_unsupported_verdicts_unsupported():
    commitment = c("x")
    commitment.grounding = Grounding.NOT_FOUND
    row = apply_grounding_policy([_row(commitment, status=CommitmentStatus.UNSUPPORTED)], [commitment])[0]
    assert row.status == CommitmentStatus.UNSUPPORTED and row.confidence == "low"


def test_inference_cannot_be_high_confidence_supported():
    commitment = c("x", evidence_type="inference")
    commitment.grounding = Grounding.VERIFIED
    row = apply_grounding_policy([_row(commitment)], [commitment])[0]
    assert row.status == CommitmentStatus.SUPPORTED and row.confidence == "medium"
