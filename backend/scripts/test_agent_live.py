"""
Run one agent against minimal Northwind text (costs tokens). Requires backend/.env with API key.

Usage:
  python scripts/test_agent_live.py extract
  python scripts/test_agent_live.py architecture
  python scripts/test_agent_live.py workflow
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents.architecture import ArchitectureReviewerAgent
from app.agents.auditor import AdversarialAuditorAgent, AuditInput
from app.agents.dependencies import DependencyInvestigatorAgent
from app.agents.engineering import EngineeringEstimatorAgent
from app.agents.extractor import CommitmentExtractorAgent
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.llm.model_routing import model_for_agent
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import AnalyzeRequest
from tests.fixtures.northwind import NORTHWIND_DOCUMENTS


async def run_agent(name: str) -> None:
    ensure_litellm_ready()
    llm = LLMClient()
    docs = NORTHWIND_DOCUMENTS[:2]
    print(f"Model routing extract -> {model_for_agent('extract')}")

    if name == "extract":
        agent = CommitmentExtractorAgent(llm)
        out = await agent.run(docs)
        print(f"commitments={len(out)} ids={[c.commitment_id for c in out]}")
    elif name == "workflow":
        orch = WorkflowOrchestrator(llm=llm)
        res = await orch.run_analysis(
            AnalyzeRequest(project_id="live-test", documents=docs)
        )
        print(f"ledger={len(res.ledger)} tokens={res.token_usage}")
    else:
        extract = CommitmentExtractorAgent(llm)
        commitments = await extract.run(docs)
        agents = {
            "architecture": ArchitectureReviewerAgent(llm),
            "engineering": EngineeringEstimatorAgent(llm),
            "dependencies": DependencyInvestigatorAgent(llm),
            "audit": AdversarialAuditorAgent(llm),
        }
        agent = agents[name]
        if name == "audit":
            arch = await ArchitectureReviewerAgent(llm).run((docs, commitments))
            eng = await EngineeringEstimatorAgent(llm).run((docs, commitments))
            dep = await DependencyInvestigatorAgent(llm).run((docs, commitments))
            out = await agent.run(
                AuditInput(docs, commitments, arch, eng, dep, None)
            )
        else:
            out = await agent.run((docs, commitments))
        print(f"findings/ledger={len(out)} tokens={llm.usage_ledger.total_tokens}")

    print(f"total_tokens_this_run={llm.usage_ledger.total_tokens}")
    print(f"models={settings.litellm_model_fast!r} / {settings.litellm_model_primary!r}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "agent",
        choices=["extract", "architecture", "engineering", "dependencies", "audit", "workflow"],
    )
    args = parser.parse_args()
    asyncio.run(run_agent(args.agent))


if __name__ == "__main__":
    main()