"""Run the full 5-agent workflow on frontend/public/test-pdfs (costs tokens)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from repro_extract_pdfs import load_test_pdfs

from app.llm.client import LLMClient
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import AnalyzeRequest


async def main() -> None:
    docs = load_test_pdfs()
    orch = WorkflowOrchestrator(llm=LLMClient())
    try:
        res = await orch.run_analysis(AnalyzeRequest(project_id="repro", documents=docs))
    except Exception as e:
        print(f"FAIL {type(e).__name__}: {e}")
        raise
    print(f"OK ledger={len(res.ledger)} tokens={res.token_usage}")
    for s in res.agent_steps:
        print(f"  {s.agent_id}: {s.status.value} {s.error or ''}")


if __name__ == "__main__":
    asyncio.run(main())
