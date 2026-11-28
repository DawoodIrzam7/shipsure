"""Validated structured outputs returned by LLM agents (Phase 2)."""

from pydantic import BaseModel, Field

from app.schemas.analysis import (
    ArchitectureFinding,
    AuditVerdict,
    DependencyFinding,
    EngineeringFinding,
    ExtractedCommitment,
)


class ExtractOutput(BaseModel):
    commitments: list[ExtractedCommitment] = Field(min_length=0, max_length=40)


class ArchitectureOutput(BaseModel):
    findings: list[ArchitectureFinding] = Field(default_factory=list)


class EngineeringOutput(BaseModel):
    findings: list[EngineeringFinding] = Field(default_factory=list)


class DependenciesOutput(BaseModel):
    findings: list[DependencyFinding] = Field(default_factory=list)


class AuditOutput(BaseModel):
    ledger: list[AuditVerdict] = Field(default_factory=list, max_length=40)