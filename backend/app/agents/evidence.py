"""Compact evidence packaging — limits token load for specialists."""

from app.config import settings
from app.llm.run_context import current_run
from app.schemas.analysis import ExtractedCommitment
from app.schemas.documents import DocumentInput


def page_ranges(pages: list[int]) -> str:
    """[1, 2, 3, 7] -> "pp. 1-3, 7"."""
    if not pages:
        return ""
    spans: list[str] = []
    start = prev = pages[0]
    for p in pages[1:] + [None]:  # type: ignore[list-item]
        if p is not None and p == prev + 1:
            prev = p
            continue
        spans.append(str(start) if start == prev else f"{start}-{prev}")
        if p is not None:
            start = prev = p
    return ("p. " if len(pages) == 1 else "pp. ") + ", ".join(spans)


def format_documents_block(
    documents: list[DocumentInput],
    *,
    max_chars: int = 60_000,
    agent_id: str | None = None,
) -> str:
    """Page text up to max_chars (page text only); omitted pages are named, never silent."""
    parts: list[str] = []
    used = 0
    omitted: list[str] = []
    for doc in documents:
        parts.append(f"=== DOCUMENT: {doc.name} ===\n")
        skipped: list[int] = []
        for page in doc.pages:
            text = page.text.strip()
            if used + len(text) > max_chars:
                skipped.append(page.page)
                continue
            parts.append(f"[Page {page.page}]\n{text}\n")
            used += len(text)
        if skipped:
            parts.append(
                f"[... {len(skipped)} page(s) of {doc.name} omitted: context character limit ...]\n"
            )
            omitted.append(f"{doc.name} {page_ranges(skipped)}")
    ctx = current_run()
    if omitted and ctx is not None and agent_id:
        ctx.warn(
            f"{agent_id}: {max_chars:,}-character context limit reached; "
            f"not shown to this agent: {'; '.join(omitted)}"
        )
    return "".join(parts)


def format_commitments_block(commitments: list[ExtractedCommitment]) -> str:
    lines: list[str] = []
    for c in commitments:
        pages = ", ".join(str(p) for p in c.source_pages)
        lines.append(
            f"- {c.commitment_id}: {c.title}\n"
            f"  Category: {c.category.value}; Evidence: {c.evidence_type.value}\n"
            f"  Source: {c.source_document} p.{pages}\n"
            f"  Snippet: {c.evidence_snippet[:400]}\n"
            f"  Description: {c.description[:500]}"
        )
    return "COMMITMENTS:\n" + "\n".join(lines)


def specialist_prompt(
    documents: list[DocumentInput],
    commitments: list[ExtractedCommitment],
    *,
    agent_id: str,
) -> str:
    budget = min(settings.specialist_char_budget, settings.max_chars_total)
    if settings.specialist_context == "cited_pages":
        evidence = cited_pages_block(documents, commitments, max_chars=budget, agent_id=agent_id)
    else:
        evidence = format_documents_block(documents, max_chars=budget, agent_id=agent_id)
    return format_commitments_block(commitments) + "\n\nEVIDENCE:\n" + evidence


def cited_pages_block(
    documents: list[DocumentInput],
    commitments: list[ExtractedCommitment],
    *,
    max_chars: int,
    neighbor_pages: int = 1,
    agent_id: str | None = None,
) -> str:
    """Only the pages commitments cite (plus neighbours), in document order."""
    by_name = {d.name: d for d in documents}
    wanted: dict[str, set[int]] = {}
    unresolved: list[str] = []
    for c in commitments:
        if c.source_document not in by_name or not c.source_pages:
            unresolved.append(c.commitment_id)
            continue
        pages = wanted.setdefault(c.source_document, set())
        for p in c.source_pages:
            pages.update(range(p - neighbor_pages, p + neighbor_pages + 1))
    if unresolved:
        return format_documents_block(documents, max_chars=max_chars, agent_id=agent_id)

    parts: list[str] = []
    used = 0
    dropped: list[str] = []
    for doc in documents:
        selected = [p for p in doc.pages if p.page in wanted.get(doc.name, set())]
        if not selected:
            continue
        parts.append(f"=== DOCUMENT: {doc.name} (cited pages) ===\n")
        for page in selected:
            text = page.text.strip()
            if used + len(text) > max_chars:
                dropped.append(f"{doc.name} p. {page.page}")
                continue
            parts.append(f"[Page {page.page}]\n{text}\n")
            used += len(text)
    ctx = current_run()
    if dropped and ctx is not None and agent_id:
        ctx.warn(f"{agent_id}: cited pages not shown (character limit): {'; '.join(dropped)}")
    return "".join(parts)