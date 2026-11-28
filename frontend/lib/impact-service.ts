"use client";

import { ledgerToApi, prepareDocuments } from "@/lib/analysis-payload";
import { AnalysisCancelledError } from "@/lib/analysis-service";
import { LIMITS } from "@/lib/constants";
import { isAiEnabledClient, AI_DISABLED_MESSAGE } from "@/lib/feature-flags";
import { runImpactOnBackend } from "@/lib/fastapi-client";
import { mapImpactResponse } from "@/lib/impact-map";
import { loadImpacts, saveAnalysis, saveImpact } from "@/lib/local-storage";
import type { AnalysisResult, ChangeImpactEntry, ProjectDocument } from "@/types";

/** Runs a change impact. The result is stored beside the baseline; it does not replace it. */
export async function runChangeImpact(options: {
  projectId: string;
  changeDescription: string;
  documents: ProjectDocument[];
  previousAnalysis: AnalysisResult;
  signal?: AbortSignal;
}): Promise<ChangeImpactEntry> {
  if (!isAiEnabledClient()) {
    throw new Error(AI_DISABLED_MESSAGE);
  }
  const prepared = prepareDocuments(options.documents, LIMITS.maxExtractedCharsTotal);

  const res = await runImpactOnBackend(
    options.projectId,
    {
      project_id: options.projectId,
      change_description: options.changeDescription,
      documents: prepared.documents,
      previous_ledger: ledgerToApi(options.previousAnalysis.ledger),
    },
    { signal: options.signal, timeoutMs: LIMITS.analysisTimeoutMs }
  );

  if (!res.ok || !res.data) {
    if (res.cancelled) throw new AnalysisCancelledError(res.error);
    throw new Error(res.error ?? "Change impact failed");
  }

  const entry = mapImpactResponse({
    projectId: options.projectId,
    changeDescription: options.changeDescription,
    documentNames: prepared.documents.map((d) => d.name),
    previousAnalysisId: options.previousAnalysis.id,
    body: res.data,
  });
  saveImpact(entry);
  return entry;
}

/** Explicit user action: make the impact run's analysis the new baseline. */
export function adoptImpactAnalysis(projectId: string, entryId: string): void {
  const entries = loadImpacts(projectId);
  const entry = entries.find((e) => e.id === entryId);
  if (!entry?.analysis) throw new Error("This result is no longer stored. Run the change impact again.");
  saveAnalysis(entry.analysis);
  saveImpact({ ...entry, adoptedAt: new Date().toISOString() });
}
