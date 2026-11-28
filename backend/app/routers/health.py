from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.config import settings
from app.llm.client import litellm_configured

router = APIRouter(tags=["health"])


@router.get("/api/health")
async def health():
    """Liveness only; no infrastructure details."""
    return {"ok": True, "service": "shipsure-api", "ai_enabled": settings.ai_enabled}


@router.get("/api/ready")
async def ready():
    """Readiness: configuration is complete for the enabled features (no external calls)."""
    checks = {"llm_config": "ok" if (not settings.ai_enabled or litellm_configured()) else "missing"}
    is_ready = all(v == "ok" for v in checks.values())
    return JSONResponse(status_code=200 if is_ready else 503, content={"ready": is_ready, "checks": checks})
