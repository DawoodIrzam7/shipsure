"use client";

import { useProject } from "@/components/projects/ProjectProvider";
import {
  buildMarkdownReport,
  buildProjectInventoryReport,
  downloadText,
} from "@/lib/report";

export default function ProjectReportsPage() {
  const { projectId, project, analysis, history } = useProject();

  if (!project) return null;

  function exportInventory() {
    if (!project) return;
    const md = buildProjectInventoryReport(project);
    downloadText(
      `${project.meta.name.replace(/\s+/g, "-")}-inventory.md`,
      md,
      "text/markdown"
    );
  }

  function exportFull() {
    if (!project || !analysis) return;
    const md = buildMarkdownReport({ project, analysis, history });
    downloadText(
      `${project.meta.name.replace(/\s+/g, "-")}-shipsure-report.md`,
      md,
      "text/markdown"
    );
  }

  return (
    <section className="card space-y-4 p-5">
      <h3 className="text-lg font-semibold">Reports</h3>
      <p className="text-sm text-slate-600">
        Export real project and document metadata. Full commitment reports
        require a completed AI analysis (later phase).
      </p>
      <button type="button" className="btn-primary" onClick={exportInventory}>
        Download project & document inventory
      </button>
      <button
        type="button"
        className="btn-secondary"
        disabled={!analysis?.ledger.length}
        onClick={exportFull}
      >
        Download assessment report (requires saved analysis)
      </button>
      <p className="text-xs text-slate-500">Project ID: {projectId}</p>
    </section>
  );
}
