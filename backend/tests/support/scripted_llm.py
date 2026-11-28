"""Test-only scripted LLM — never calls external services."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from pydantic import BaseModel

from app.llm.client import LLMClient
from app.llm.usage_ledger import TokenUsage
from app.quality.coercion import validating_for

ResponseFactory = Callable[[str], dict[str, Any]]


class ScriptedLLMClient(LLMClient):
    """Returns deterministic JSON payloads per agent_id for tests."""

    def __init__(self, handlers: dict[str, ResponseFactory]) -> None:
        super().__init__(openai_client=None)  # type: ignore[arg-type]
        self._handlers = handlers

    async def complete_structured(  # type: ignore[override]
        self,
        *,
        agent_id: str,
        system: str,
        user: str,
        output_model: type[BaseModel],
        max_tokens: int,
        timeout: float | None = None,
    ) -> tuple[BaseModel, TokenUsage, str]:
        if agent_id not in self._handlers:
            raise KeyError(f"No scripted handler for agent {agent_id}")
        payload = self._handlers[agent_id](user)
        with validating_for(agent_id):
            parsed = output_model.model_validate(payload)
        usage = TokenUsage(prompt_tokens=7, completion_tokens=3, total_tokens=10)
        self.usage_ledger.record(agent_id, f"mock-{agent_id}", usage)
        return parsed, usage, f"mock-{agent_id}"