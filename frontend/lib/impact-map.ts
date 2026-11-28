/** Maps the /impact response. Relative imports only so Node tests can import this file. */
import type { AnalysisResult, ChangeImpactEntry, ImpactDelta, ImpactEvidence } from "@/types";
import { mapAnalyzeResponse } from "./map-fastapi-analysis.ts";

type Raw = Record<string, unknown>;

/** Entries kept in storage; only the newest keep their full re-run analysis. */
export const MAX_IMPACT_ENTRIES = 10;
export const MAX_IMPACT_ANALYSES = 3;

function evidence(raw: unknown): ImpactEvidence | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const e = raw as Raw;
  return {
    sourceDocument: String(e.source_document ?? ""),
    sourcePages: Array.isArray(e.source_pages) ? e.source_pages.filter((p): p is number => typeof p === "number") : [],
    evidenceSnippet: String(e.evidence_snippet ?? ""),
    grounding: (e.grounding as ImpactEvidence["grounding"]) ?? undefined,
  };
}

function delta(raw: Raw): ImpactDelta {
  return {
    commitmentId: String(raw.commitment_id),
    title: String(raw.title ?? ""),
    status: raw.status as ImpactDelta["status"],
    evidence: evidence(raw.evidence) ?? { sourceDocument: "", sourcePages: [], evidenceSnippet: "" },
    reason: raw.reason != null ? String(raw.reason) : undefined,
  };
}

export function mapImpactResponse(options: {
  projectId: string;
  changeDescription: string;
  documentNames: string[];
  previousAnalysisId: string;
  body: Raw;
  now?: Date;
}): ChangeImpactEntry {
  const { body } = options;
  const analysisRaw = body.analysis as Raw | undefined;
  if (!analysisRaw) throw new Error("Invalid change impact response from the backend.");
  const analysis: AnalysisResult = mapAnalyzeResponse(options.projectId, options.documentNames, analysisRaw);
  const changes = (body.status_changes as Raw[] | undefined) ?? [];
  const added = ((body.added as Raw[] | undefined) ?? []).map(delta);
  const removed = ((body.removed as Raw[] | undefined) ?? []).map(delta);
  return {
    id: globalThis.crypto.randomUUID(),
    projectId: options.projectId,
    createdAt: (options.now ?? new Date()).toISOString(),
    changeDescription: options.changeDescription,
    affectedCommitmentIds: [
      ...changes.map((c) => String(c.commitment_id)),
      ...added.map((a) => a.commitmentId),
      ...removed.map((r) => r.commitmentId),
    ],
    statusChanges: changes.map((c) => ({
      commitmentId: String(c.commitment_id),
      title: String(c.title ?? ""),
      previousStatus: c.previous_status as ChangeImpactEntry["statusChanges"][number]["previousStatus"],
      newStatus: c.new_status as ChangeImpactEntry["statusChanges"][number]["newStatus"],
      reason: String(c.reason ?? ""),
      previousCommitmentId: c.previous_commitment_id != null ? String(c.previous_commitment_id) : undefined,
      match: (c.match as "stable_key" | "similar" | undefined) ?? undefined,
      previousEvidence: evidence(c.previous_evidence),
      newEvidence: evidence(c.new_evidence),
    })),
    added,
    removed,
    unchangedCount: typeof body.unchanged_count === "number" ? body.unchanged_count : undefined,
    previousAnalysisId: options.previousAnalysisId,
    newAnalysisId: analysis.id,
    analysis,
  };
}

/** Newest first; older entries lose their bulky re-run analysis to protect the storage quota. */
export function addImpactEntry(entries: ChangeImpactEntry[], entry: ChangeImpactEntry): ChangeImpactEntry[] {
  return [entry, ...entries.filter((e) => e.id !== entry.id)]
    .slice(0, MAX_IMPACT_ENTRIES)
    .map((e, i) => (i < MAX_IMPACT_ANALYSES || !e.analysis ? e : { ...e, analysis: undefined }));
}
