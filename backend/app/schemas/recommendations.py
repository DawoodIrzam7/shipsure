"""Recommendations & remediation planning built on top of an existing analysis."""

from enum import Enum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

from app.schemas.analysis import (
    ArchitectureFinding,
    CommitmentCategory,
    CommitmentStatus,
    DependencyFinding,
    EngineeringFinding,
    Grounding,
    Ident,
    LedgerCommitment,
    ProjectId,
    QualityFlag,
    StrList,
    Text,
    TokenUsageSummary,
)


class Priority(str, Enum):
    CRITICAL = "Critical"
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"


PRIORITY_ORDER = [Priority.LOW, Priority.MEDIUM, Priority.HIGH, Priority.CRITICAL]

PlanPhase = Literal["before_commitment", "planning", "implementation", "before_delivery", "monitor"]
PLAN_PHASES: tuple[PlanPhase, ...] = (
    "before_commitment",
    "planning",
    "implementation",
    "before_delivery",
    "monitor",
)
PLAN_PHASE_LABELS: dict[str, str] = {
    "before_commitment": "Resolve before project commitment",
    "planning": "Resolve during project planning",
    "implementation": "Resolve during implementation",
    "before_delivery": "Validate before delivery",
    "monitor": "Monitor throughout delivery",
}

ROLES = (
    "Solution Architect",
    "Project Manager",
    "Engineering Lead",
    "Client/Business Owner",
    "Security Lead",
    "QA Lead",
    "Commercial Lead",
    "Delivery Manager",
)


def _coerce_phase(v: object) -> object:
    if isinstance(v, str):
        key = v.strip().lower().replace("-", "_").replace(" ", "_")
        aliases = {
            "before_project_commitment": "before_commitment",
            "pre_commitment": "before_commitment",
            "project_planning": "planning",
            "during_planning": "planning",
            "during_implementation": "implementation",
            "validate_before_delivery": "before_delivery",
            "pre_delivery": "before_delivery",
            "monitoring": "monitor",
            "throughout_delivery": "monitor",
        }
        key = aliases.get(key, key)
        if key in PLAN_PHASES:
            return key
    return None


def _coerce_roles(v: object) -> list[str]:
    """Keep only the generic roles we allow; never named individuals."""
    items = v if isinstance(v, (list, tuple)) else [v] if isinstance(v, str) else []
    by_key = {r.lower().replace(" ", ""): r for r in ROLES}
    out: list[str] = []
    for item in items:
        if not isinstance(item, str):
            continue
        role = by_key.get(item.strip().lower().replace(" ", ""))
        if role and role not in out:
            out.append(role)
    return out


OptPhase = Annotated[PlanPhase | None, BeforeValidator(_coerce_phase)]
Roles = Annotated[list[str], BeforeValidator(_coerce_roles)]


# --- request ---------------------------------------------------------------------------------


class RecommendationCommitmentContext(BaseModel):
    """Optional extraction details (category) not present on ledger entries."""

    commitment_id: Ident
    category: CommitmentCategory = CommitmentCategory.OTHER


class RecommendationsRequest(BaseModel):
    project_id: ProjectId
    analysis_run_id: str | None = Field(default=None, max_length=128)
    ledger: list[LedgerCommitment] = Field(min_length=1, max_length=100)
    commitments: list[RecommendationCommitmentContext] = Field(default_factory=list, max_length=100)
    architecture: list[ArchitectureFinding] = Field(default_factory=list, max_length=100)
    engineering: list[EngineeringFinding] = Field(default_factory=list, max_length=100)
    dependencies: list[DependencyFinding] = Field(default_factory=list, max_length=100)


# --- issues (deterministic, from existing findings) -------------------------------------------


IssueSource = Literal["audit", "architecture", "engineering", "dependencies"]


class EvidenceLink(BaseModel):
    """A source reference. `verified` is True only when the quote was checked against page text."""

    source_document: str
    source_pages: list[int]
    evidence_snippet: str = ""
    cited_by: IssueSource
    verified: bool = False
    grounding: Grounding | None = None


class Issue(BaseModel):
    issue_id: str
    commitment_id: str
    source: IssueSource
    summary: str
    details: list[str] = Field(default_factory=list)
    evidence: list[EvidenceLink] = Field(default_factory=list)


class BlockingDependency(BaseModel):
    name: str
    commitment_id: str
    status: str
    blocker_risk: str
    missing_information: list[str] = Field(default_factory=list)


# --- LLM output ------------------------------------------------------------------------------


class RemediationOption(BaseModel):
    option: Text
    tradeoffs: Text = ""


class RecommendationDraft(BaseModel):
    commitment_ids: StrList
    issue_ids: StrList = Field(default_factory=list)
    title: Text
    issue: Text
    why_it_matters: Text = ""
    action: Text
    rationale: Text = ""
    alternatives: list[RemediationOption] = Field(default_factory=list, max_length=4)
    open_questions: StrList = Field(default_factory=list)
    dependencies: StrList = Field(default_factory=list)
    consequence_if_unresolved: Text = ""
    plan_phase: OptPhase = None
    roles: Roles = Field(default_factory=list)
    assumptions: StrList = Field(default_factory=list)


class RecommendationsOutput(BaseModel):
    recommendations: list[RecommendationDraft] = Field(default_factory=list, max_length=30)


# --- response --------------------------------------------------------------------------------


class Recommendation(BaseModel):
    recommendation_id: str
    priority: Priority
    priority_reasons: list[str]
    plan_phase: PlanPhase
    commitment_ids: list[str]
    issue_ids: list[str]
    source_documents: list[str]
    evidence: list[EvidenceLink]
    related_risks: list[str] = Field(default_factory=list)
    related_dependencies: list[str] = Field(default_factory=list)
    # Agent-generated (not source facts):
    title: str
    issue: str
    why_it_matters: str = ""
    action: str
    rationale: str = ""
    alternatives: list[RemediationOption] = Field(default_factory=list)
    open_questions: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    consequence_if_unresolved: str = ""
    roles: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)


class PlanGroup(BaseModel):
    phase: PlanPhase
    label: str
    recommendation_ids: list[str]


class CommitmentRef(BaseModel):
    commitment_id: str
    title: str
    status: CommitmentStatus
    priority: Priority


ReadinessVerdict = Literal["not_ready", "proceed_with_caution", "no_blocking_issues_identified"]


class ReadinessSummary(BaseModel):
    verdict: ReadinessVerdict
    headline: str
    status_counts: dict[str, int]
    priority_counts: dict[str, int]
    open_risks: int
    resolved_risks: int = 0
    resolution_note: str
    critical_commitments: list[CommitmentRef]
    top_actions: list[str]
    blocking_dependencies: list[BlockingDependency]
    assumptions_to_confirm: list[str]
    resolve_before_proceeding: list[str]


class RecommendationsResponse(BaseModel):
    project_id: str
    analysis_run_id: str | None = None
    run_id: str | None = None
    recommendations: list[Recommendation]
    issues: list[Issue]
    plan: list[PlanGroup]
    readiness: ReadinessSummary
    uncovered_commitment_ids: list[str] = Field(default_factory=list)
    partial: bool = False
    warnings: list[str] = Field(default_factory=list)
    quality_flags: list[QualityFlag] = Field(default_factory=list)
    token_usage: TokenUsageSummary | None = None
