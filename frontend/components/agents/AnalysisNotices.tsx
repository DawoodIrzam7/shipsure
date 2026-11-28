"use client";

import type { AnalysisResult } from "@/types";

const AGENT_NAMES: Record<string, string> = {
  extract: "Commitment extractor",
  architecture: "Architecture reviewer",
  engineering: "Engineering estimator",
  dependencies: "Dependency investigator",
  audit: "Adversarial auditor",
};

/** Partial-result and quality notices for a saved analysis; renders nothing when clean. */
export function AnalysisNotices({ analysis }: { analysis: AnalysisResult | null }) {
  if (!analysis) return null;
  const failed = analysis.failedAgents ?? [];
  const warnings = analysis.warnings ?? [];
  const flags = analysis.qualityFlags ?? [];
  if (!analysis.partial && failed.length === 0 && warnings.length === 0 && flags.length === 0) {
    return null;
  }
  return (
    <div className="space-y-3">
      {(analysis.partial || failed.length > 0) && (
        <div
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          role="alert"
        >
          <p className="font-semibold">Partial analysis — some agents did not finish</p>
          <p className="mt-0.5">
            {failed.map((a) => AGENT_NAMES[a] ?? a).join(", ") || "One or more agents"} failed or
            were skipped. Commitments they would have reviewed are marked Unverified rather than
            guessed. Re-run the analysis to complete it.
          </p>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Analysis notes ({warnings.length})</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {flags.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          <summary className="cursor-pointer font-semibold">
            {flags.length} automatic quality check{flags.length === 1 ? "" : "s"} applied
          </summary>
          <p className="mt-1 text-xs text-slate-500">
            Evidence checks and output corrections made after the AI responded (for example a
            quote not found in the document, or a verdict downgraded for weak evidence).
          </p>
          <ul className="mt-2 space-y-1">
            {flags.map((f, i) => (
              <li key={`${f.code}-${f.commitmentId ?? ""}-${i}`} className="text-xs">
                <span className="font-mono text-slate-500">{f.code}</span>
                {f.commitmentId && <span className="font-mono"> · {f.commitmentId}</span>} — {f.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
