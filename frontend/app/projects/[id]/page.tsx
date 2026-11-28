"use client";

import Link from "next/link";
import { useProject } from "@/components/projects/ProjectProvider";
import { isAiEnabledClient } from "@/lib/feature-flags";

export default function ProjectOverviewPage() {
  const { projectId, project, analysis } = useProject();
  if (!project) return null;

  const totalChars = project.documents.reduce((n, d) => n + d.charCount, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card flex flex-wrap items-center justify-between gap-4 border-cyan-100 bg-cyan-50/40 p-5 lg:col-span-2">
        <div>
          <h2 className="text-lg font-semibold">
            {analysis?.ledger.length ? "Analysis results ready" : "Ready to analyse"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {project.documents.length === 0
              ? "Upload PDFs first, then run the five-agent analysis."
              : analysis?.ledger.length
                ? `${analysis.ledger.length} commitments assessed. Review them or re-run the analysis.`
                : `${project.documents.length} documents uploaded. Run the five agents to build your commitment ledger.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {analysis?.ledger.length ? (
            <Link href={`/projects/${projectId}/ledger`} className="btn-secondary">
              View commitments
            </Link>
          ) : null}
          <Link
            href={
              project.documents.length === 0
                ? `/projects/${projectId}/upload`
                : `/projects/${projectId}/agents`
            }
            className="btn-primary"
          >
            {project.documents.length === 0
              ? "Upload PDFs"
              : analysis?.ledger.length
                ? "Re-run analysis"
                : "Run analysis"}
          </Link>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-semibold">Project summary</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Documents</dt>
            <dd>{project.documents.length}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Total extracted characters</dt>
            <dd>{totalChars.toLocaleString()}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">Commitments (from analysis)</dt>
            <dd>{analysis?.ledger.length ?? 0}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">AI analysis</dt>
            <dd>{isAiEnabledClient() ? "Enabled" : "Not configured"}</dd>
          </div>
        </dl>
      </section>

      <section className="card p-5">
        <h2 className="text-lg font-semibold">Quick links</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li>
            <Link
              href={`/projects/${projectId}/upload`}
              className="text-cyan-800 hover:underline"
            >
              Upload PDFs
            </Link>
          </li>
          <li>
            <Link
              href={`/projects/${projectId}/documents`}
              className="text-cyan-800 hover:underline"
            >
              Document library
            </Link>
          </li>
          <li>
            <Link
              href={`/projects/${projectId}/agents`}
              className="text-cyan-800 hover:underline"
            >
              Run analysis &amp; agent activity
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}