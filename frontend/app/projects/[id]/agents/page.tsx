"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AgentActivity } from "@/components/agents/AgentActivity";
import { AgentCatalogView } from "@/components/agents/AgentCatalogView";
import { AnalysisNotices } from "@/components/agents/AnalysisNotices";
import { useProject } from "@/components/projects/ProjectProvider";
import { AGENT_CATALOG } from "@/lib/agents/catalog";
import { prepareDocuments } from "@/lib/analysis-payload";
import { LIMITS } from "@/lib/constants";
import { isAiEnabledClient } from "@/lib/feature-flags";
import {
  AnalysisCancelledError,
  retryAnalysisAgent,
  runFullAnalysis,
} from "@/lib/analysis-service";
import { saveAnalysis } from "@/lib/local-storage";
import type { AgentId, AgentStepState } from "@/types";

function formatElapsed(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m > 0 ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
}

const PENDING_STEPS: AgentStepState[] = AGENT_CATALOG.map((a) => ({
  agentId: a.agentId,
  label: a.name,
  status: "pending",
}));

export default function AgentActivityPage() {
  const { projectId, project, analysis, refresh } = useProject();
  const [steps, setSteps] = useState<AgentStepState[]>([]);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [justFinished, setJustFinished] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const aiOn = isAiEnabledClient();

  useEffect(() => () => abortRef.current?.abort(), []);

  const preflight = useMemo(() => {
    if (!project?.documents.length) return null;
    try {
      return { ok: true as const, ...prepareDocuments(project.documents, LIMITS.maxExtractedCharsTotal) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  }, [project?.documents]);

  useEffect(() => {
    if (!running) return;
    setElapsed(0);
    const started = Date.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1000)),
      1000
    );
    return () => clearInterval(timer);
  }, [running]);

  if (!project) return null;

  const docCount = project.documents.length;
  const canRun = aiOn && !running && docCount > 0 && preflight?.ok !== false;

  async function execute(run: (signal: AbortSignal) => ReturnType<typeof runFullAnalysis>) {
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    setNotice(null);
    setJustFinished(false);
    try {
      const result = await run(controller.signal);
      saveAnalysis(result);
      refresh();
      setSteps(result.agentSteps);
      setJustFinished(true);
    } catch (e) {
      setSteps([]);
      if (e instanceof AnalysisCancelledError) setNotice(e.message);
      else setError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  }

  function runAnalysis() {
    if (!canRun) return;
    void execute((signal) =>
      runFullAnalysis({
        projectId,
        documents: project!.documents,
        callbacks: { onStepUpdate: setSteps },
        signal,
      })
    );
  }

  function handleRetry(agentId: AgentId) {
    if (!aiOn || !analysis || running) return;
    void execute((signal) =>
      retryAnalysisAgent(
        agentId,
        projectId,
        project!.documents,
        analysis,
        { onStepUpdate: setSteps },
        signal
      )
    );
  }

  const displaySteps: AgentStepState[] = running
    ? steps.length > 0
      ? steps
      : PENDING_STEPS
    : steps.length > 0
      ? steps
      : analysis?.agentSteps?.length
        ? analysis.agentSteps
        : PENDING_STEPS;

  const commitmentCount = analysis?.ledger.length ?? 0;

  return (
    <div className="space-y-6">
      <section
        className={`card p-6 ${
          running ? "border-sky-200 bg-sky-50/50" : "border-cyan-100 bg-cyan-50/40"
        }`}
        aria-live="polite"
      >
        {running ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Your agents are analysing {docCount}{" "}
                {docCount === 1 ? "document" : "documents"}…
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Extracting commitments, then checking architecture, engineering
                and dependencies in parallel, then an adversarial audit. This
                usually takes 2–3 minutes — keep this tab open.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <p className="rounded-full bg-white px-4 py-1.5 font-mono text-sm font-semibold text-sky-800 shadow-sm ring-1 ring-sky-100">
                {formatElapsed(elapsed)}
              </p>
              <button
                type="button"
                className="btn-secondary text-sm"
                onClick={() => abortRef.current?.abort()}
              >
                Cancel
              </button>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-sky-100"
              role="progressbar"
              aria-label="Analysis in progress"
            >
              <div className="h-full w-1/3 animate-pulse rounded-full bg-sky-500" />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {commitmentCount > 0 ? "Analysis complete" : "Run analysis"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {docCount === 0
                  ? "Upload at least one PDF before running the analysis."
                  : commitmentCount > 0
                    ? `${commitmentCount} commitments assessed across ${docCount} ${
                        docCount === 1 ? "document" : "documents"
                      }. Re-run after changing documents.`
                    : `Five agents will analyse ${docCount} ${
                        docCount === 1 ? "document" : "documents"
                      } and build your commitment ledger.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {docCount === 0 && (
                <Link href={`/projects/${projectId}/upload`} className="btn-primary">
                  Upload PDFs
                </Link>
              )}
              {docCount > 0 && (
                <button
                  type="button"
                  className="btn-primary px-6 py-3 text-base"
                  disabled={!canRun}
                  onClick={runAnalysis}
                >
                  {commitmentCount > 0 ? "Re-run analysis" : "Run analysis"}
                </button>
              )}
            </div>
          </div>
        )}
        {!running && preflight && (
          preflight.ok ? (
            <p className="mt-3 text-xs text-slate-500">
              {preflight.totalChars.toLocaleString()} of{" "}
              {LIMITS.maxExtractedCharsTotal.toLocaleString()} characters will be sent.
              {preflight.skippedPages.length > 0 &&
                ` Unreadable pages are left out: ${preflight.skippedPages
                  .map((s) => `${s.document} p. ${s.pages.join(", ")}`)
                  .join("; ")}.`}
            </p>
          ) : (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">
              {preflight.error}
            </p>
          )
        )}
        {!aiOn && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            AI is turned off. Set{" "}
            <code className="font-mono">NEXT_PUBLIC_AI_ENABLED=true</code> in{" "}
            <code className="font-mono">frontend/.env.local</code> and restart
            the dev server.
          </p>
        )}
      </section>

      {error && (
        <div
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          role="alert"
        >
          <p className="font-semibold">Analysis failed</p>
          <p className="mt-0.5 break-words">{error}</p>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700" role="status">
          {notice}
        </div>
      )}

      {justFinished && !running && !error && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            analysis?.partial
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          <p className="font-semibold">
            {analysis?.partial
              ? `Finished with gaps — ${commitmentCount} commitments saved; see the notes below.`
              : `Done — ${commitmentCount} commitments are ready to review.`}
          </p>
          <div className="flex gap-2">
            <Link href={`/projects/${projectId}/ledger`} className="btn-primary text-sm">
              View commitments
            </Link>
            <Link href={`/projects/${projectId}/reports`} className="btn-secondary text-sm">
              Report
            </Link>
          </div>
        </div>
      )}

      {!running && <AnalysisNotices analysis={analysis} />}

      <AgentActivity
        steps={displaySteps}
        aiEnabled={aiOn}
        running={running}
        onRetry={analysis && !running ? handleRetry : undefined}
      />

      <AgentCatalogView />
    </div>
  );
}
