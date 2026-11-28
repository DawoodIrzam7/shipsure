/**
 * Recommendations: request building, response mapping, filtering.
 * Type-only imports so Node tests can import this file directly.
 */
import type {
  AnalysisResult,
  EvidenceLink,
  PlanPhase,
  Recommendation,
  RecommendationPriority,
  RecommendationSet,
  RemediationIssue,
} from "@/types";
import { ledgerToApi } from "./analysis-payload.ts";

type Raw = Record<string, unknown>;

export const PRIORITIES: RecommendationPriority[] = ["Critical", "High", "Medium", "Low"];

export const PHASE_LABELS: Record<PlanPhase, string> = {
  before_commitment: "Resolve before project commitment",
  planning: "Resolve during project planning",
  implementation: "Resolve during implementation",
  before_delivery: "Validate before delivery",
  monitor: "Monitor throughout delivery",
};

const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => x != null).map(String) : [];
const nums = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
const str = (v: unknown): string => (v == null ? "" : String(v));

/** Snake-case request body built only from the stored analysis (no document text). */
export function buildRecommendationsRequest(analysis: AnalysisResult): Raw {
  return {
    project_id: analysis.projectId,
    analysis_run_id: analysis.runId ?? null,
    ledger: ledgerToApi(analysis.ledger),
    commitments: analysis.commitments
      .filter((c) => c.category)
      .map((c) => ({ commitment_id: c.commitmentId, category: c.category })),
    architecture: analysis.architecture.map((f) => ({
      commitment_id: f.commitmentId,
      supports_commitment: f.supportsCommitment,
      summary: f.summary,
      gaps: f.gaps,
      contradictions: f.contradictions,
      evidence_refs: f.evidenceRefs,
      source_document: f.sourceDocument ?? null,
      source_pages: f.sourcePages ?? [],
      missing_evidence: f.missingEvidence ?? [],
      risk: f.risk ?? "",
      recommendation: f.recommendation ?? "",
    })),
    engineering: analysis.engineering.map((f) => ({
      commitment_id: f.commitmentId,
      timeline_risk: f.timelineRisk,
      summary: f.summary,
      estimate_conflicts: f.estimateConflicts,
      scope_gaps: f.scopeGaps,
      evidence_refs: f.evidenceRefs,
      source_document: f.sourceDocument ?? null,
      source_pages: f.sourcePages ?? [],
      risks: f.risks ?? [],
      recommendations: f.recommendations ?? [],
    })),
    dependencies: analysis.dependencies.map((f) => ({
      commitment_id: f.commitmentId,
      summary: f.summary,
      open_questions: f.openQuestions,
      dependencies: f.dependencies.map((d) => ({
        name: d.name,
        status: d.status,
        blocker_risk: d.blockerRisk,
        notes: d.notes,
        source_document: d.sourceDocument ?? null,
        source_pages: d.sourcePages ?? [],
        missing_information: d.missingInformation ?? [],
        recommended_action: d.recommendedAction ?? "",
      })),
    })),
  };
}

function mapEvidence(raw: Raw): EvidenceLink {
  return {
    sourceDocument: str(raw.source_document),
    sourcePages: nums(raw.source_pages),
    evidenceSnippet: str(raw.evidence_snippet),
    citedBy: raw.cited_by as EvidenceLink["citedBy"],
    verified: raw.verified === true,
    grounding: (raw.grounding as EvidenceLink["grounding"]) ?? undefined,
  };
}

const evidenceList = (v: unknown) => ((v as Raw[] | undefined) ?? []).map(mapEvidence);

function mapRecommendation(raw: Raw): Recommendation {
  return {
    recommendationId: str(raw.recommendation_id),
    priority: raw.priority as RecommendationPriority,
    priorityReasons: strList(raw.priority_reasons),
    planPhase: raw.plan_phase as PlanPhase,
    commitmentIds: strList(raw.commitment_ids),
    issueIds: strList(raw.issue_ids),
    sourceDocuments: strList(raw.source_documents),
    evidence: evidenceList(raw.evidence),
    relatedRisks: strList(raw.related_risks),
    relatedDependencies: strList(raw.related_dependencies),
    title: str(raw.title),
    issue: str(raw.issue),
    whyItMatters: str(raw.why_it_matters),
    action: str(raw.action),
    rationale: str(raw.rationale),
    alternatives: ((raw.alternatives as Raw[] | undefined) ?? []).map((a) => ({
      option: str(a.option),
      tradeoffs: str(a.tradeoffs),
    })),
    openQuestions: strList(raw.open_questions),
    dependencies: strList(raw.dependencies),
    consequenceIfUnresolved: str(raw.consequence_if_unresolved),
    roles: strList(raw.roles),
    assumptions: strList(raw.assumptions),
  };
}

function mapIssue(raw: Raw): RemediationIssue {
  return {
    issueId: str(raw.issue_id),
    commitmentId: str(raw.commitment_id),
    source: raw.source as RemediationIssue["source"],
    summary: str(raw.summary),
    details: strList(raw.details),
    evidence: evidenceList(raw.evidence),
  };
}

export function mapRecommendationsResponse(
  body: Raw,
  analysis: Pick<AnalysisResult, "id" | "projectId">,
  now: Date = new Date()
): RecommendationSet {
  const r = (body.readiness as Raw | undefined) ?? {};
  const usage = body.token_usage as Raw | null | undefined;
  return {
    id: globalThis.crypto.randomUUID(),
    projectId: analysis.projectId,
    analysisId: analysis.id,
    createdAt: now.toISOString(),
    runId: body.run_id ? str(body.run_id) : undefined,
    recommendations: ((body.recommendations as Raw[] | undefined) ?? []).map(mapRecommendation),
    issues: ((body.issues as Raw[] | undefined) ?? []).map(mapIssue),
    plan: ((body.plan as Raw[] | undefined) ?? []).map((g) => ({
      phase: g.phase as PlanPhase,
      label: str(g.label),
      recommendationIds: strList(g.recommendation_ids),
    })),
    readiness: {
      verdict: (r.verdict as RecommendationSet["readiness"]["verdict"]) ?? "not_ready",
      headline: str(r.headline),
      statusCounts: (r.status_counts as Record<string, number>) ?? {},
      priorityCounts: (r.priority_counts as Record<string, number>) ?? {},
      openRisks: typeof r.open_risks === "number" ? r.open_risks : 0,
      resolvedRisks: typeof r.resolved_risks === "number" ? r.resolved_risks : 0,
      resolutionNote: str(r.resolution_note),
      criticalCommitments: ((r.critical_commitments as Raw[] | undefined) ?? []).map((c) => ({
        commitmentId: str(c.commitment_id),
        title: str(c.title),
        status: c.status as RecommendationSet["readiness"]["criticalCommitments"][number]["status"],
        priority: c.priority as RecommendationPriority,
      })),
      topActions: strList(r.top_actions),
      blockingDependencies: ((r.blocking_dependencies as Raw[] | undefined) ?? []).map((d) => ({
        name: str(d.name),
        commitmentId: str(d.commitment_id),
        status: str(d.status),
        blockerRisk: str(d.blocker_risk),
        missingInformation: strList(d.missing_information),
      })),
      assumptionsToConfirm: strList(r.assumptions_to_confirm),
      resolveBeforeProceeding: strList(r.resolve_before_proceeding),
    },
    uncoveredCommitmentIds: strList(body.uncovered_commitment_ids),
    partial: body.partial === true,
    warnings: strList(body.warnings),
    totalTokens: typeof usage?.total_tokens === "number" ? usage.total_tokens : undefined,
  };
}

export type RecommendationFilter = {
  priority?: RecommendationPriority | "all";
  commitmentId?: string | "all";
};

export function filterRecommendations(
  recs: Recommendation[],
  filter: RecommendationFilter
): Recommendation[] {
  return recs.filter(
    (r) =>
      (!filter.priority || filter.priority === "all" || r.priority === filter.priority) &&
      (!filter.commitmentId ||
        filter.commitmentId === "all" ||
        r.commitmentIds.includes(filter.commitmentId))
  );
}

/** A set is stale when a newer analysis replaced the one it was generated from. */
export function isStale(set: RecommendationSet | null, analysis: AnalysisResult | null): boolean {
  return !!set && !!analysis && set.analysisId !== analysis.id;
}

export function recommendationsForCommitment(
  set: RecommendationSet | null,
  commitmentId: string
): Recommendation[] {
  return set?.recommendations.filter((r) => r.commitmentIds.includes(commitmentId)) ?? [];
}

export function formatPages(pages: number[]): string {
  if (pages.length === 0) return "no page";
  return (pages.length === 1 ? "p. " : "pp. ") + pages.join(", ");
}
