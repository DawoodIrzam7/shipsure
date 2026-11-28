"use client";

import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { LIMITS } from "@/lib/constants";
import { isAiEnabledClient } from "@/lib/feature-flags";
import { useProject } from "@/components/projects/ProjectProvider";
import { AnalysisCancelledError } from "@/lib/analysis-service";
import { formatDateTime } from "@/lib/format-date";
import { adoptImpactAnalysis, runChangeImpact } from "@/lib/impact-service";
import { formatPages } from "@/lib/recommendations";
import type { ChangeImpactEntry, ImpactEvidence } from "@/types";

export default function ChangeImpactPage() {
  const { projectId, project, analysis, history, refresh } = useProject();
  const [changeText, setChangeText] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const aiOn = isAiEnabledClient();

  useEffect(() => () => abortRef.current?.abort(), []);

  async function runImpact() {
    if (!project || !analysis || !changeText.trim()) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    try {
      await runChangeImpact({
        projectId,
        changeDescription: changeText.trim(),
        documents: project.documents,
        previousAnalysis: analysis,
        signal: controller.signal,
      });
      setChangeText("");
      refresh();
    } catch (e) {
      setError(
        e instanceof AnalysisCancelledError || e instanceof Error ? e.message : "Change impact failed"
      );
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  }

  function adopt(entry: ChangeImpactEntry) {
    const ok = window.confirm(
      "Replace the current analysis with this change impact result? The Commitment Ledger will show " +
        "the new statuses and existing recommendations will be marked out of date."
    );
    if (!ok) return;
    try {
      adoptImpactAnalysis(projectId, entry.id);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not use this result");
    }
  }

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <h3 className="text-lg font-semibold">Change Impact</h3>
        <p className="mt-1 text-sm text-slate-600">
          Describe a proposed change. The agents re-assess the documents with it and compare the
          result against your current analysis. Your current analysis is not changed unless you
          choose to use the new result.
        </p>
        <textarea
          className="input mt-3 min-h-[100px]"
          value={changeText}
          onChange={(e) => setChangeText(e.target.value)}
          placeholder='e.g. "Add a fifth external integration to the project."'
          maxLength={LIMITS.maxChangeDescriptionChars}
          disabled={running}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={
              !aiOn ||
              !analysis ||
              !project?.documents.length ||
              changeText.trim().length < 3 ||
              running
            }
            onClick={() => void runImpact()}
          >
            {running ? "Running change impact…" : "Run change impact"}
          </button>
          {running && (
            <button type="button" className="btn-secondary" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          )}
        </div>
        {!analysis && (
          <p className="mt-2 text-sm text-slate-600">Run an analysis first to have a baseline.</p>
        )}
        {!aiOn && (
          <p className="mt-2 text-sm text-slate-600">
            Enable AI in frontend and backend env, with LiteLLM key on the server only.
          </p>
        )}
        {error && (
          <p className="mt-2 text-sm text-rose-600" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="card p-5">
        <h4 className="font-semibold">Results</h4>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No change impact runs yet.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {history.map((h) => (
              <ImpactEntry
                key={h.id}
                entry={h}
                isCurrent={h.newAnalysisId === analysis?.id}
                onAdopt={() => adopt(h)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ImpactEntry({
  entry: h,
  isCurrent,
  onAdopt,
}: {
  entry: ChangeImpactEntry;
  isCurrent: boolean;
  onAdopt: () => void;
}) {
  const added = h.added ?? [];
  const removed = h.removed ?? [];
  return (
    <li className="rounded-xl border border-slate-200 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{h.changeDescription}</p>
          <p className="text-xs text-slate-500">
            {formatDateTime(h.createdAt)}
            {h.adoptedAt && ` · used as current analysis ${formatDateTime(h.adoptedAt)}`}
          </p>
        </div>
        {isCurrent ? (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">
            Current analysis
          </span>
        ) : h.analysis ? (
          <button type="button" className="btn-secondary text-xs" onClick={onAdopt}>
            Use as current analysis
          </button>
        ) : null}
      </div>

      <p className="mt-2 text-xs text-slate-600">
        {h.statusChanges.length} status change{h.statusChanges.length === 1 ? "" : "s"} ·{" "}
        {added.length} added · {removed.length} removed
        {h.unchangedCount != null && ` · ${h.unchangedCount} unchanged`}
      </p>

      {h.statusChanges.length > 0 && (
        <div className="mt-3">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Changed</h5>
          <ul className="mt-1 space-y-2">
            {h.statusChanges.map((c) => (
              <li key={c.commitmentId} className="rounded-lg bg-slate-50 p-2.5">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-500">{c.commitmentId}</span>
                  <span className="font-medium">{c.title}</span>
                  <StatusBadge status={c.previousStatus} />
                  <span aria-hidden>→</span>
                  <StatusBadge status={c.newStatus} />
                  {c.match === "similar" && (
                    <span className="text-xs text-slate-500">
                      (matched by similar wording to {c.previousCommitmentId})
                    </span>
                  )}
                </p>
                {c.reason && <p className="mt-1 text-xs text-slate-600">{c.reason}</p>}
                {(c.previousEvidence || c.newEvidence) && (
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    <EvidenceBox label="Before" evidence={c.previousEvidence} />
                    <EvidenceBox label="After" evidence={c.newEvidence} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {added.length > 0 && <DeltaList title="Added" items={added} />}
      {removed.length > 0 && <DeltaList title="Removed" items={removed} />}
    </li>
  );
}

function DeltaList({ title, items }: { title: string; items: NonNullable<ChangeImpactEntry["added"]> }) {
  return (
    <div className="mt-3">
      <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h5>
      <ul className="mt-1 space-y-2">
        {items.map((d) => (
          <li key={d.commitmentId} className="rounded-lg bg-slate-50 p-2.5">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-500">{d.commitmentId}</span>
              <span className="font-medium">{d.title}</span>
              <StatusBadge status={d.status} />
            </p>
            <EvidenceBox evidence={d.evidence} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function EvidenceBox({ label, evidence }: { label?: string; evidence?: ImpactEvidence }) {
  if (!evidence?.sourceDocument) {
    return label ? <p className="text-xs text-slate-400">{label}: no evidence recorded</p> : null;
  }
  return (
    <div className="mt-1 text-xs">
      <p className="text-slate-500">
        {label && <strong>{label}: </strong>}
        {evidence.sourceDocument} · {formatPages(evidence.sourcePages)}
        {evidence.grounding && evidence.grounding !== "verified" && ` · quote ${evidence.grounding.replace("_", " ")}`}
      </p>
      {evidence.evidenceSnippet && (
        <blockquote className="mt-0.5 border-l-2 border-cyan-400 pl-2 italic text-slate-700">
          {evidence.evidenceSnippet}
        </blockquote>
      )}
    </div>
  );
}
