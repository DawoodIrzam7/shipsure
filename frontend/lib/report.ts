"use client";

import type {
  AnalysisResult,
  ChangeImpactEntry,
  ProjectData,
} from "@/types";

export function buildMarkdownReport(options: {
  project: ProjectData;
  analysis: AnalysisResult;
  history: ChangeImpactEntry[];
}): string {
  const { project, analysis, history } = options;
  const lines: string[] = [
    `# ShipSure Assessment Report`,
    ``,
    `**Project:** ${project.meta.name}`,
    `**Generated:** ${new Date().toISOString()}`,
    `**Tagline:** Analyze. Validate. Ship Confidently.`,
    ``,
    `## Executive Summary`,
    ``,
    `Documents analyzed: ${analysis.documentNames.join(", ")}`,
    `Total commitments: ${analysis.ledger.length}`,
    ``,
    `| Status | Count |`,
    `|--------|-------|`,
  ];

  const counts = {
    Supported: 0,
    "Partially Supported": 0,
    Unsupported: 0,
    Unverified: 0,
  } as Record<string, number>;
  for (const c of analysis.ledger) counts[c.status]++;

  for (const [status, count] of Object.entries(counts)) {
    lines.push(`| ${status} | ${count} |`);
  }

  lines.push("", "## Commitment Ledger", "");

  for (const item of analysis.ledger) {
    lines.push(`### ${item.commitmentId}: ${item.title}`);
    lines.push(`- **Status:** ${item.status}`);
    lines.push(`- **Confidence:** ${item.confidence}`);
    lines.push(`- **Source:** ${item.sourceDocument} (pp. ${item.sourcePages.join(", ")})`);
    lines.push(`- **Evidence (${item.evidenceType}):** ${item.evidenceSnippet}`);
    lines.push(`- **Risk:** ${item.risk}`);
    lines.push(`- **Recommendation:** ${item.recommendation}`);
    if (item.auditNotes) lines.push(`- **Audit notes:** ${item.auditNotes}`);
    lines.push("");
  }

  if (history.length) {
    lines.push("## Change Impact History", "");
    for (const entry of history) {
      lines.push(`### ${entry.createdAt}`);
      lines.push(`Change: ${entry.changeDescription}`);
      for (const ch of entry.statusChanges) {
        lines.push(
          `- ${ch.commitmentId} ${ch.title}: ${ch.previousStatus} → ${ch.newStatus} (${ch.reason})`
        );
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}

export function buildProjectInventoryReport(project: ProjectData): string {
  const lines = [
    `# ShipSure Project Inventory`,
    ``,
    `**Project:** ${project.meta.name}`,
    `**Exported:** ${new Date().toISOString()}`,
    `**Phase:** UI / document validation (no AI analysis in export unless present in storage)`,
    ``,
    project.meta.description
      ? `**Description:** ${project.meta.description}`
      : "",
    ``,
    `## Documents`,
    ``,
  ].filter(Boolean);

  if (project.documents.length === 0) {
    lines.push("_No documents uploaded._");
  } else {
    for (const doc of project.documents) {
      lines.push(`### ${doc.name}`);
      lines.push(`- Pages: ${doc.pageCount}`);
      lines.push(`- Extracted characters: ${doc.charCount}`);
      lines.push(`- Status: ${doc.processingStatus}`);
      lines.push(``);
      lines.push(`#### Page text preview`);
      for (const page of doc.pages.slice(0, 3)) {
        lines.push(`**Page ${page.page}**`);
        lines.push(page.text.slice(0, 500) + (page.text.length > 500 ? "…" : ""));
        lines.push("");
      }
    }
  }

  return lines.join("\n");
}

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}