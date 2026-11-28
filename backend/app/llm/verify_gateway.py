"""Verify SSI LiteLLM gateway and exact model identifiers (run locally with API key in .env)."""

from __future__ import annotations

import asyncio
import sys

from app.config import settings
from app.llm.client import LLMClient, ProviderError, ensure_litellm_ready


async def verify() -> int:
    ensure_litellm_ready()
    client = LLMClient()
    models = [
        ("fast", settings.litellm_model_fast),
        ("primary", settings.litellm_model_primary),
    ]
    print(f"Gateway: {settings.litellm_base_url}")
    for label, model in models:
        try:
            raw, usage = await client.ping_model(model)
            print(
                f"OK [{label}] model={model!r} total_tokens={usage.total_tokens} sample={raw[:80]!r}"
            )
        except ProviderError as e:
            print(f"FAIL [{label}] model={model!r}: {e}", file=sys.stderr)
            return 1
    print("Both model identifiers accepted.")
    return 0


def main() -> None:
    raise SystemExit(asyncio.run(verify()))


if __name__ == "__main__":
    main()