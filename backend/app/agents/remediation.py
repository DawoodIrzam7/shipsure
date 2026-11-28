"""Remediation Planner: on-demand recommendations over a stored analysis.

Not part of the five-agent analysis graph. It reuses the ledger and specialist findings, so no
document text is re-sent and analysis runs never pay for it.
"""

import asyncio
import json

from app.agents.auditor import _SHRINK_STEPS, _compact
from app.agents.llm_support import invoke_structured
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.llm.run_context import current_run
from app.prompts.system import REMEDIATION_SYSTEM
from app.quality.remediation import (
    CommitmentContext,
    build_contexts,
    build_plan,
    finalize,
    prompt_payload,
    readiness,
    select_for_recommendation,
)
from app.schemas.recommendations import (
    RecommendationsOutput,
    RecommendationsRequest,
    RecommendationsResponse,
)


def _batch_prompt(batch: list[CommitmentContext], max_chars: int) -> str:
    payload = [prompt_payload(c) for c in batch]
    text = ""
    for text_cap, list_cap in _SHRINK_STEPS:
        text = json.dumps(
            [_compact(p, text_cap, list_cap) | {"commitment_id": p["commitment_id"]} for p in payload],
            ensure_ascii=False,
            separators=(",", ":"),
        )
        if len(text) <= max_chars:
            break
    return "COMMITMENTS TO REMEDIATE (JSON):\n" + text


class RemediationPlannerAgent:
    agent_id = "recommend"
    label = "Remediation Planner"

    def __init__(self, llm: LLMClient | None = None) -> None:
        self._llm = llm or LLMClient()

    def _flag(self, code: str, message: str, commitment_id: str | None = None) -> None:
        ctx = current_run()
        if ctx is not None:
            ctx.flag(code, message, agent_id=self.agent_id, commitment_id=commitment_id)

    def _warn(self, message: str) -> None:
        ctx = current_run()
        if ctx is not None:
            ctx.warn(message)

    async def _run_batch(self, batch: list[CommitmentContext], sem: asyncio.Semaphore):
        async with sem:
            output = await invoke_structured(
                self._llm,
                agent_id=self.agent_id,
                system=REMEDIATION_SYSTEM,
                user=_batch_prompt(batch, settings.recommend_batch_char_budget),
                output_model=RecommendationsOutput,
                max_tokens=settings.max_output_tokens_recommend,
            )
        by_id = {c.cid: c for c in batch}
        accepted = []
        for draft in RecommendationsOutput.model_validate(output).recommendations:
            linked = [by_id[cid] for cid in dict.fromkeys(draft.commitment_ids) if cid in by_id]
            for unknown in sorted(set(draft.commitment_ids) - set(by_id)):
                self._flag("recommendation_unknown_commitment", f"Unknown commitment id {unknown} ignored", unknown)
            if not linked:
                self._flag("recommendation_unlinked", "Recommendation without a valid commitment id was dropped")
                continue
            accepted.append((draft, linked))
        return accepted

    async def run(self, req: RecommendationsRequest) -> RecommendationsResponse:
        ensure_litellm_ready()
        contexts = build_contexts(req)
        selected, skipped = select_for_recommendation(contexts, settings.recommend_max_commitments)
        if skipped:
            self._warn(
                f"recommend: {len(skipped)} lower-priority commitment(s) beyond the "
                f"{settings.recommend_max_commitments}-commitment limit got no recommendation"
            )
        size = max(1, settings.recommend_batch_size)
        batches = [selected[i : i + size] for i in range(0, len(selected), size)]
        sem = asyncio.Semaphore(max(1, settings.recommend_concurrency))
        results = await asyncio.gather(*(self._run_batch(b, sem) for b in batches), return_exceptions=True)

        drafts = []
        failed_batches = 0
        for batch, result in zip(batches, results):
            if isinstance(result, BaseException):
                if isinstance(result, asyncio.CancelledError):
                    raise result
                failed_batches += 1
                self._warn(
                    "recommend: recommendations could not be generated for "
                    + ", ".join(c.cid for c in batch)
                    + f" ({type(result).__name__})"
                )
                continue
            drafts.extend(result)
        if batches and failed_batches == len(batches):
            first = next(r for r in results if isinstance(r, BaseException))
            if isinstance(first, TimeoutError):
                raise first
            raise RuntimeError(f"Recommendation generation failed: {first}") from first

        recs = finalize(drafts, flag=self._flag)
        covered = {cid for r in recs for cid in r.commitment_ids}
        uncovered = [c.cid for c in selected if c.cid not in covered]
        for cid in uncovered:
            self._flag("recommendation_missing", "No recommendation was generated for this commitment", cid)

        return RecommendationsResponse(
            project_id=req.project_id,
            analysis_run_id=req.analysis_run_id,
            recommendations=recs,
            issues=[i for c in contexts for i in c.issues],
            plan=build_plan(recs),
            readiness=readiness(contexts, recs),
            uncovered_commitment_ids=uncovered,
            partial=bool(uncovered) or failed_batches > 0,
        )
