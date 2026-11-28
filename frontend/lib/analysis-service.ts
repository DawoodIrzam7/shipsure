"use client";

import { AGENT_CATALOG } from "@/lib/agents/catalog";
import { prepareDocuments } from "@/lib/analysis-payload";
import { LIMITS } from "@/lib/constants";
import {
  AI_DISABLED_MESSAGE,
  isAiEnabledClient,
} from "@/lib/feature-flags";
import { analyzeProjectOnBackend } from "@/lib/fastapi-client";
import { mapAnalyzeResponse } from "@/lib/map-fastapi-analysis";
import type {
  AgentId,
  AgentStepState,
  AnalysisResult,
  ProjectDocument,
} from "@/types";

export type AnalysisCallbacks = {
  onStepUpdate: (steps: AgentStepState[]) => void;
};

export class AnalysisCancelledError extends Error {}

function assertAiEnabled(): void {
  if (!isAiEnabledClient()) {
    throw new Error(AI_DISABLED_MESSAGE);
  }
}

function runningSteps(): AgentStepState[] {
  return AGENT_CATALOG.map((a) => ({
    agentId: a.agentId,
    label: a.name,
    status: "running" as const,
  }));
}

/** Runs the five-agent pipeline on the FastAPI + LangGraph backend. */
export async function runFullAnalysis(options: {
  projectId: string;
  documents: ProjectDocument[];
  callbacks: AnalysisCallbacks;
  signal?: AbortSignal;
}): Promise<AnalysisResult> {
  assertAiEnabled();
  const prepared = prepareDocuments(options.documents, LIMITS.maxExtractedCharsTotal);
  options.callbacks.onStepUpdate(runningSteps());

  const res = await analyzeProjectOnBackend(
    { project_id: options.projectId, documents: prepared.documents },
    { signal: options.signal, timeoutMs: LIMITS.analysisTimeoutMs }
  );

  if (!res.ok || !res.data) {
    if (res.cancelled) throw new AnalysisCancelledError(res.error);
    throw new Error(res.error ?? "Analysis failed");
  }

  const result = mapAnalyzeResponse(
    options.projectId,
    prepared.documents.map((d) => d.name),
    res.data
  );
  const skipped = prepared.skippedPages.map(
    (s) => `${s.document}: page${s.pages.length > 1 ? "s" : ""} ${s.pages.join(", ")} had no readable text and were not analysed`
  );
  result.warnings = [...skipped, ...(result.warnings ?? [])];
  options.callbacks.onStepUpdate(result.agentSteps);
  return result;
}

/** Backend runs the full graph only — retry triggers a complete re-analysis. */
export async function retryAnalysisAgent(
  agentId: AgentId,
  projectId: string,
  documents: ProjectDocument[],
  partial: AnalysisResult,
  callbacks: AnalysisCallbacks,
  signal?: AbortSignal
): Promise<AnalysisResult> {
  void agentId;
  void partial;
  return runFullAnalysis({ projectId, documents, callbacks, signal });
}
