"""Per-analysis-run state, isolated per request via contextvars."""

from __future__ import annotations

import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field

from app.llm.usage_ledger import UsageLedger

MAX_QUALITY_FLAGS = 200


class BudgetExceededError(RuntimeError):
    """A call would push the run past its token budget."""


class DeadlineExceededError(TimeoutError):
    """Not enough time left in the run to start another LLM call."""


def estimate_tokens(text: str) -> int:
    """Conservative estimate (~4 characters per token)."""
    return len(text) // 4 + 1


@dataclass
class RunContext:
    token_budget: int
    deadline: float
    run_id: str = field(default_factory=lambda: uuid.uuid4().hex)
    ledger: UsageLedger = field(default_factory=UsageLedger)
    reserved_tokens: int = 0
    warnings: list[str] = field(default_factory=list)
    quality_flags: list[dict] = field(default_factory=list)

    def remaining_seconds(self) -> float:
        return self.deadline - time.monotonic()

    def reserve(self, estimate: int) -> None:
        projected = self.ledger.total_tokens + self.reserved_tokens + estimate
        if projected > self.token_budget:
            raise BudgetExceededError(
                f"Token budget of {self.token_budget} would be exceeded "
                f"(projected {projected})"
            )
        self.reserved_tokens += estimate

    def release(self, estimate: int) -> None:
        self.reserved_tokens = max(0, self.reserved_tokens - estimate)

    def warn(self, message: str) -> None:
        if message not in self.warnings:
            self.warnings.append(message)

    def flag(
        self,
        code: str,
        message: str,
        *,
        agent_id: str | None = None,
        commitment_id: str | None = None,
    ) -> None:
        entry = {
            "code": code,
            "message": message,
            "agent_id": agent_id,
            "commitment_id": commitment_id,
        }
        if entry in self.quality_flags:
            return
        if len(self.quality_flags) >= MAX_QUALITY_FLAGS:
            self.warn(f"More than {MAX_QUALITY_FLAGS} quality flags; later flags were not recorded")
            return
        self.quality_flags.append(entry)


_current: ContextVar[RunContext | None] = ContextVar("shipsure_run", default=None)


def current_run() -> RunContext | None:
    return _current.get()


@contextmanager
def run_scope(*, token_budget: int, timeout_seconds: float) -> Iterator[RunContext]:
    ctx = RunContext(token_budget=token_budget, deadline=time.monotonic() + timeout_seconds)
    token = _current.set(ctx)
    try:
        yield ctx
    finally:
        _current.reset(token)
