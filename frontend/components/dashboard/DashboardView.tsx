"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadAnalysis, listProjects } from "@/lib/local-storage";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDateTime } from "@/lib/format-date";
import type { CommitmentStatus } from "@/types";

export function DashboardView() {
  const [stats, setStats] = useState({
    projects: 0,
    commitments: 0,
    Supported: 0,
    "Partially Supported": 0,
    Unsupported: 0,
    Unverified: 0,
    recent: [] as { projectId: string; name: string; at?: string }[],
  });

  useEffect(() => {
    const projects = listProjects();
    const tally = {
      Supported: 0,
      "Partially Supported": 0,
      Unsupported: 0,
      Unverified: 0,
    } as Record<CommitmentStatus, number>;
    let commitments = 0;

    for (const p of projects) {
      const analysis = loadAnalysis(p.id);
      if (analysis?.ledger) {
        commitments += analysis.ledger.length;
        for (const c of analysis.ledger) tally[c.status]++;
      }
    }

    setStats({
      projects: projects.length,
      commitments,
      ...tally,
      recent: projects.slice(0, 5).map((p) => ({
        projectId: p.id,
        name: p.name,
        at: p.lastAnalysisAt,
      })),
    });
  }, []);

  const highRisk = stats.Unsupported + stats["Partially Supported"];

  const metrics = [
    { label: "Projects", value: stats.projects, tone: "from-cyan-400 to-cyan-600" },
    { label: "Commitments", value: stats.commitments, tone: "from-indigo-400 to-indigo-600" },
    { label: "Supported", value: stats.Supported, tone: "from-emerald-400 to-emerald-600" },
    {
      label: "Partially supported",
      value: stats["Partially Supported"],
      tone: "from-amber-400 to-amber-600",
    },
    { label: "Unsupported", value: stats.Unsupported, tone: "from-rose-400 to-rose-600" },
    { label: "Unverified", value: stats.Unverified, tone: "from-slate-400 to-slate-500" },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Command center"
        subtitle="Evidence-backed delivery assurance across your software commitments."
        actions={
          <Link href="/projects/new" className="btn-primary">
            New project
          </Link>
        }
      />

      <div className="card-elevated relative overflow-hidden p-6 sm:p-8">
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-cyan-500/20 blur-3xl"
          aria-hidden
        />
        <p className="relative text-sm font-medium text-cyan-300">ShipSure</p>
        <h2 className="relative mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          Validate promises before you ship
        </h2>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="stat-card pl-6">
            <div
              className={`mb-3 h-1 w-12 rounded-full bg-gradient-to-r ${m.tone}`}
            />
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {m.label}
            </p>
            <p className="mt-2 text-4xl font-bold tabular-nums text-slate-900">
              {m.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="text-lg font-semibold text-slate-900">Risk overview</h2>
          {stats.commitments === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Risk counts appear after a completed analysis. Phase 1 tracks
              projects and documents only.
            </p>
          ) : (
            <p className="mt-3 text-sm text-slate-700">
              <span className="text-2xl font-bold text-rose-600">{highRisk}</span>
              <span className="ml-2">
                commitment(s) need attention (Unsupported or Partially Supported).
              </span>
            </p>
          )}
        </section>

        <section className="card p-6">
          <h2 className="text-lg font-semibold text-slate-900">Recent activity</h2>
          {stats.recent.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No projects yet.{" "}
              <Link
                href="/projects/new"
                className="font-semibold text-cyan-700 hover:underline"
              >
                Create your first project
              </Link>
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {stats.recent.map((p) => (
                <li
                  key={p.projectId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-4 py-3 text-sm"
                >
                  <Link
                    href={`/projects/${p.projectId}`}
                    className="font-semibold text-cyan-800 hover:underline"
                  >
                    {p.name}
                  </Link>
                  <span className="shrink-0 text-xs text-slate-500">
                    {p.at ? formatDateTime(p.at) : "No analysis yet"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}