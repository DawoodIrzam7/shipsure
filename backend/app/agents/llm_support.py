"""Shared LLM invoke with bounded retries — no fabricated fallbacks."""

import asyncio
import random

from pydantic import BaseModel

from app.config import settings
from app.llm.client import LLMClient, ProviderError, StructuredOutputError
from app.llm.run_context import (
    DeadlineExceededError,
    RunContext,
    current_run,
    estimate_tokens,
)

_TRUNCATION_RETRY = (
    "\n\nPrior response exceeded the token limit. Make every text field much shorter "
    "(one sentence, max 150 characters) and cap lists at 2 items so the JSON completes."
)

_sleep = asyncio.sleep


def _call_timeout(ctx: RunContext | None) -> float:
    limit = float(settings.llm_request_timeout_seconds)
    if ctx is None:
        return limit
    remaining = ctx.remaining_seconds() - 2
    if remaining < settings.min_seconds_per_llm_call:
        raise DeadlineExceededError("Not enough time left in this run for another model call")
    return min(limit, remaining)


def _backoff_seconds(attempt: int, ctx: RunContext | None) -> float:
    base = settings.retry_backoff_base_seconds
    delay = min(base * 2**attempt, settings.retry_backoff_max_seconds) + random.uniform(0, base)
    if ctx is not None:
        delay = min(delay, max(0.0, ctx.remaining_seconds() - settings.min_seconds_per_llm_call))
    return delay


async def invoke_structured(
    llm: LLMClient,
    *,
    agent_id: str,
    system: str,
    user: str,
    output_model: type[BaseModel],
    max_tokens: int,
) -> BaseModel:
    ctx = current_run()
    last_error: Exception | None = None
    attempts = max(1, settings.max_agent_retries + 1)
    user_prompt = user
    token_budget = max_tokens
    for attempt in range(attempts):
        timeout = _call_timeout(ctx)
        estimate = estimate_tokens(system) + estimate_tokens(user_prompt) + token_budget
        if ctx is not None:
            ctx.reserve(estimate)
        try:
            parsed, _usage, _model = await llm.complete_structured(
                agent_id=agent_id,
                system=system,
                user=user_prompt,
                output_model=output_model,
                max_tokens=token_budget,
                timeout=timeout,
            )
            return parsed
        except ProviderError as e:
            last_error = e
            if not e.retryable or attempt + 1 >= attempts:
                break
        except StructuredOutputError as e:
            last_error = e
            if attempt + 1 >= attempts:
                break
            if "truncated" in str(e).lower() or "invalid JSON" in str(e):
                user_prompt = user + _TRUNCATION_RETRY
                token_budget = min(token_budget * 2, settings.max_output_tokens_cap)
            continue
        finally:
            if ctx is not None:
                ctx.release(estimate)
        await _sleep(_backoff_seconds(attempt, ctx))
    assert last_error is not None
    raise last_error
