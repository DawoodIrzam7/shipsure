"""Record when tolerant validators had to repair model output, so it is visible to users."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

from app.llm.run_context import current_run

_agent: ContextVar[str | None] = ContextVar("shipsure_validating_agent", default=None)


@contextmanager
def validating_for(agent_id: str) -> Iterator[None]:
    token = _agent.set(agent_id)
    try:
        yield
    finally:
        _agent.reset(token)


def record_coercion(field: str | None, original: object, used: object) -> None:
    agent_id = _agent.get()
    ctx = current_run()
    if ctx is None or agent_id is None:
        return
    shown = repr(original)
    if len(shown) > 40:
        shown = shown[:37] + "..."
    ctx.flag(
        "coerced_output",
        f"{field or 'value'}: model returned {shown}; used {used!r}",
        agent_id=agent_id,
    )
