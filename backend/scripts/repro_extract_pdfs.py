"""Reproduce extract against frontend/public/test-pdfs (requires: python -m pip install pypdf)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pypdf import PdfReader

from app.agents.extractor import CommitmentExtractorAgent
from app.llm.client import LLMClient, StructuredOutputError
from app.schemas.documents import DocumentInput, PageText


def load_test_pdfs() -> list[DocumentInput]:
    pdf_dir = Path(__file__).resolve().parents[2] / "frontend" / "public" / "test-pdfs"
    docs: list[DocumentInput] = []
    for p in sorted(pdf_dir.glob("*.pdf")):
        reader = PdfReader(str(p))
        pages: list[PageText] = []
        for i, page in enumerate(reader.pages, start=1):
            pages.append(PageText(page=i, text=page.extract_text() or ""))
        docs.append(DocumentInput(name=p.name, pages=pages))
        chars = sum(len(x.text) for x in pages)
        print(f"{p.name}: pages={len(pages)} chars={chars}")
    return docs


async def main() -> None:
    docs = load_test_pdfs()
    agent = CommitmentExtractorAgent(LLMClient())
    try:
        out = await agent.run(docs)
        print(f"OK commitments={len(out)}")
    except StructuredOutputError as e:
        print(f"FAIL StructuredOutputError: {e}")
        raise


if __name__ == "__main__":
    asyncio.run(main())