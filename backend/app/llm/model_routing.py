"""Map ShipSure agents to LiteLLM model tiers (server-side only)."""

from app.config import settings

AGENT_MODEL_TIER: dict[str, str] = {
    "extract": "fast",
    "architecture": "primary",
    "engineering": "fast",
    "dependencies": "fast",
    "audit": "primary",
}


def model_for_agent(agent_id: str) -> str:
    tier = AGENT_MODEL_TIER.get(agent_id, "fast")
    if tier == "primary":
        return settings.litellm_model_primary
    return settings.litellm_model_fast