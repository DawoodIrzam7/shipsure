import type {
  AgentId,
  AgentStepState,
  AnalysisResult,
  ArchitectureFinding,
  DependencyFinding,
  EngineeringFinding,
  ExtractedCommitment,
  Grounding,
  LedgerCommitment,
} from "@/types";
import { v4 as uuidv4 } from "uuid";

type Raw = Record<string, unknown>;

const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => x != null).map(String) : [];
const pages = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
const optStr = (v: unknown): string | undefined => (v != null && v !== "" ? String(v) : undefined);

/** Maps FastAPI AnalyzeResponse (snake_case JSON) to client AnalysisResult. */
export function mapAnalyzeResponse(
  projectId: string,
  documentNames: string[],
  body: Raw
): AnalysisResult {
  const list = (key: string) => (body[key] as Raw[] | undefined) ?? [];
  const commitments = list("commitments").map(mapCommitment);
  const architecture = list("architecture").map(mapArchitecture);
  const engineering = list("engineering").map(mapEngineering);
  const dependencies = list("dependencies").map(mapDependency);
  const ledger = list("ledger").map((raw) => {
    const item = mapLedger(raw);
    item.architectureFinding = architecture.find((f) => f.commitmentId === item.commitmentId);
    item.engineeringFinding = engineering.find((f) => f.commitmentId === item.commitmentId);
    item.dependencyFinding = dependencies.find((f) => f.commitmentId === item.commitmentId);
    return item;
  });

  return {
    id: uuidv4(),
    projectId,
    createdAt: new Date().toISOString(),
    commitments,
    architecture,
    engineering,
    dependencies,
    ledger,
    agentSteps: list("agent_steps").map(mapStep),
    documentNames,
    runId: optStr(body.run_id),
    partial: body.partial === true,
    failedAgents: strList(body.failed_agents),
    warnings: strList(body.warnings),
    qualityFlags: list("quality_flags").map((f) => ({
      code: String(f.code),
      message: String(f.message ?? ""),
      agentId: optStr(f.agent_id),
      commitmentId: optStr(f.commitment_id),
    })),
  };
}

function mapStep(raw: Raw): AgentStepState {
  return {
    agentId: raw.agent_id as AgentId,
    label: String(raw.label ?? ""),
    status: raw.status as AgentStepState["status"],
    error: raw.error != null ? String(raw.error) : undefined,
    model: raw.model != null ? String(raw.model) : undefined,
    usage:
      raw.total_tokens != null
        ? {
            promptTokens:
              typeof raw.prompt_tokens === "number" ? raw.prompt_tokens : undefined,
            completionTokens:
              typeof raw.completion_tokens === "number"
                ? raw.completion_tokens
                : undefined,
            totalTokens:
              typeof raw.total_tokens === "number" ? raw.total_tokens : undefined,
          }
        : undefined,
    durationMs: typeof raw.duration_ms === "number" ? raw.duration_ms : undefined,
    llmCalls: typeof raw.llm_calls === "number" ? raw.llm_calls : undefined,
  };
}

function mapCommitment(raw: Raw): ExtractedCommitment {
  return {
    commitmentId: String(raw.commitment_id),
    title: String(raw.title),
    description: String(raw.description),
    category: optStr(raw.category),
    sourceDocument: String(raw.source_document),
    sourcePages: pages(raw.source_pages),
    evidenceSnippet: String(raw.evidence_snippet),
    evidenceType: raw.evidence_type as ExtractedCommitment["evidenceType"],
    requirement: optStr(raw.requirement),
    assumptions: strList(raw.assumptions),
  };
}

function mapArchitecture(raw: Raw): ArchitectureFinding {
  return {
    commitmentId: String(raw.commitment_id),
    supportsCommitment:
      typeof raw.supports_commitment === "boolean" ? raw.supports_commitment : null,
    summary: String(raw.summary),
    gaps: strList(raw.gaps),
    contradictions: strList(raw.contradictions),
    evidenceRefs: strList(raw.evidence_refs),
    sourceDocument: optStr(raw.source_document),
    sourcePages: pages(raw.source_pages),
    missingEvidence: strList(raw.missing_evidence),
    risk: optStr(raw.risk),
    recommendation: optStr(raw.recommendation),
  };
}

function mapEngineering(raw: Raw): EngineeringFinding {
  return {
    commitmentId: String(raw.commitment_id),
    timelineRisk: raw.timeline_risk as EngineeringFinding["timelineRisk"],
    summary: String(raw.summary),
    estimateConflicts: strList(raw.estimate_conflicts),
    scopeGaps: strList(raw.scope_gaps),
    evidenceRefs: strList(raw.evidence_refs),
    disclaimer: String(raw.disclaimer ?? ""),
    sourceDocument: optStr(raw.source_document),
    sourcePages: pages(raw.source_pages),
    risks: strList(raw.risks),
    recommendations: strList(raw.recommendations),
  };
}

function mapDependency(raw: Raw): DependencyFinding {
  type Dep = DependencyFinding["dependencies"][number];
  const deps = ((raw.dependencies as Raw[] | undefined) ?? []).map((d) => ({
    name: String(d.name),
    status: d.status as Dep["status"],
    blockerRisk: d.blocker_risk as Dep["blockerRisk"],
    notes: String(d.notes ?? ""),
    sourceDocument: optStr(d.source_document),
    sourcePages: pages(d.source_pages),
    missingInformation: strList(d.missing_information),
    recommendedAction: optStr(d.recommended_action),
  }));
  return {
    commitmentId: String(raw.commitment_id),
    dependencies: deps,
    summary: String(raw.summary),
    openQuestions: strList(raw.open_questions),
  };
}

function mapLedger(raw: Raw): LedgerCommitment {
  return {
    commitmentId: String(raw.commitment_id),
    title: String(raw.title),
    description: String(raw.description),
    sourceDocument: String(raw.source_document),
    sourcePages: pages(raw.source_pages),
    evidenceSnippet: String(raw.evidence_snippet),
    evidenceType: raw.evidence_type as LedgerCommitment["evidenceType"],
    assumptions: strList(raw.assumptions),
    status: raw.status as LedgerCommitment["status"],
    confidence: raw.confidence as LedgerCommitment["confidence"],
    risk: String(raw.risk ?? ""),
    recommendation: String(raw.recommendation ?? ""),
    agentSources: ["extract", "architecture", "engineering", "dependencies", "audit"],
    auditNotes: optStr(raw.audit_notes),
    explanation: optStr(raw.explanation),
    contradictoryEvidence: strList(raw.contradictory_evidence),
    grounding: optStr(raw.grounding) as Grounding | undefined,
    groundingNote: optStr(raw.grounding_note),
    stableKey: optStr(raw.stable_key),
  };
}
