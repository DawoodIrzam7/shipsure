"""Check that extracted evidence actually appears in the cited document pages."""

from __future__ import annotations

import hashlib
import re
import unicodedata

from app.llm.run_context import current_run
from app.schemas.analysis import (
    CommitmentStatus,
    EvidenceType,
    ExtractedCommitment,
    Grounding,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput

APPROXIMATE_THRESHOLD = 0.85
_PUNCT = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-"})


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).translate(_PUNCT).lower()
    tokens = (t.strip(".") for t in re.findall(r"[a-z0-9%$€£.]+", text))
    return " ".join(t for t in tokens if t)


def _doc_key(name: str) -> str:
    return re.sub(r"\.pdf$", "", name.strip().lower())


def stable_key_for(source_document: str, evidence_snippet: str) -> str:
    """Same document + same quote => same key in every run, whatever ID the model chose."""
    basis = f"{_doc_key(source_document)}|{normalize(evidence_snippet)}"
    return "SK-" + hashlib.sha1(basis.encode("utf-8")).hexdigest()[:12]


def _token_coverage(snippet: str, page: str) -> float:
    tokens = snippet.split()
    if not tokens:
        return 0.0
    page_tokens = set(page.split())
    return sum(t in page_tokens for t in tokens) / len(tokens)


def ground_commitments(
    commitments: list[ExtractedCommitment], documents: list[DocumentInput]
) -> list[ExtractedCommitment]:
    """Return copies with grounding set; fixes doc-name variants and wrong page numbers, with flags."""
    by_key = {_doc_key(d.name): d for d in documents}
    ctx = current_run()

    def flag(code: str, message: str, cid: str) -> None:
        if ctx is not None:
            ctx.flag(code, message, agent_id="grounding", commitment_id=cid)

    grounded: list[ExtractedCommitment] = []
    for c in commitments:
        c = c.model_copy(deep=True)
        c.grounding, c.grounding_note = None, None
        cid = c.commitment_id
        snippet = normalize(c.evidence_snippet)
        doc = by_key.get(_doc_key(c.source_document))
        if doc is None:
            c.grounding, c.grounding_note = Grounding.INVALID_REFERENCE, "Cited document is not in this project"
            flag("invalid_document_reference", f"Cited document {c.source_document!r} not found", cid)
            grounded.append(c)
            continue
        if c.source_document != doc.name:
            flag("document_name_corrected", f"{c.source_document!r} -> {doc.name!r}", cid)
            c.source_document = doc.name
        if len(snippet) < 8:
            c.grounding, c.grounding_note = Grounding.MISSING, "No usable evidence quote"
            flag("missing_evidence", "Evidence snippet is empty or too short to verify", cid)
            grounded.append(c)
            continue

        pages = {p.page: normalize(p.text) for p in doc.pages}
        cited = [p for p in c.source_pages if p in pages]
        invalid = [p for p in c.source_pages if p not in pages]
        if invalid:
            flag("invalid_page_reference", f"Pages {invalid} do not exist in {doc.name}", cid)

        exact_cited = [p for p in cited if snippet in pages[p]]
        if exact_cited:
            c.grounding = Grounding.VERIFIED
            c.source_pages = exact_cited
        else:
            exact_elsewhere = [p for p, text in pages.items() if snippet in text]
            if exact_elsewhere:
                c.grounding = Grounding.VERIFIED
                c.grounding_note = f"Quote found on page(s) {exact_elsewhere}, not the cited {c.source_pages}"
                flag("page_reference_corrected", c.grounding_note, cid)
                c.source_pages = exact_elsewhere
            else:
                best = max(cited, key=lambda p: _token_coverage(snippet, pages[p]), default=None)
                if best is not None and _token_coverage(snippet, pages[best]) >= APPROXIMATE_THRESHOLD:
                    c.grounding = Grounding.APPROXIMATE
                    c.grounding_note = "Quote paraphrased; wording differs from the source page"
                    flag("evidence_paraphrased", c.grounding_note, cid)
                    c.source_pages = [best]
                else:
                    c.grounding = Grounding.NOT_FOUND
                    c.grounding_note = "Quote not found in the cited document"
                    flag("evidence_not_found", c.grounding_note, cid)
                    if not cited:
                        c.grounding = Grounding.INVALID_REFERENCE
                        c.grounding_note = "Cited pages do not exist in the document"
        grounded.append(c)

    seen: dict[str, int] = {}
    for c in grounded:
        key = stable_key_for(c.source_document, c.evidence_snippet)
        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            flag("shared_evidence", "Another commitment cites the same quote", c.commitment_id)
            key = f"{key}-{seen[key]}"
        c.stable_key = key
    return grounded


_CONFIDENCE_ORDER = {"low": 0, "medium": 1, "high": 2}


def _cap(confidence: str, ceiling: str) -> str:
    return confidence if _CONFIDENCE_ORDER[confidence] <= _CONFIDENCE_ORDER[ceiling] else ceiling


def apply_grounding_policy(
    ledger: list[LedgerCommitment], commitments: list[ExtractedCommitment]
) -> list[LedgerCommitment]:
    """Unverifiable evidence can never yield a confident 'Supported' verdict."""
    by_id = {c.commitment_id: c for c in commitments}
    ctx = current_run()
    result: list[LedgerCommitment] = []
    for row in ledger:
        row = row.model_copy(deep=True)
        source = by_id.get(row.commitment_id)
        g, note = (source.grounding, source.grounding_note) if source else (None, None)
        row.grounding, row.grounding_note = g, note
        if source is not None:
            row.stable_key = source.stable_key
            row.source_document, row.source_pages = source.source_document, source.source_pages
        before = (row.status, row.confidence)
        if g in (Grounding.NOT_FOUND, Grounding.INVALID_REFERENCE, Grounding.MISSING):
            if row.status in (CommitmentStatus.SUPPORTED, CommitmentStatus.PARTIALLY_SUPPORTED):
                row.status = CommitmentStatus.UNVERIFIED
            row.confidence = "low"
        elif g == Grounding.APPROXIMATE:
            row.confidence = _cap(row.confidence, "medium")
        if row.evidence_type != EvidenceType.FACT and row.status == CommitmentStatus.SUPPORTED:
            row.confidence = _cap(row.confidence, "medium")
        if (row.status, row.confidence) != before:
            reason = note or "evidence is an inference, not a documented fact"
            row.audit_notes = f"{row.audit_notes + ' | ' if row.audit_notes else ''}Grounding check: {reason}"
            if ctx is not None:
                ctx.flag(
                    "verdict_downgraded",
                    f"{before[0].value}/{before[1]} -> {row.status.value}/{row.confidence}: {reason}",
                    agent_id="grounding",
                    commitment_id=row.commitment_id,
                )
        result.append(row)
    return result
