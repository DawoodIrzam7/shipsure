import re
from enum import Enum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, ValidationInfo, field_validator

from app.quality.coercion import record_coercion
from app.schemas.documents import DocumentInput


def _tolerant(allowed: tuple[str, ...], fallback: str, aliases: dict[str, str] | None = None):
    """Normalise LLM enum-like strings; unknown values degrade to a conservative fallback."""
    aliases = aliases or {}

    def normalise(v: object, info: ValidationInfo) -> object:
        if isinstance(v, str):
            key = v.strip().lower().replace("-", "_").replace(" ", "_")
            key = aliases.get(key, key)
            if key in allowed:
                return key
        record_coercion(info.field_name, v, fallback)
        return fallback

    return BeforeValidator(normalise)


def _coerce_str_list(v: object) -> list[str]:
    """LLMs often return a bare string or null where a list is expected."""
    if v is None:
        return []
    if isinstance(v, str):
        return [v] if v.strip() else []
    if isinstance(v, (list, tuple, set)):
        return [x if isinstance(x, str) else str(x) for x in v if x is not None]
    return [str(v)]


def _coerce_pages(v: object) -> list[int]:
    """Accept 3, "3", "1, 2", [1, "2"]; drop anything that is not a page number."""
    if v is None:
        return []
    items = v if isinstance(v, (list, tuple, set)) else [v]
    pages: list[int] = []
    for item in items:
        if isinstance(item, bool):
            continue
        if isinstance(item, int):
            pages.append(item)
        elif isinstance(item, str):
            pages.extend(int(n) for n in re.findall(r"\d+", item))
    return [p for p in pages if p >= 1]


def _coerce_text(v: object) -> str:
    if v is None:
        return ""
    if isinstance(v, str):
        return v
    if isinstance(v, (list, tuple)):
        return "; ".join(str(x) for x in v if x is not None)
    return str(v)


def _coerce_opt_text(v: object) -> str | None:
    return None if v is None else _coerce_text(v)


def _coerce_tristate(v: object) -> bool | None:
    """true/false stay; "partial", "unclear", null etc. mean 'not determinable' (None)."""
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        key = v.strip().lower()
        if key in {"true", "yes", "y", "supported", "supports", "fully"}:
            return True
        if key in {"false", "no", "n", "unsupported", "not supported"}:
            return False
    return None


def _coerce_ident(v: object) -> object:
    """Ids sometimes arrive as numbers; keep None/containers invalid so they still fail."""
    if isinstance(v, bool) or v is None or isinstance(v, (list, dict, tuple, set)):
        return v
    return str(v).strip()


TriState = Annotated[bool | None, BeforeValidator(_coerce_tristate)]
Ident = Annotated[str, BeforeValidator(_coerce_ident)]
Text = Annotated[str, BeforeValidator(_coerce_text)]
OptText = Annotated[str | None, BeforeValidator(_coerce_opt_text)]
StrList = Annotated[list[str], BeforeValidator(_coerce_str_list)]
PageList = Annotated[list[int], BeforeValidator(_coerce_pages)]

Confidence = Annotated[
    Literal["low", "medium", "high"], _tolerant(("low", "medium", "high"), "medium")
]
RiskLevel = Annotated[
    Literal["low", "medium", "high"],
    _tolerant(("low", "medium", "high"), "medium", {"critical": "high", "severe": "high"}),
]
TimelineRisk = Annotated[
    Literal["low", "medium", "high", "unknown"],
    _tolerant(
        ("low", "medium", "high", "unknown"),
        "unknown",
        {"critical": "high", "severe": "high", "unverified": "unknown"},
    ),
]
DependencyStatus = Annotated[
    Literal["confirmed", "unconfirmed", "assumed", "unknown"],
    _tolerant(
        ("confirmed", "unconfirmed", "assumed", "unknown"),
        "unknown",
        {
            "unverified": "unconfirmed",
            "not_confirmed": "unconfirmed",
            "pending": "unconfirmed",
            "documented": "confirmed",
            "verified": "confirmed",
            "implied": "assumed",
            "undocumented": "unknown",
            "not_documented": "unknown",
        },
    ),
]


class CommitmentStatus(str, Enum):
    SUPPORTED = "Supported"
    PARTIALLY_SUPPORTED = "Partially Supported"
    UNSUPPORTED = "Unsupported"
    UNVERIFIED = "Unverified"


def _coerce_commitment_status(v: object) -> object:
    """Map LLM wording to a CommitmentStatus; anything unrecognised is Unverified."""
    if isinstance(v, CommitmentStatus):
        return v
    if isinstance(v, str):
        key = v.strip().lower().replace("_", " ").replace("-", " ")
        for member in CommitmentStatus:
            if member.value.lower() == key:
                return member
        if key in {"partial", "partially"}:
            return CommitmentStatus.PARTIALLY_SUPPORTED
        if key in {"not supported", "contradicted"}:
            return CommitmentStatus.UNSUPPORTED
    record_coercion("status", v, CommitmentStatus.UNVERIFIED.value)
    return CommitmentStatus.UNVERIFIED


class EvidenceType(str, Enum):
    FACT = "fact"
    INFERENCE = "inference"
    UNKNOWN = "unknown"


EvidenceT = Annotated[
    EvidenceType,
    _tolerant(
        ("fact", "inference", "unknown"),
        "unknown",
        {
            "inferred": "inference",
            "assumption": "inference",
            "assumed": "inference",
            "explicit": "fact",
            "documented": "fact",
            "stated": "fact",
        },
    ),
]


class Grounding(str, Enum):
    """Result of checking the evidence quote against the source page text."""

    VERIFIED = "verified"
    APPROXIMATE = "approximate"
    NOT_FOUND = "not_found"
    INVALID_REFERENCE = "invalid_reference"
    MISSING = "missing"


class CommitmentCategory(str, Enum):
    DELIVERY = "delivery"
    FUNCTIONAL = "functional"
    NON_FUNCTIONAL = "non_functional"
    INTEGRATION = "integration"
    SECURITY = "security"
    AVAILABILITY = "availability"
    PERFORMANCE = "performance"
    ASSUMPTION = "assumption"
    CONSTRAINT = "constraint"
    ACCEPTANCE = "acceptance"
    OTHER = "other"


class ExtractedCommitment(BaseModel):
    commitment_id: Ident
    title: Text
    description: Text
    category: CommitmentCategory = CommitmentCategory.OTHER
    source_document: Text
    source_pages: PageList = Field(min_length=1)
    evidence_snippet: Text
    evidence_type: EvidenceT
    confidence: Confidence = "medium"
    requirement: OptText = None
    assumptions: StrList = Field(default_factory=list)
    grounding: Grounding | None = None
    grounding_note: str | None = None
    stable_key: str | None = None

    @field_validator("category", mode="before")
    @classmethod
    def coerce_category(cls, v: object) -> CommitmentCategory:
        if isinstance(v, CommitmentCategory):
            return v
        if isinstance(v, str):
            key = v.strip().lower().replace("-", "_").replace(" ", "_")
            aliases: dict[str, CommitmentCategory] = {
                "timeline": CommitmentCategory.DELIVERY,
                "reliability": CommitmentCategory.AVAILABILITY,
                "nfr": CommitmentCategory.NON_FUNCTIONAL,
            }
            if key in aliases:
                return aliases[key]
            try:
                return CommitmentCategory(key)
            except ValueError:
                pass
        if v is not None:
            record_coercion("category", v, CommitmentCategory.OTHER.value)
        return CommitmentCategory.OTHER


class ArchitectureFinding(BaseModel):
    commitment_id: Ident
    supports_commitment: TriState
    summary: Text
    gaps: StrList = Field(default_factory=list)
    contradictions: StrList = Field(default_factory=list)
    evidence_refs: StrList = Field(default_factory=list)
    source_document: OptText = None
    source_pages: PageList = Field(default_factory=list)
    missing_evidence: StrList = Field(default_factory=list)
    risk: Text = ""
    recommendation: Text = ""


class EngineeringFinding(BaseModel):
    commitment_id: Ident
    timeline_risk: TimelineRisk
    summary: Text
    estimate_conflicts: StrList = Field(default_factory=list)
    scope_gaps: StrList = Field(default_factory=list)
    evidence_refs: StrList = Field(default_factory=list)
    source_document: OptText = None
    source_pages: PageList = Field(default_factory=list)
    risks: StrList = Field(default_factory=list)
    recommendations: StrList = Field(default_factory=list)
    disclaimer: str = "Engineering assessment is based only on supplied documents."


class DependencyItem(BaseModel):
    name: Text
    status: DependencyStatus
    blocker_risk: RiskLevel
    notes: Text
    source_document: OptText = None
    source_pages: PageList = Field(default_factory=list)
    missing_information: StrList = Field(default_factory=list)
    recommended_action: Text = ""


class DependencyFinding(BaseModel):
    commitment_id: Ident
    dependencies: list[DependencyItem] = Field(default_factory=list)
    summary: Text
    open_questions: StrList = Field(default_factory=list)


class LedgerCommitment(BaseModel):
    commitment_id: Ident
    title: Text
    description: Text
    source_document: Text
    source_pages: PageList
    evidence_snippet: Text
    evidence_type: EvidenceT
    status: CommitmentStatus
    confidence: Confidence
    risk: Text
    recommendation: Text
    assumptions: StrList = Field(default_factory=list)
    audit_notes: OptText = None
    explanation: Text = ""
    contradictory_evidence: StrList = Field(default_factory=list)
    related_findings: StrList = Field(default_factory=list)
    grounding: Grounding | None = None
    grounding_note: str | None = None
    stable_key: str | None = None

    _coerce_status = field_validator("status", mode="before")(
        lambda v: _coerce_commitment_status(v)
    )


class AuditVerdict(BaseModel):
    """What the auditor LLM returns; static evidence fields are merged in from extraction."""

    commitment_id: Ident
    status: CommitmentStatus
    confidence: Confidence = "medium"
    risk: Text = ""
    recommendation: Text = ""
    assumptions: StrList = Field(default_factory=list)
    audit_notes: OptText = None
    explanation: Text = ""
    contradictory_evidence: StrList = Field(default_factory=list)
    related_findings: StrList = Field(default_factory=list)

    _coerce_status = field_validator("status", mode="before")(
        lambda v: _coerce_commitment_status(v)
    )


class AgentStepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


class AgentStep(BaseModel):
    agent_id: str
    label: str
    status: AgentStepStatus
    error: str | None = None
    duration_ms: int | None = None
    model: str | None = None
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    llm_calls: int | None = None


ProjectId = Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:-]+$")]


class AnalyzeRequest(BaseModel):
    project_id: ProjectId
    documents: list[DocumentInput] = Field(min_length=1, max_length=10)


class TokenUsageSummary(BaseModel):
    total_tokens: int = 0
    by_agent: list[dict] = Field(default_factory=list)


class QualityFlag(BaseModel):
    code: str
    message: str
    agent_id: str | None = None
    commitment_id: str | None = None


class AnalyzeResponse(BaseModel):
    project_id: str
    run_id: str | None = None
    commitments: list[ExtractedCommitment]
    architecture: list[ArchitectureFinding]
    engineering: list[EngineeringFinding]
    dependencies: list[DependencyFinding]
    ledger: list[LedgerCommitment]
    agent_steps: list[AgentStep]
    token_usage: TokenUsageSummary | None = None
    partial: bool = False
    failed_agents: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    quality_flags: list[QualityFlag] = Field(default_factory=list)


class ImpactRequest(BaseModel):
    project_id: ProjectId
    change_description: str = Field(min_length=3, max_length=2000)
    documents: list[DocumentInput] = Field(min_length=1, max_length=10)
    previous_ledger: list[LedgerCommitment] = Field(default_factory=list, max_length=100)


class EvidenceRef(BaseModel):
    source_document: str
    source_pages: list[int]
    evidence_snippet: str
    grounding: Grounding | None = None


class StatusChange(BaseModel):
    commitment_id: Ident
    title: Text
    previous_status: CommitmentStatus
    new_status: CommitmentStatus
    reason: str
    previous_commitment_id: str | None = None
    match: Literal["stable_key", "similar"] | None = None
    previous_confidence: str | None = None
    new_confidence: str | None = None
    previous_evidence: EvidenceRef | None = None
    new_evidence: EvidenceRef | None = None


class CommitmentDelta(BaseModel):
    commitment_id: str
    title: str
    status: CommitmentStatus
    evidence: EvidenceRef
    reason: str | None = None


class ImpactResponse(BaseModel):
    project_id: str
    change_description: str
    analysis: AnalyzeResponse
    status_changes: list[StatusChange]
    added: list[CommitmentDelta] = Field(default_factory=list)
    removed: list[CommitmentDelta] = Field(default_factory=list)
    unchanged_count: int = 0