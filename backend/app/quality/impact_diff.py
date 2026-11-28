"""Compare a baseline ledger with a new one without trusting model-assigned IDs."""

from __future__ import annotations

from dataclasses import dataclass, field
from difflib import SequenceMatcher

from app.quality.grounding import _doc_key, normalize, stable_key_for
from app.schemas.analysis import CommitmentDelta, EvidenceRef, LedgerCommitment, StatusChange

SIMILARITY_THRESHOLD = 0.6


def _key(row: LedgerCommitment) -> str:
    return row.stable_key or stable_key_for(row.source_document, row.evidence_snippet)


def _similarity(a: LedgerCommitment, b: LedgerCommitment) -> float:
    if _doc_key(a.source_document) != _doc_key(b.source_document):
        return 0.0
    snippet = SequenceMatcher(None, normalize(a.evidence_snippet), normalize(b.evidence_snippet)).ratio()
    title = SequenceMatcher(None, normalize(a.title), normalize(b.title)).ratio()
    return 0.7 * snippet + 0.3 * title


def _evidence(row: LedgerCommitment) -> EvidenceRef:
    return EvidenceRef(
        source_document=row.source_document,
        source_pages=row.source_pages,
        evidence_snippet=row.evidence_snippet,
        grounding=row.grounding,
    )


def _delta(row: LedgerCommitment, reason: str | None) -> CommitmentDelta:
    return CommitmentDelta(
        commitment_id=row.commitment_id,
        title=row.title,
        status=row.status,
        evidence=_evidence(row),
        reason=reason,
    )


@dataclass
class LedgerDiff:
    status_changes: list[StatusChange] = field(default_factory=list)
    added: list[CommitmentDelta] = field(default_factory=list)
    removed: list[CommitmentDelta] = field(default_factory=list)
    unchanged_count: int = 0


def diff_ledgers(previous: list[LedgerCommitment], current: list[LedgerCommitment]) -> LedgerDiff:
    pairs: list[tuple[LedgerCommitment, LedgerCommitment, str]] = []
    prev_left = list(previous)
    curr_left: list[LedgerCommitment] = []

    prev_by_key: dict[str, LedgerCommitment] = {}
    for p in prev_left:
        prev_by_key.setdefault(_key(p), p)
    for c in current:
        p = prev_by_key.pop(_key(c), None)
        if p is not None:
            pairs.append((p, c, "stable_key"))
            prev_left.remove(p)
        else:
            curr_left.append(c)

    candidates = sorted(
        (
            (_similarity(p, c), i, j)
            for i, p in enumerate(prev_left)
            for j, c in enumerate(curr_left)
        ),
        reverse=True,
    )
    used_prev: set[int] = set()
    used_curr: set[int] = set()
    for score, i, j in candidates:
        if score < SIMILARITY_THRESHOLD:
            break
        if i in used_prev or j in used_curr:
            continue
        used_prev.add(i)
        used_curr.add(j)
        pairs.append((prev_left[i], curr_left[j], "similar"))

    result = LedgerDiff()
    for p, c, how in pairs:
        if p.status == c.status:
            result.unchanged_count += 1
            continue
        result.status_changes.append(
            StatusChange(
                commitment_id=c.commitment_id,
                title=c.title,
                previous_status=p.status,
                new_status=c.status,
                reason=c.audit_notes or c.explanation or c.risk,
                previous_commitment_id=p.commitment_id,
                match=how,  # type: ignore[arg-type]
                previous_confidence=p.confidence,
                new_confidence=c.confidence,
                previous_evidence=_evidence(p),
                new_evidence=_evidence(c),
            )
        )
    result.added = [
        _delta(c, c.audit_notes or c.explanation or None)
        for j, c in enumerate(curr_left)
        if j not in used_curr
    ]
    result.removed = [
        _delta(p, "Not found in the re-analysis") for i, p in enumerate(prev_left) if i not in used_prev
    ]
    return result
