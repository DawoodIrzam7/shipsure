"""Deterministic parts of remediation planning: issues, priority, traceability, readiness.

Nothing here calls an LLM. Evidence always comes from the analysis (never from model output).
"""

from collections import defaultdict
from dataclasses import dataclass, field

from app.schemas.analysis import (
    ArchitectureFinding,
    CommitmentCategory,
    CommitmentStatus,
    DependencyFinding,
    EngineeringFinding,
    EvidenceType,
    Grounding,
    LedgerCommitment,
)
from app.schemas.recommendations import (
    PLAN_PHASE_LABELS,
    PLAN_PHASES,
    PRIORITY_ORDER,
    BlockingDependency,
    CommitmentRef,
    EvidenceLink,
    Issue,
    PlanGroup,
    PlanPhase,
    Priority,
    ReadinessSummary,
    Recommendation,
    RecommendationsRequest,
)

CLIENT_FACING = {
    CommitmentCategory.DELIVERY,
    CommitmentCategory.SECURITY,
    CommitmentCategory.AVAILABILITY,
    CommitmentCategory.PERFORMANCE,
    CommitmentCategory.ACCEPTANCE,
}

DEFAULT_PHASE: dict[Priority, PlanPhase] = {
    Priority.CRITICAL: "before_commitment",
    Priority.HIGH: "planning",
    Priority.MEDIUM: "implementation",
    Priority.LOW: "before_delivery",
}
EARLY_PHASES: tuple[PlanPhase, ...] = ("before_commitment", "planning")

RESOLUTION_NOTE = (
    "Recommendations are proposals only. No risk is treated as resolved until the source "
    "documents are updated and a new analysis shows the commitment as Supported."
)


@dataclass
class CommitmentContext:
    commitment: LedgerCommitment
    category: CommitmentCategory
    architecture: list[ArchitectureFinding] = field(default_factory=list)
    engineering: list[EngineeringFinding] = field(default_factory=list)
    dependencies: list[DependencyFinding] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)
    priority: Priority = Priority.LOW
    priority_reasons: list[str] = field(default_factory=list)
    risk_factors: list[str] = field(default_factory=list)

    @property
    def cid(self) -> str:
        return self.commitment.commitment_id


def commitment_evidence(c: LedgerCommitment) -> EvidenceLink:
    return EvidenceLink(
        source_document=c.source_document,
        source_pages=list(c.source_pages),
        evidence_snippet=c.evidence_snippet,
        cited_by="audit",
        verified=c.grounding == Grounding.VERIFIED,
        grounding=c.grounding,
    )


def _specialist_evidence(document: str | None, pages: list[int], cited_by) -> list[EvidenceLink]:
    if not document or not pages:
        return []
    return [EvidenceLink(source_document=document, source_pages=list(pages), cited_by=cited_by)]


def build_contexts(req: RecommendationsRequest) -> list[CommitmentContext]:
    categories = {c.commitment_id: c.category for c in req.commitments}
    contexts = {
        c.commitment_id: CommitmentContext(c, categories.get(c.commitment_id, CommitmentCategory.OTHER))
        for c in req.ledger
    }
    for attr in ("architecture", "engineering", "dependencies"):
        for finding in getattr(req, attr):
            ctx = contexts.get(finding.commitment_id)
            if ctx is not None:
                getattr(ctx, attr).append(finding)
    for ctx in contexts.values():
        ctx.issues = _issues_for(ctx)
        _prioritize(ctx)
    return list(contexts.values())


def _issues_for(ctx: CommitmentContext) -> list[Issue]:
    c = ctx.commitment
    cid = ctx.cid
    issues: list[Issue] = []
    if c.status != CommitmentStatus.SUPPORTED:
        issues.append(
            Issue(
                issue_id=f"ISS-{cid}-AUD",
                commitment_id=cid,
                source="audit",
                summary=c.risk or c.explanation or f"Commitment is {c.status.value}",
                details=[*c.contradictory_evidence][:4],
                evidence=[commitment_evidence(c)],
            )
        )
    for n, f in enumerate(ctx.architecture, 1):
        if f.supports_commitment is True and not f.gaps and not f.contradictions:
            continue
        issues.append(
            Issue(
                issue_id=f"ISS-{cid}-ARC" + (f"-{n}" if n > 1 else ""),
                commitment_id=cid,
                source="architecture",
                summary=f.summary,
                details=[*f.contradictions, *f.gaps, *f.missing_evidence][:6],
                evidence=_specialist_evidence(f.source_document, f.source_pages, "architecture"),
            )
        )
    for n, f in enumerate(ctx.engineering, 1):
        if f.timeline_risk not in ("medium", "high") and not f.estimate_conflicts and not f.scope_gaps:
            continue
        issues.append(
            Issue(
                issue_id=f"ISS-{cid}-ENG" + (f"-{n}" if n > 1 else ""),
                commitment_id=cid,
                source="engineering",
                summary=f.summary,
                details=[f"Timeline risk: {f.timeline_risk}", *f.estimate_conflicts, *f.scope_gaps][:6],
                evidence=_specialist_evidence(f.source_document, f.source_pages, "engineering"),
            )
        )
    n = 0
    for f in ctx.dependencies:
        for d in f.dependencies:
            if d.status == "confirmed" and d.blocker_risk == "low":
                continue
            n += 1
            issues.append(
                Issue(
                    issue_id=f"ISS-{cid}-DEP-{n}",
                    commitment_id=cid,
                    source="dependencies",
                    summary=f"{d.name}: {d.status}, {d.blocker_risk} blocker risk. {d.notes}".strip(),
                    details=list(d.missing_information)[:4],
                    evidence=_specialist_evidence(d.source_document, d.source_pages, "dependencies"),
                )
            )
    return issues


def _risk_factors(ctx: CommitmentContext) -> list[str]:
    factors: list[str] = []
    for f in ctx.dependencies:
        for d in f.dependencies:
            if d.blocker_risk == "high" and d.status != "confirmed":
                factors.append(f"Dependency '{d.name}' is {d.status} with high blocker risk")
    if any(f.timeline_risk == "high" for f in ctx.engineering):
        factors.append("Engineering review rates the timeline risk as high")
    if any(f.supports_commitment is False or f.contradictions for f in ctx.architecture):
        factors.append("Architecture review found a contradiction or no support")
    return factors


def _prioritize(ctx: CommitmentContext) -> None:
    """Explicit rules so every priority can be explained (and tested) without a model."""
    c = ctx.commitment
    risk = _risk_factors(ctx)
    impact = ctx.category in CLIENT_FACING
    reasons = [f"Commitment status is {c.status.value}"]
    if impact:
        reasons.append(f"Client-facing {ctx.category.value.replace('_', ' ')} commitment")
    reasons.extend(risk)

    if c.status == CommitmentStatus.UNSUPPORTED:
        priority = Priority.CRITICAL if (risk or impact) else Priority.HIGH
    elif c.status in (CommitmentStatus.PARTIALLY_SUPPORTED, CommitmentStatus.UNVERIFIED):
        priority = Priority.HIGH if (risk or impact) else Priority.MEDIUM
    else:
        priority = Priority.MEDIUM if risk else Priority.LOW

    if c.confidence == "low":
        reasons.append("Auditor confidence is low")
    if c.grounding in (Grounding.NOT_FOUND, Grounding.INVALID_REFERENCE, Grounding.MISSING):
        reasons.append("Source evidence could not be verified against the document text")
    ctx.priority = priority
    ctx.priority_reasons = reasons
    ctx.risk_factors = risk


def needs_recommendation(ctx: CommitmentContext) -> bool:
    """Non-supported commitments always; Supported ones only when a specialist flagged a risk."""
    return ctx.commitment.status != CommitmentStatus.SUPPORTED or bool(ctx.risk_factors)


def priority_rank(p: Priority) -> int:
    return PRIORITY_ORDER.index(p)


def select_for_recommendation(contexts: list[CommitmentContext], limit: int) -> tuple[list[CommitmentContext], list[CommitmentContext]]:
    order = {ctx.cid: i for i, ctx in enumerate(contexts)}
    candidates = sorted(
        (c for c in contexts if needs_recommendation(c)),
        key=lambda c: (-priority_rank(c.priority), order[c.cid]),
    )
    return candidates[:limit], candidates[limit:]


def prompt_payload(ctx: CommitmentContext) -> dict:
    c = ctx.commitment
    return {
        "commitment_id": ctx.cid,
        "title": c.title,
        "description": c.description,
        "status": c.status.value,
        "confidence": c.confidence,
        "category": ctx.category.value,
        "priority": ctx.priority.value,
        "evidence": {
            "document": c.source_document,
            "pages": c.source_pages,
            "quote": c.evidence_snippet,
            "verified": c.grounding == Grounding.VERIFIED,
            "evidence_type": c.evidence_type.value,
        },
        "audit": {
            "risk": c.risk,
            "explanation": c.explanation,
            "recommendation": c.recommendation,
            "contradictory_evidence": c.contradictory_evidence,
            "assumptions": c.assumptions,
        },
        "issues": [
            {"issue_id": i.issue_id, "source": i.source, "summary": i.summary, "details": i.details}
            for i in ctx.issues
        ],
        "dependencies": [
            {
                "name": d.name,
                "status": d.status,
                "blocker_risk": d.blocker_risk,
                "missing_information": d.missing_information,
            }
            for f in ctx.dependencies
            for d in f.dependencies
        ],
        "specialist_suggestions": [
            *(f.recommendation for f in ctx.architecture),
            *(r for f in ctx.engineering for r in f.recommendations),
            *(d.recommended_action for f in ctx.dependencies for d in f.dependencies),
        ],
    }


def _dedupe(items) -> list:
    seen = set()
    out = []
    for item in items:
        key = item if isinstance(item, str) else item.model_dump_json()
        if item and key not in seen:
            seen.add(key)
            out.append(item)
    return out


def finalize(
    drafts: list[tuple[object, list[CommitmentContext]]],
    *,
    flag,
) -> list[Recommendation]:
    """Turn validated drafts into traceable recommendations; IDs are assigned in priority order."""
    built: list[tuple[int, int, Recommendation]] = []
    for idx, (draft, linked) in enumerate(drafts):
        top = max(linked, key=lambda c: priority_rank(c.priority))
        allowed_issues = {i.issue_id: i for c in linked for i in c.issues}
        issue_ids = [i for i in draft.issue_ids if i in allowed_issues]
        for unknown in sorted(set(draft.issue_ids) - set(allowed_issues)):
            flag("recommendation_unknown_issue", f"Unknown issue id {unknown} ignored", top.cid)
        if not issue_ids:
            issue_ids = list(allowed_issues)
        phase = draft.plan_phase or DEFAULT_PHASE[top.priority]
        if top.priority == Priority.CRITICAL and phase not in EARLY_PHASES:
            flag(
                "recommendation_phase_adjusted",
                f"Critical recommendation moved from '{phase}' to 'before_commitment'",
                top.cid,
            )
            phase = "before_commitment"
        evidence = _dedupe(
            [commitment_evidence(c.commitment) for c in linked]
            + [e for i in issue_ids for e in allowed_issues[i].evidence]
        )
        reasons = top.priority_reasons if len(linked) == 1 else [f"{top.cid}: {r}" for r in top.priority_reasons]
        rec = Recommendation(
            recommendation_id="",
            priority=top.priority,
            priority_reasons=reasons,
            plan_phase=phase,
            commitment_ids=[c.cid for c in linked],
            issue_ids=issue_ids,
            source_documents=sorted({e.source_document for e in evidence}),
            evidence=evidence,
            related_risks=_dedupe(c.commitment.risk for c in linked),
            related_dependencies=_dedupe(
                d.name for c in linked for f in c.dependencies for d in f.dependencies
            ),
            title=draft.title,
            issue=draft.issue,
            why_it_matters=draft.why_it_matters,
            action=draft.action,
            rationale=draft.rationale,
            alternatives=draft.alternatives[:3],
            open_questions=draft.open_questions[:5],
            dependencies=draft.dependencies[:5],
            consequence_if_unresolved=draft.consequence_if_unresolved,
            roles=draft.roles,
            assumptions=draft.assumptions[:5],
        )
        built.append((-priority_rank(top.priority), idx, rec))
    built.sort(key=lambda t: (t[0], t[1]))
    recs = [r for _, _, r in built]
    for n, rec in enumerate(recs, 1):
        rec.recommendation_id = f"REC-{n:03d}"
    return recs


def build_plan(recs: list[Recommendation]) -> list[PlanGroup]:
    groups: dict[str, list[str]] = defaultdict(list)
    for r in recs:
        groups[r.plan_phase].append(r.recommendation_id)
    return [
        PlanGroup(phase=p, label=PLAN_PHASE_LABELS[p], recommendation_ids=groups[p])
        for p in PLAN_PHASES
        if groups[p]
    ]


def blocking_dependencies(contexts: list[CommitmentContext]) -> list[BlockingDependency]:
    out: list[BlockingDependency] = []
    seen: set[tuple[str, str]] = set()
    for ctx in contexts:
        for f in ctx.dependencies:
            for d in f.dependencies:
                key = (d.name.lower(), ctx.cid)
                if d.blocker_risk == "high" and d.status != "confirmed" and key not in seen:
                    seen.add(key)
                    out.append(
                        BlockingDependency(
                            name=d.name,
                            commitment_id=ctx.cid,
                            status=d.status,
                            blocker_risk=d.blocker_risk,
                            missing_information=list(d.missing_information)[:4],
                        )
                    )
    return out


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("" if n == 1 else "s")


def readiness(contexts: list[CommitmentContext], recs: list[Recommendation]) -> ReadinessSummary:
    """Deterministic: computed from statuses and findings, so it holds even if no model call succeeds."""
    status_counts = {s.value: 0 for s in CommitmentStatus}
    for ctx in contexts:
        status_counts[ctx.commitment.status.value] += 1
    priority_counts = {p.value: 0 for p in reversed(PRIORITY_ORDER)}
    for r in recs:
        priority_counts[r.priority.value] += 1

    critical = [
        CommitmentRef(
            commitment_id=ctx.cid,
            title=ctx.commitment.title,
            status=ctx.commitment.status,
            priority=ctx.priority,
        )
        for ctx in sorted(contexts, key=lambda c: -priority_rank(c.priority))
        if ctx.priority == Priority.CRITICAL or ctx.commitment.status == CommitmentStatus.UNSUPPORTED
    ]
    blockers = blocking_dependencies(contexts)
    unsupported = status_counts[CommitmentStatus.UNSUPPORTED.value]
    uncertain = (
        status_counts[CommitmentStatus.PARTIALLY_SUPPORTED.value]
        + status_counts[CommitmentStatus.UNVERIFIED.value]
    )
    any_critical = any(c.priority == Priority.CRITICAL for c in contexts)
    any_high = any(c.priority == Priority.HIGH for c in contexts)

    if unsupported or any_critical or blockers:
        verdict = "not_ready"
        parts = []
        if unsupported:
            parts.append(_plural(unsupported, "unsupported commitment"))
        if any_critical:
            parts.append(_plural(sum(c.priority == Priority.CRITICAL for c in contexts), "critical-priority commitment"))
        if blockers:
            parts.append(f"{len(blockers)} blocking dependenc{'y' if len(blockers) == 1 else 'ies'}")
        headline = "Not ready to commit: " + ", ".join(parts) + " must be resolved first."
    elif uncertain or any_high:
        verdict = "proceed_with_caution"
        headline = (
            f"Proceed with caution: {_plural(uncertain, 'commitment')} "
            f"{'is' if uncertain == 1 else 'are'} only partially supported or unverified."
        )
    else:
        verdict = "no_blocking_issues_identified"
        headline = (
            "No blocking issues were identified in the supplied documents. This is not a delivery "
            "guarantee: it only reflects what the documents state."
        )

    assumptions: list[str] = []
    for ctx in contexts:
        c = ctx.commitment
        if c.status != CommitmentStatus.SUPPORTED:
            assumptions.extend(f"{ctx.cid}: {a}" for a in c.assumptions)
        if c.evidence_type != EvidenceType.FACT:
            assumptions.append(f"{ctx.cid}: relies on inferred rather than explicitly stated evidence")
    for r in recs:
        assumptions.extend(f"{r.recommendation_id}: {a}" for a in r.assumptions)

    early = [r for r in recs if r.plan_phase == "before_commitment"]
    resolve_first = [f"{r.recommendation_id}: {r.title}" for r in early]
    covered = {cid for r in recs for cid in r.commitment_ids}
    resolve_first.extend(
        f"{c.commitment_id}: {c.title} ({c.status.value}, no recommendation generated)"
        for c in critical
        if c.commitment_id not in covered
    )

    return ReadinessSummary(
        verdict=verdict,
        headline=headline,
        status_counts=status_counts,
        priority_counts=priority_counts,
        open_risks=sum(len(c.issues) for c in contexts),
        resolution_note=RESOLUTION_NOTE,
        critical_commitments=critical,
        top_actions=[f"{r.recommendation_id}: {r.title}" for r in recs[:5]],
        blocking_dependencies=blockers,
        assumptions_to_confirm=_dedupe(assumptions)[:15],
        resolve_before_proceeding=resolve_first,
    )
