"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProject } from "@/components/projects/ProjectProvider";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { LIMITS, STORAGE_KEYS } from "@/lib/constants";
import { requestRecommendationsOnBackend } from "@/lib/fastapi-client";
import { AI_DISABLED_MESSAGE, isAiEnabledClient } from "@/lib/feature-flags";
import { loadRecommendations, saveRecommendations } from "@/lib/local-storage";
import {
  PHASE_LABELS,
  PRIORITIES,
  buildRecommendationsRequest,
  filterRecommendations,
  formatPages,
  isStale,
  mapRecommendationsResponse,
} from "@/lib/recommendations";
import type {
  EvidenceLink,
  ProjectDocument,
  Recommendation,
  RecommendationPriority,
  RecommendationSet,
  ReadinessSummary,
  RemediationIssue,
} from "@/types";

const PRIORITY_STYLE: Record<RecommendationPriority, string> = {
  Critical: "bg-rose-600 text-white ring-rose-700/30",
  High: "bg-orange-500/15 text-orange-900 ring-orange-500/30",
  Medium: "bg-amber-400/15 text-amber-900 ring-amber-500/30",
  Low: "bg-slate-500/10 text-slate-700 ring-slate-400/20",
};

const VERDICT: Record<ReadinessSummary["verdict"], { label: string; style: string }> = {
  not_ready: { label: "Not ready to commit", style: "bg-rose-50 text-rose-900 ring-rose-200" },
  proceed_with_caution: {
    label: "Proceed with caution",
    style: "bg-amber-50 text-amber-900 ring-amber-200",
  },
  no_blocking_issues_identified: {
    label: "No blocking issues identified",
    style: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  },
};

export function PriorityBadge({ priority }: { priority: RecommendationPriority }) {
  return (
    <span className={`badge-soft ring-1 ring-inset ${PRIORITY_STYLE[priority]}`}>{priority}</span>
  );
}

export function RecommendationsView({ initialCommitment }: { initialCommitment?: string }) {
  const { projectId, project, analysis } = useProject();
  const [set, setSet] = useState<RecommendationSet | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [priority, setPriority] = useState<RecommendationPriority | "all">("all");
  const [commitment, setCommitment] = useState<string>(initialCommitment ?? "all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const aiEnabled = isAiEnabledClient();

  useEffect(() => {
    setSet(loadRecommendations(projectId));
    const key = STORAGE_KEYS.recommendations(projectId);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key) setSet(loadRecommendations(projectId));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      abortRef.current?.abort();
    };
  }, [projectId]);

  const filtered = useMemo(
    () => filterRecommendations(set?.recommendations ?? [], { priority, commitmentId: commitment }),
    [set, priority, commitment]
  );
  const commitmentOptions = useMemo(() => {
    const ids = new Set(set?.recommendations.flatMap((r) => r.commitmentIds) ?? []);
    return (analysis?.ledger ?? []).filter((c) => ids.has(c.commitmentId));
  }, [set, analysis]);
  const issuesById = useMemo(
    () => new Map((set?.issues ?? []).map((i) => [i.issueId, i])),
    [set]
  );

  async function generate() {
    if (!analysis) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    const res = await requestRecommendationsOnBackend(
      projectId,
      buildRecommendationsRequest(analysis),
      { signal: controller.signal, timeoutMs: LIMITS.analysisTimeoutMs }
    );
    abortRef.current = null;
    setRunning(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? "Recommendation generation failed");
      return;
    }
    const next = mapRecommendationsResponse(res.data, analysis);
    saveRecommendations(next);
    setSet(next);
    setExpanded(null);
  }

  if (!analysis?.ledger.length) {
    return (
      <div className="card p-6 text-sm text-slate-600">
        Run an analysis first. Recommendations are generated from the Commitment Ledger and the
        specialist findings of your latest analysis.
      </div>
    );
  }

  const stale = isStale(set, analysis);

  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold">Recommendations &amp; remediation plan</h2>
          <p className="mt-1 text-sm text-slate-600">
            Built from your saved analysis ({analysis.ledger.length} commitments). Documents are
            not re-sent or re-analysed. Priorities, evidence links and the readiness summary are
            computed by rules from the analysis; the corrective actions are AI-generated proposals.
          </p>
          {!aiEnabled && <p className="mt-2 text-sm text-amber-800">{AI_DISABLED_MESSAGE}</p>}
        </div>
        <div className="flex gap-2">
          {running ? (
            <button type="button" className="btn-secondary" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            className="btn-primary"
            disabled={running || !aiEnabled}
            onClick={generate}
          >
            {running ? "Generating…" : set ? "Regenerate" : "Generate recommendations"}
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          {error}
        </div>
      )}
      {stale && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          These recommendations were generated from an earlier analysis. Regenerate them to match
          the current Commitment Ledger.
        </div>
      )}
      {set && (set.partial || set.warnings.length > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {set.partial && (
            <p className="font-medium">
              Incomplete: no recommendation was generated for{" "}
              {set.uncoveredCommitmentIds.join(", ") || "some commitments"}. Their priority and
              readiness impact are still included below.
            </p>
          )}
          <ul className="mt-1 list-disc pl-5">
            {set.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {!set ? (
        <div className="card p-6 text-sm text-slate-600">
          No recommendations yet. Generating them makes roughly one model call per six
          commitments that need attention; fully supported commitments without flagged risks are
          skipped.
        </div>
      ) : (
        <>
          <ReadinessCard projectId={projectId} readiness={set.readiness} />

          {set.plan.length > 0 && (
            <section className="card p-5">
              <h3 className="font-semibold">Remediation plan</h3>
              <p className="mt-1 text-xs text-slate-500">
                Suggested order of work. Roles are generic suggestions, not assignments.
              </p>
              <ol className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {set.plan.map((group, idx) => (
                  <li key={group.phase} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {idx + 1}. {PHASE_LABELS[group.phase] ?? group.label}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {group.recommendationIds.map((id) => {
                        const rec = set.recommendations.find((r) => r.recommendationId === id);
                        if (!rec) return null;
                        return (
                          <li key={id}>
                            <button
                              type="button"
                              className="flex w-full items-start gap-2 text-left text-sm hover:text-cyan-800"
                              onClick={() => {
                                setPriority("all");
                                setCommitment("all");
                                setExpanded(id);
                                document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
                              }}
                            >
                              <PriorityBadge priority={rec.priority} />
                              <span>
                                <span className="font-mono text-xs text-slate-500">{id}</span>{" "}
                                {rec.title}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <h3 className="font-semibold">
                Recommendations{" "}
                <span className="text-sm font-normal text-slate-500">
                  ({filtered.length} of {set.recommendations.length})
                </span>
              </h3>
              <div className="flex flex-wrap gap-2">
                <select
                  className="input max-w-[180px]"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as RecommendationPriority | "all")}
                  aria-label="Filter by priority"
                >
                  <option value="all">All priorities</option>
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  className="input max-w-[260px]"
                  value={commitment}
                  onChange={(e) => setCommitment(e.target.value)}
                  aria-label="Filter by commitment"
                >
                  <option value="all">All commitments</option>
                  {commitmentOptions.map((c) => (
                    <option key={c.commitmentId} value={c.commitmentId}>
                      {c.commitmentId} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {filtered.length === 0 ? (
              <p className="p-5 text-sm text-slate-600">No recommendations match these filters.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filtered.map((rec) => (
                  <RecommendationItem
                    key={rec.recommendationId}
                    rec={rec}
                    projectId={projectId}
                    documents={project?.documents ?? []}
                    issues={rec.issueIds.map((i) => issuesById.get(i)).filter(Boolean) as RemediationIssue[]}
                    titles={new Map(analysis.ledger.map((c) => [c.commitmentId, c.title]))}
                    open={expanded === rec.recommendationId}
                    onToggle={() =>
                      setExpanded(expanded === rec.recommendationId ? null : rec.recommendationId)
                    }
                  />
                ))}
              </ul>
            )}
          </section>
          <p className="text-xs text-slate-500">
            Generated {new Date(set.createdAt).toLocaleString()}
            {set.totalTokens != null && ` · ${set.totalTokens.toLocaleString()} tokens`}
          </p>
        </>
      )}
    </div>
  );
}

function ReadinessCard({ projectId, readiness: r }: { projectId: string; readiness: ReadinessSummary }) {
  const verdict = VERDICT[r.verdict];
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">Delivery readiness</h3>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${verdict.style}`}>
          {verdict.label}
        </span>
      </div>
      <p className="text-sm text-slate-800">{r.headline}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Commitments by status" values={r.statusCounts} />
        <Stat label="Recommendations by priority" values={r.priorityCounts} />
        <div className="rounded-xl bg-slate-50 p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Risks</p>
          <p className="mt-1">
            <strong>{r.openRisks}</strong> identified (open) · <strong>{r.resolvedRisks}</strong>{" "}
            resolved
          </p>
          <p className="mt-1 text-xs text-slate-500">{r.resolutionNote}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <ListBlock title="Resolve before proceeding" items={r.resolveBeforeProceeding} />
        <ListBlock title="Highest-priority actions" items={r.topActions} />
        <div>
          <h4 className="text-sm font-semibold">Critical unresolved commitments</h4>
          {r.criticalCommitments.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">None identified.</p>
          ) : (
            <ul className="mt-1 space-y-1 text-sm">
              {r.criticalCommitments.map((c) => (
                <li key={c.commitmentId} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/projects/${projectId}/commitments/${encodeURIComponent(c.commitmentId)}`}
                    className="text-cyan-800 hover:underline"
                  >
                    {c.commitmentId} · {c.title}
                  </Link>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4 className="text-sm font-semibold">Dependencies blocking delivery confidence</h4>
          {r.blockingDependencies.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">None identified.</p>
          ) : (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {r.blockingDependencies.map((d) => (
                <li key={`${d.name}-${d.commitmentId}`}>
                  {d.name} <span className="text-slate-500">({d.status}, {d.commitmentId})</span>
                  {d.missingInformation.length > 0 && (
                    <span className="text-slate-500"> — missing: {d.missingInformation.join("; ")}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {r.assumptionsToConfirm.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">
            Assumptions requiring confirmation ({r.assumptionsToConfirm.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
            {r.assumptionsToConfirm.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Stat({ label, values }: { label: string; values: Record<string, number> }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <ul className="mt-1 space-y-0.5">
        {Object.entries(values).map(([k, v]) => (
          <li key={k} className="flex justify-between">
            <span>{k}</span>
            <strong>{v}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ListBlock({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">None identified.</p>
      ) : (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EvidenceItem({
  e,
  projectId,
  documents,
}: {
  e: EvidenceLink;
  projectId: string;
  documents: ProjectDocument[];
}) {
  const doc = documents.find((d) => d.name === e.sourceDocument);
  const label = `${e.sourceDocument} · ${formatPages(e.sourcePages)}`;
  return (
    <li className="rounded-lg border border-slate-200 p-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {doc ? (
          <Link
            href={`/projects/${projectId}/documents/${doc.id}${e.sourcePages[0] ? `?page=${e.sourcePages[0]}` : ""}`}
            className="font-medium text-cyan-800 hover:underline"
          >
            {label}
          </Link>
        ) : (
          <span className="font-medium">{label}</span>
        )}
        <span
          className={`rounded-full px-2 py-0.5 text-xs ${
            e.verified ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}
        >
          {e.verified
            ? "quote verified in document"
            : e.citedBy === "audit"
              ? `quote ${e.grounding?.replace("_", " ") ?? "not checked"}`
              : `page cited by ${e.citedBy} agent (not verified)`}
        </span>
      </div>
      {e.evidenceSnippet && (
        <blockquote className="mt-1.5 border-l-4 border-cyan-500 pl-2 text-slate-700 italic">
          {e.evidenceSnippet}
        </blockquote>
      )}
    </li>
  );
}

function RecommendationItem({
  rec,
  projectId,
  documents,
  issues,
  titles,
  open,
  onToggle,
}: {
  rec: Recommendation;
  projectId: string;
  documents: ProjectDocument[];
  issues: RemediationIssue[];
  titles: Map<string, string>;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <li id={rec.recommendationId} className="scroll-mt-24">
      <button
        type="button"
        className="flex w-full flex-wrap items-start gap-3 px-5 py-4 text-left hover:bg-slate-50/80"
        onClick={onToggle}
        aria-expanded={open}
      >
        <PriorityBadge priority={rec.priority} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            <span className="font-mono text-xs text-slate-500">{rec.recommendationId}</span>{" "}
            {rec.title}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {rec.commitmentIds.join(", ")} · {PHASE_LABELS[rec.planPhase]}
            {rec.roles.length > 0 && ` · ${rec.roles.join(", ")}`}
          </p>
        </div>
        <span className="text-xs text-slate-400">{open ? "Hide" : "Details"}</span>
      </button>

      {open && (
        <div className="grid gap-5 border-t border-slate-100 bg-slate-50/50 px-5 py-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Affected commitments
              </h4>
              <ul className="mt-1 space-y-0.5 text-sm">
                {rec.commitmentIds.map((cid) => (
                  <li key={cid}>
                    <Link
                      href={`/projects/${projectId}/commitments/${encodeURIComponent(cid)}`}
                      className="text-cyan-800 hover:underline"
                    >
                      {cid} · {titles.get(cid) ?? "Unknown commitment"}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Source evidence (from the documents)
              </h4>
              <ul className="mt-1 space-y-2">
                {rec.evidence.map((e) => (
                  <EvidenceItem
                    key={`${e.citedBy}-${e.sourceDocument}-${e.sourcePages.join(",")}`}
                    e={e}
                    projectId={projectId}
                    documents={documents}
                  />
                ))}
              </ul>
            </div>
            {issues.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Findings from the analysis
                </h4>
                <ul className="mt-1 space-y-1.5 text-sm">
                  {issues.map((i) => (
                    <li key={i.issueId}>
                      <span className="font-mono text-xs text-slate-500">{i.issueId}</span>{" "}
                      <span className="text-xs text-slate-500">({i.source})</span> {i.summary}
                      {i.details.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-slate-600">
                          {i.details.map((d) => (
                            <li key={d}>{d}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Why {rec.priority} priority (rule-based)
              </h4>
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
                {rec.priorityReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-violet-200 bg-white p-4 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
              AI-generated recommendation — proposal, not a source fact
            </p>
            <Field label="Issue" value={rec.issue} />
            <Field label="Why it matters" value={rec.whyItMatters} />
            <Field label="Recommended action" value={rec.action} strong />
            <Field label="Why this addresses the issue" value={rec.rationale} />
            {rec.alternatives.length > 0 && (
              <div>
                <p className="font-semibold">Alternative options</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5">
                  {rec.alternatives.map((a) => (
                    <li key={a.option}>
                      {a.option}
                      {a.tradeoffs && <span className="text-slate-500"> — {a.tradeoffs}</span>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <ListField label="Open questions / decisions needed" items={rec.openQuestions} />
            <ListField label="Dependencies to resolve" items={rec.dependencies} />
            <Field label="If left unresolved" value={rec.consequenceIfUnresolved} />
            <ListField label="Assumptions made by the AI (confirm these)" items={rec.assumptions} />
          </div>
        </div>
      )}
    </li>
  );
}

function Field({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  if (!value) return null;
  return (
    <div>
      <p className="font-semibold">{label}</p>
      <p className={strong ? "text-slate-900" : "text-slate-700"}>{value}</p>
    </div>
  );
}

function ListField({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="font-semibold">{label}</p>
      <ul className="mt-1 list-disc pl-5 text-slate-700">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}
