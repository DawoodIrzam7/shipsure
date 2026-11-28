/**
 * Builds backend request bodies from stored project data. No runtime imports from "@/"
 * so Node tests can import this file directly.
 */
import type { LedgerCommitment, ProjectDocument } from "@/types";

export type ApiDocument = { name: string; pages: { page: number; text: string }[] };

export type PreparedDocuments = {
  documents: ApiDocument[];
  totalChars: number;
  /** Pages left out because extraction failed or produced no text. */
  skippedPages: { document: string; pages: number[] }[];
  /** Documents left out entirely (no readable page). */
  skippedDocuments: string[];
};

export class PayloadTooLargeError extends Error {}

/** Only readable pages are sent; failed/empty pages would just waste tokens. */
export function prepareDocuments(
  documents: ProjectDocument[],
  maxTotalChars: number
): PreparedDocuments {
  const out: PreparedDocuments = { documents: [], totalChars: 0, skippedPages: [], skippedDocuments: [] };
  const perDoc: { name: string; chars: number }[] = [];
  for (const d of documents) {
    const pages = d.pages.filter((p) => p.method !== "failed" && p.text.trim().length > 0);
    const skipped = d.pages.filter((p) => !pages.includes(p)).map((p) => p.page);
    if (skipped.length) out.skippedPages.push({ document: d.name, pages: skipped });
    if (pages.length === 0) {
      out.skippedDocuments.push(d.name);
      continue;
    }
    const chars = pages.reduce((n, p) => n + p.text.length, 0);
    perDoc.push({ name: d.name, chars });
    out.totalChars += chars;
    out.documents.push({ name: d.name, pages: pages.map((p) => ({ page: p.page, text: p.text })) });
  }
  if (out.documents.length === 0) {
    throw new PayloadTooLargeError(
      "None of the documents has readable text. Re-upload clearer PDFs before running the analysis."
    );
  }
  if (out.totalChars > maxTotalChars) {
    const largest = [...perDoc]
      .sort((a, b) => b.chars - a.chars)
      .slice(0, 3)
      .map((d) => `${d.name} (${d.chars.toLocaleString("en-US")})`)
      .join(", ");
    throw new PayloadTooLargeError(
      `The documents contain ${out.totalChars.toLocaleString("en-US")} characters; one analysis accepts at most ` +
        `${maxTotalChars.toLocaleString("en-US")}. Remove or split a document. Largest: ${largest}.`
    );
  }
  return out;
}

export function ledgerToApi(ledger: LedgerCommitment[]) {
  return ledger.map((c) => ({
    commitment_id: c.commitmentId,
    title: c.title,
    description: c.description,
    source_document: c.sourceDocument,
    source_pages: c.sourcePages,
    evidence_snippet: c.evidenceSnippet,
    evidence_type: c.evidenceType,
    status: c.status,
    confidence: c.confidence,
    risk: c.risk,
    recommendation: c.recommendation,
    assumptions: c.assumptions ?? [],
    audit_notes: c.auditNotes ?? null,
    explanation: c.explanation ?? "",
    contradictory_evidence: c.contradictoryEvidence ?? [],
    grounding: c.grounding ?? null,
    stable_key: c.stableKey ?? null,
  }));
}
