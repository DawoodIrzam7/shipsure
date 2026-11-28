"""LiteLLM-compatible async client (OpenAI SDK). Central service for all agents."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import TypeVar

import httpx
from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI
from pydantic import BaseModel, ValidationError

from app.config import settings
from app.llm.model_routing import model_for_agent
from app.llm.run_context import current_run
from app.llm.usage_ledger import TokenUsage, UsageLedger
from app.quality.coercion import validating_for

T = TypeVar("T", bound=BaseModel)

logger = logging.getLogger(__name__)


def parse_llm_json(raw: str) -> object:
    """Parse model output; gateways often wrap JSON in markdown fences."""
    s = (raw or "").strip()
    if not s:
        raise json.JSONDecodeError("empty model content", s, 0)
    if s.startswith("```"):
        lines = s.splitlines()
        if lines and lines[0].lstrip().startswith("```"):
            lines = lines[1:]
        while lines and not lines[-1].strip():
            lines.pop()
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        s = "\n".join(lines).strip()
    if not s.startswith(("{", "[")):
        start, end = s.find("{"), s.rfind("}")
        if start >= 0 and end > start:
            s = s[start : end + 1]
    return json.loads(s)


class ProviderError(RuntimeError):
    """LiteLLM / upstream provider failure."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code

    @property
    def retryable(self) -> bool:
        code = self.status_code
        return code is None or code in {408, 409, 425, 429} or code >= 500


class StructuredOutputError(ValueError):
    """Model returned JSON that failed schema validation."""


def litellm_configured() -> bool:
    return bool(settings.ai_enabled and settings.litellm_api_key and settings.litellm_base_url)


def ensure_litellm_ready() -> None:
    if not settings.ai_enabled:
        raise RuntimeError("AI execution is disabled (AI_ENABLED=false)")
    if not settings.litellm_api_key or not settings.litellm_base_url:
        raise RuntimeError(
            "LiteLLM is not configured. Set LITELLM_BASE_URL and LITELLM_API_KEY."
        )


class LLMClient:
    """Structured JSON completions with validation and usage tracking."""

    def __init__(
        self,
        *,
        openai_client: AsyncOpenAI | None = None,
        usage_ledger: UsageLedger | None = None,
    ) -> None:
        self._client = openai_client
        self._fallback_ledger = usage_ledger or UsageLedger()

    @property
    def usage_ledger(self) -> UsageLedger:
        """The active run's ledger; one client is shared by concurrent runs."""
        ctx = current_run()
        return ctx.ledger if ctx is not None else self._fallback_ledger

    def _get_client(self) -> AsyncOpenAI:
        ensure_litellm_ready()
        if self._client is not None:
            return self._client
        timeout = httpx.Timeout(
            settings.llm_request_timeout_seconds,
            connect=30.0,
        )
        return AsyncOpenAI(
            base_url=settings.litellm_base_url,
            api_key=settings.litellm_api_key,
            timeout=timeout,
            max_retries=0,
        )

    async def ping_model(self, model: str, *, max_tokens: int = 16) -> tuple[str, TokenUsage]:
        """Minimal connectivity check — do not log prompts or keys."""
        client = self._get_client()
        try:
            response = await client.chat.completions.create(
                model=model,
                max_tokens=max_tokens,
                messages=[
                    {
                        "role": "user",
                        "content": 'Reply with JSON: {"ok": true}',
                    }
                ],
                response_format={"type": "json_object"},
            )
        except (APIConnectionError, APITimeoutError) as e:
            raise ProviderError(f"Gateway unreachable for model {model}") from e
        except APIStatusError as e:
            raise ProviderError(
                f"Model {model!r} rejected (HTTP {e.status_code})",
                status_code=e.status_code,
            ) from e

        raw = response.choices[0].message.content or "{}"
        usage = TokenUsage(
            prompt_tokens=response.usage.prompt_tokens or 0 if response.usage else 0,
            completion_tokens=response.usage.completion_tokens or 0 if response.usage else 0,
            total_tokens=response.usage.total_tokens or 0 if response.usage else 0,
        )
        return raw, usage

    async def complete_structured(
        self,
        *,
        agent_id: str,
        system: str,
        user: str,
        output_model: type[T],
        max_tokens: int,
        timeout: float | None = None,
    ) -> tuple[T, TokenUsage, str]:
        client = self._get_client()
        model = model_for_agent(agent_id)

        try:
            response = await client.chat.completions.create(
                model=model,
                max_tokens=max_tokens,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                **({"timeout": timeout} if timeout is not None else {}),
            )
        except (APIConnectionError, APITimeoutError) as e:
            logger.warning("LLM provider error agent=%s", agent_id)
            raise ProviderError(f"Provider error for agent {agent_id}") from e
        except APIStatusError as e:
            logger.warning("LLM HTTP %s agent=%s", e.status_code, agent_id)
            raise ProviderError(
                f"Provider HTTP {e.status_code} for agent {agent_id}",
                status_code=e.status_code,
            ) from e

        choice = response.choices[0]
        finish_reason = choice.finish_reason
        raw = choice.message.content or ""
        usage = TokenUsage(
            prompt_tokens=response.usage.prompt_tokens or 0 if response.usage else 0,
            completion_tokens=response.usage.completion_tokens or 0 if response.usage else 0,
            total_tokens=response.usage.total_tokens or 0 if response.usage else 0,
        )
        self.usage_ledger.record(agent_id, model, usage)

        if not raw.strip():
            raise StructuredOutputError(
                f"Agent {agent_id} returned empty content (finish_reason={finish_reason!r})"
            )
        try:
            data = parse_llm_json(raw)
        except json.JSONDecodeError as e:
            hint = (
                f" (output truncated at max_tokens={max_tokens})"
                if finish_reason == "length"
                else ""
            )
            raise StructuredOutputError(
                f"Agent {agent_id} returned invalid JSON{hint}"
            ) from e
        try:
            with validating_for(agent_id):
                parsed = output_model.model_validate(data)
        except ValidationError as e:
            problems = "; ".join(
                f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}"
                for err in e.errors()[:3]
            )
            raise StructuredOutputError(
                f"Agent {agent_id} output failed schema validation ({problems})"
            ) from e
        return parsed, usage, model