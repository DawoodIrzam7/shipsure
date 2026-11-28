from typing import Annotated, TypedDict

from app.schemas.analysis import (
    AgentStep,
    ArchitectureFinding,
    DependencyFinding,
    EngineeringFinding,
    ExtractedCommitment,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput


def merge_errors(left: str | None, right: str | None) -> str | None:
    """Parallel specialists may fail in the same step; keep every message."""
    parts = [p for p in (left, right) if p]
    if not parts:
        return None
    if len(parts) == 2 and parts[0] == parts[1]:
        return parts[0]
    return "; ".join(parts)


def merge_dicts(left: dict | None, right: dict | None) -> dict:
    return {**(left or {}), **(right or {})}


class WorkflowState(TypedDict, total=False):
    project_id: str
    documents: list[DocumentInput]
    change_description: str | None
    commitments: list[ExtractedCommitment]
    architecture: list[ArchitectureFinding]
    engineering: list[EngineeringFinding]
    dependencies: list[DependencyFinding]
    ledger: list[LedgerCommitment]
    agent_steps: list[AgentStep]
    workflow_error: Annotated[str | None, merge_errors]
    agent_errors: Annotated[dict[str, str], merge_dicts]
    agent_durations: Annotated[dict[str, int], merge_dicts]
