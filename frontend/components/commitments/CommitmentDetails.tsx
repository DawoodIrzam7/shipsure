"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadAnalysis, loadRecommendations } from "@/lib/local-storage";
import { isStale, recommendationsForCommitment } from "@/lib/recommendations";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { PriorityBadge } from "@/components/recommendations/RecommendationsView";
import type { Grounding, LedgerCommitment, Recommendation } from "@/types";

const GROUNDING_LABELS: Record<Grounding, string> = {
  verified: "Evidence check: quote found on the cited page.",
  approximate: "Evidence check: quote is paraphrased — wording differs from the document.",
  not_found: "Evidence check: quote not found in the document.",
  invalid_reference: "Evidence check: the cited document or page does not exist.",
  missing: "Evidence check: no quote was provided.",
};

export function CommitmentDetails({
  projectId,
  commitmentId,
}: {
  projectId: string;
  commitmentId: string;
}) {
  const [item, setItem] = useState<LedgerCommitment | null>(null);
  const [recs, setRecs] = useState<{ items: Recommendation[]; stale: boolean } | null>(null);

  useEffect(() => {
    const analysis = loadAnalysis(projectId);
    const found = analysis?.ledger.find((c) => c.commitmentId === commitmentId);
    setItem(found ?? null);
    const set = loadRecommendations(projectId);
    setRecs(
      set
        ? { items: recommendationsForCommitment(set, commitmentId), stale: isStale(set, analysis) }
        : null
    );
  }, [projectId, commitmentId]);

  if (!item) {
    return (
      <div className="space-y-2 text-sm text-slate-600">
        <p>
          Commitment not found in saved analysis. Phase 1 does not create
          placeholder commitments — run analysis after LLM integration.
        </p>
        <Link
          href={`/projects/${projectId}/ledger`}
          className="text-cyan-800 underline"
        >
          Back to commitment ledger
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href={`/projects/${projectId}/ledger`}
        className="text-sm text-cyan-800 hover:underline"
      >
        ← Back to ledger
      </Link>
      <header>
        <p className="font-mono text-xs text-slate-500">{item.commitmentId}</p>
        <h1 className="text-2xl font-bold">{item.title}</h1>
        <div className="mt-2 flex flex-wrap gap-2">
          <StatusBadge status={item.status} />
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize">
            confidence: {item.confidence}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">
            evidence: {item.evidenceType}
          </span>
        </div>
      </header>

      <section className="card p-5">
        <h2 className="font-semibold">Description</h2>
        <p className="mt-2 text-sm text-slate-700">{item.description}</p>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Source evidence</h2>
        <p className="mt-2 text-sm">
          {item.sourceDocument} · pages {item.sourcePages.join(", ")}
        </p>
        <blockquote className="mt-3 border-l-4 border-cyan-500 pl-3 text-sm italic text-slate-700">
          {item.evidenceSnippet}
        </blockquote>
        {item.grounding && (
          <p
            className={`mt-3 text-xs ${
              item.grounding === "verified" ? "text-emerald-700" : "text-amber-800"
            }`}
          >
            {GROUNDING_LABELS[item.grounding]}
            {item.groundingNote && ` — ${item.groundingNote}`}
          </p>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <FindingCard
          title="Architecture"
          body={item.architectureFinding?.summary || "No architecture finding"}
          extra={item.architectureFinding?.gaps}
        />
        <FindingCard
          title="Engineering"
          body={item.engineeringFinding?.summary || "No engineering finding"}
          extra={item.engineeringFinding?.estimateConflicts}
          footer={item.engineeringFinding?.disclaimer}
        />
        <FindingCard
          title="Dependencies"
          body={item.dependencyFinding?.summary || "No dependency finding"}
          extra={item.dependencyFinding?.openQuestions}
        />
      </section>

      <section className="card p-5">
        <h2 className="font-semibold">Final assessment</h2>
        <p className="mt-2 text-sm">
          <strong>Risk:</strong> {item.risk}
        </p>
        <p className="mt-2 text-sm">
          <strong>Recommendation:</strong> {item.recommendation}
        </p>
        {item.auditNotes && (
          <p className="mt-2 text-sm">
            <strong>Audit notes:</strong> {item.auditNotes}
          </p>
        )}
        {item.assumptions.length > 0 && (
          <ul className="mt-3 list-disc pl-5 text-sm text-slate-700">
            {item.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Remediation recommendations</h2>
          <Link
            href={`/projects/${projectId}/recommendations?commitment=${encodeURIComponent(item.commitmentId)}`}
            className="text-sm text-cyan-800 hover:underline"
          >
            Open in Recommendations →
          </Link>
        </div>
        {!recs ? (
          <p className="mt-2 text-sm text-slate-600">
            No recommendations generated yet for this project.
          </p>
        ) : recs.items.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">
            No recommendation targets this commitment
            {item.status === "Supported" ? " (supported, no specialist risk flagged)." : "."}
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {recs.items.map((r) => (
              <li key={r.recommendationId} className="flex flex-wrap items-start gap-2">
                <PriorityBadge priority={r.priority} />
                <span>
                  <span className="font-mono text-xs text-slate-500">{r.recommendationId}</span>{" "}
                  <strong>{r.title}</strong> — {r.action}
                </span>
              </li>
            ))}
          </ul>
        )}
        {recs?.stale && (
          <p className="mt-2 text-xs text-amber-800">
            Generated from an earlier analysis — regenerate to refresh.
          </p>
        )}
      </section>
    </div>
  );
}

function FindingCard({
  title,
  body,
  extra,
  footer,
}: {
  title: string;
  body: string;
  extra?: string[];
  footer?: string;
}) {
  return (
    <div className="card p-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
        {title}
      </h3>
      <p className="mt-2 text-sm text-slate-700">{body}</p>
      {extra && extra.length > 0 && (
        <ul className="mt-2 list-disc pl-4 text-xs text-slate-600">
          {extra.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {footer && (
        <p className="mt-2 text-xs text-slate-500 italic">{footer}</p>
      )}
    </div>
  );
}