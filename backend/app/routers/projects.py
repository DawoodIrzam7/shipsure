from collections.abc import Awaitable, Callable
from typing import TypeVar

from fastapi import APIRouter, HTTPException, Request

from app.config import settings
from app.orchestrator.workflow import (
    WorkflowOrchestrator,
    bounded_char_count,
    estimate_run_tokens,
)
from app.schemas.analysis import AnalyzeRequest, AnalyzeResponse, ImpactRequest, ImpactResponse
from app.schemas.recommendations import RecommendationsRequest, RecommendationsResponse
from app.schemas.documents import (
    DocumentInput,
    ValidateDocumentsRequest,
    ValidateDocumentsResponse,
)
from app.security.limits import client_key, run_limiter

router = APIRouter(prefix="/api/projects", tags=["projects"])
orchestrator = WorkflowOrchestrator()

T = TypeVar("T")


def _check_documents(documents: list[DocumentInput]) -> None:
    total = bounded_char_count(documents, settings.max_chars_total)
    if total > settings.max_chars_total:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Document text exceeds the {settings.max_chars_total:,}-character limit for one "
                "analysis. Remove a document or split large documents."
            ),
        )
    estimate = estimate_run_tokens(total)
    if estimate > settings.max_tokens_per_workflow:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Estimated token use ({estimate:,}) exceeds the per-run budget "
                f"({settings.max_tokens_per_workflow:,}). Reduce the document text."
            ),
        )


async def _run_guarded(request: Request, run: Callable[[], Awaitable[T]]) -> T:
    if not settings.ai_enabled:
        raise HTTPException(
            status_code=503,
            detail="AI analysis is disabled. Enable AI_ENABLED in a later phase.",
        )
    async with run_limiter.slot(client_key(request)):
        try:
            return await run()
        except TimeoutError as e:
            raise HTTPException(
                status_code=504,
                detail=(
                    f"Analysis did not finish within {int(settings.request_timeout_seconds)} "
                    "seconds. Try fewer or smaller documents, or retry."
                ),
            ) from e
        except NotImplementedError as e:
            raise HTTPException(status_code=501, detail=str(e)) from e
        except RuntimeError as e:
            raise HTTPException(status_code=502, detail=str(e)) from e


@router.post("/validate-documents", response_model=ValidateDocumentsResponse)
async def validate_documents(body: ValidateDocumentsRequest):
    total = bounded_char_count(body.documents, settings.max_chars_total)
    if total > settings.max_chars_total:
        raise HTTPException(
            status_code=400,
            detail=f"Extracted text exceeds {settings.max_chars_total} characters",
        )
    return ValidateDocumentsResponse(
        ok=True,
        document_count=len(body.documents),
        total_characters=total,
        message="Document payload validated (no AI call)",
    )


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_project(body: AnalyzeRequest, request: Request):
    _check_documents(body.documents)
    return await _run_guarded(request, lambda: orchestrator.run_analysis(body))


@router.post("/{project_id}/impact", response_model=ImpactResponse)
async def project_impact(project_id: str, body: ImpactRequest, request: Request):
    if body.project_id != project_id:
        raise HTTPException(status_code=400, detail="project_id mismatch")
    _check_documents(body.documents)
    return await _run_guarded(request, lambda: orchestrator.run_impact(body))


@router.post("/{project_id}/recommendations", response_model=RecommendationsResponse)
async def project_recommendations(project_id: str, body: RecommendationsRequest, request: Request):
    if body.project_id != project_id:
        raise HTTPException(status_code=400, detail="project_id mismatch")
    return await _run_guarded(request, lambda: orchestrator.run_recommendations(body))
