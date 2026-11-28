import json

from app.agents.base import AgentService
from app.agents.evidence import format_commitments_block, format_documents_block
from app.agents.llm_support import invoke_structured
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.llm.run_context import current_run
from app.prompts.system import AUDIT_SYSTEM
from app.schemas.analysis import (
    ArchitectureFinding,
    CommitmentStatus,
    DependencyFinding,
    EngineeringFinding,
    ExtractedCommitment,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput
from app.schemas.llm_outputs import AuditOutput

SPECIALISTS = ("architecture", "engineering", "dependencies")


class AuditInput:
    def __init__(
        self,
        documents: list[DocumentInput],
        commitments: list[ExtractedCommitment],
        architecture: list[ArchitectureFinding],
        engineering: list[EngineeringFinding],
        dependencies: list[DependencyFinding],
        change_description: str | None = None,
        unavailable_reviews: list[str] | None = None,
    ):
        self.documents = documents
        self.commitments = commitments
        self.architecture = architecture
        self.engineering = engineering
        self.dependencies = dependencies
        self.change_description = change_description
        self.unavailable_reviews = unavailable_reviews or []


def unverified_entry(c: ExtractedCommitment, note: str) -> LedgerCommitment:
    return LedgerCommitment(
        commitment_id=c.commitment_id,
        title=c.title,
        description=c.description,
        source_document=c.source_document,
        source_pages=c.source_pages,
        evidence_snippet=c.evidence_snippet,
        evidence_type=c.evidence_type,
        status=CommitmentStatus.UNVERIFIED,
        confidence="low",
        risk="Not assessed by the auditor",
        recommendation="Review manually or re-run the analysis",
        assumptions=c.assumptions,
        audit_notes=note,
    )


class AdversarialAuditorAgent(AgentService[AuditInput, list[LedgerCommitment]]):
    agent_id = "audit"
    label = "Adversarial Commitment Auditor"

    def __init__(self, llm: LLMClient | None = None) -> None:
        self._llm = llm or LLMClient()

    async def run(self, payload: AuditInput) -> list[LedgerCommitment]:
        ensure_litellm_ready()
        evidence = format_documents_block(
            payload.documents,
            max_chars=min(settings.audit_evidence_char_budget, settings.max_chars_total),
            agent_id=self.agent_id,
        )
        user = (
            format_commitments_block(payload.commitments)
            + "\n\nSPECIALIST FINDINGS BY COMMITMENT:\n"
            + findings_block(payload, max_chars=settings.audit_findings_char_budget)
            + "\n\nSOURCE EVIDENCE:\n"
            + evidence
        )
        if payload.unavailable_reviews:
            user = (
                "UNAVAILABLE REVIEWS (agent failed; do not assume they support anything): "
                + ", ".join(payload.unavailable_reviews)
                + "\n\n"
                + user
            )
        if payload.change_description:
            user = f"CHANGE TO ASSESS:\n{payload.change_description}\n\n{user}"

        output = await invoke_structured(
            self._llm,
            agent_id=self.agent_id,
            system=AUDIT_SYSTEM,
            user=user,
            output_model=AuditOutput,
            max_tokens=settings.max_output_tokens_audit,
        )
        verdicts = AuditOutput.model_validate(output).ledger
        by_id = {v.commitment_id: v for v in verdicts}
        ctx = current_run()
        expected = {c.commitment_id for c in payload.commitments}
        if ctx is not None:
            for extra in sorted(set(by_id) - expected):
                ctx.flag(
                    "audit_unknown_commitment",
                    "Auditor returned a verdict for an unknown commitment; ignored",
                    agent_id=self.agent_id,
                    commitment_id=extra,
                )
        ledger: list[LedgerCommitment] = []
        for c in payload.commitments:
            verdict = by_id.get(c.commitment_id)
            if verdict is None:
                if ctx is not None:
                    ctx.flag(
                        "audit_missing_verdict",
                        "Auditor returned no verdict; marked Unverified",
                        agent_id=self.agent_id,
                        commitment_id=c.commitment_id,
                    )
                ledger.append(unverified_entry(c, "Auditor returned no verdict"))
                continue
            ledger.append(
                LedgerCommitment(
                    commitment_id=c.commitment_id,
                    title=c.title,
                    description=c.description,
                    source_document=c.source_document,
                    source_pages=c.source_pages,
                    evidence_snippet=c.evidence_snippet,
                    evidence_type=c.evidence_type,
                    **verdict.model_dump(exclude={"commitment_id"}),
                )
            )
        return ledger


_SHRINK_STEPS = ((600, 6), (300, 4), (160, 3), (80, 2))


def _compact(value: object, text_cap: int, list_cap: int) -> object:
    if isinstance(value, str):
        return value if len(value) <= text_cap else value[: text_cap - 1] + "…"
    if isinstance(value, list):
        return [_compact(v, text_cap, list_cap) for v in value[:list_cap]]
    if isinstance(value, dict):
        return {
            k: _compact(v, text_cap, list_cap)
            for k, v in value.items()
            if v not in (None, "", [], {}) and k not in {"commitment_id", "disclaimer"}
        }
    return value


def findings_block(payload: AuditInput, *, max_chars: int) -> str:
    """Valid JSON grouped by commitment; fields shrink to fit, no commitment is dropped."""
    grouped: dict[str, dict[str, list[dict]]] = {
        c.commitment_id: {} for c in payload.commitments
    }
    for agent_id in SPECIALISTS:
        for finding in getattr(payload, agent_id):
            grouped.setdefault(finding.commitment_id, {}).setdefault(agent_id, []).append(
                finding.model_dump(mode="json")
            )
    text = ""
    for text_cap, list_cap in _SHRINK_STEPS:
        compacted = {
            cid: _compact(by_agent, text_cap, list_cap) for cid, by_agent in grouped.items()
        }
        text = json.dumps(compacted, ensure_ascii=False, separators=(",", ":"))
        if len(text) <= max_chars:
            return text
    ctx = current_run()
    if ctx is not None:
        ctx.warn(
            f"audit: specialist findings exceeded {max_chars:,} characters even after "
            "compaction; all commitments were kept with shortened fields"
        )
    return text
