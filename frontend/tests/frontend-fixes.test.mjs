import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareDocuments, ledgerToApi, PayloadTooLargeError } from "../lib/analysis-payload.ts";
import { describeHttpError, describeNetworkError } from "../lib/api-errors.ts";
import { addImpactEntry, mapImpactResponse, MAX_IMPACT_ANALYSES, MAX_IMPACT_ENTRIES } from "../lib/impact-map.ts";
import { mapAnalyzeResponse } from "../lib/map-fastapi-analysis.ts";

const doc = (name, pages) => ({
  id: name,
  name,
  uploadedAt: "2026-11-28T00:00:00Z",
  fileSizeBytes: 1,
  pageCount: pages.length,
  charCount: pages.reduce((n, p) => n + p.text.length, 0),
  pages,
  processingStatus: "ready",
});

// --- preflight / payload ---------------------------------------------------------------------

test("failed and empty pages are not sent; skipped pages are reported", () => {
  const r = prepareDocuments(
    [
      doc("a.pdf", [
        { page: 1, text: "Real text", method: "text" },
        { page: 2, text: "", method: "failed", error: "OCR found no readable text" },
        { page: 3, text: "   " },
      ]),
      doc("blank.pdf", [{ page: 1, text: "", method: "failed" }]),
    ],
    1000
  );
  assert.deepEqual(r.documents, [{ name: "a.pdf", pages: [{ page: 1, text: "Real text" }] }]);
  assert.deepEqual(r.skippedPages, [
    { document: "a.pdf", pages: [2, 3] },
    { document: "blank.pdf", pages: [1] },
  ]);
  assert.deepEqual(r.skippedDocuments, ["blank.pdf"]);
  assert.equal(r.totalChars, 9);
});

test("over the character limit is blocked before any request, naming the largest documents", () => {
  assert.throws(
    () => prepareDocuments([doc("big.pdf", [{ page: 1, text: "x".repeat(150) }]), doc("s.pdf", [{ page: 1, text: "y".repeat(60) }])], 200),
    (e) => e instanceof PayloadTooLargeError && /210 characters/.test(e.message) && /big\.pdf \(150\)/.test(e.message)
  );
});

test("no readable text anywhere is blocked", () => {
  assert.throws(() => prepareDocuments([doc("x.pdf", [{ page: 1, text: "", method: "failed" }])], 100), /None of the documents/);
});

test("ledger payload keeps grounding and stable keys for change matching", () => {
  const [row] = ledgerToApi([
    { commitmentId: "C1", title: "t", description: "d", sourceDocument: "a.pdf", sourcePages: [1], evidenceSnippet: "q", evidenceType: "fact", assumptions: [], status: "Supported", confidence: "high", risk: "", recommendation: "", agentSources: [], stableKey: "SK-1", grounding: "verified" },
  ]);
  assert.equal(row.stable_key, "SK-1");
  assert.equal(row.grounding, "verified");
  assert.equal(row.audit_notes, null);
});

// --- error messages --------------------------------------------------------------------------

test("HTTP errors become actionable messages", () => {
  assert.match(describeHttpError(429, { detail: "Too many analyses from this client." }, "120"), /Try again in about 2 minutes/);
  assert.match(describeHttpError(429, {}, "30"), /30 seconds/);
  assert.equal(describeHttpError(413, { detail: "Document text exceeds the limit" }), "Document text exceeds the limit");
  assert.match(describeHttpError(504, {}), /took too long/);
  assert.match(describeHttpError(422, { detail: [{ loc: ["body", "documents", 0, "pages"], msg: "List should have at least 1 item" }] }), /documents\.0\.pages: List should have at least 1 item/);
  assert.match(describeHttpError(502, { detail: "Agent extract returned invalid JSON" }), /AI service returned an error: Agent extract/);
  assert.match(describeNetworkError(new TypeError("Failed to fetch"), "http://localhost:8000"), /Cannot reach the ShipSure backend at http:\/\/localhost:8000/);
});

// --- analysis + impact mapping ---------------------------------------------------------------

const analyzeBody = {
  run_id: "run-1",
  partial: true,
  failed_agents: ["engineering"],
  warnings: ["audit: context limit reached"],
  quality_flags: [{ code: "evidence_not_found", message: "Quote not found", commitment_id: "C1", agent_id: null }],
  commitments: [{ commitment_id: "C1", title: "t", description: "d", category: "delivery", source_document: "a.pdf", source_pages: [1], evidence_snippet: "q", evidence_type: "fact" }],
  architecture: [{ commitment_id: "C1", supports_commitment: null, summary: "arch", gaps: ["g"], source_document: "arch.pdf", source_pages: [4] }],
  engineering: [],
  dependencies: [],
  ledger: [{ commitment_id: "C1", title: "t", description: "d", source_document: "a.pdf", source_pages: [1], evidence_snippet: "q", evidence_type: "fact", status: "Unverified", confidence: "low", risk: "r", recommendation: "x", grounding: "not_found", stable_key: "SK-1" }],
  agent_steps: [{ agent_id: "audit", label: "Audit", status: "completed", total_tokens: 100, llm_calls: 2, duration_ms: 1500 }],
};

test("analysis mapping keeps partial status, flags, step metrics and attaches findings", () => {
  const a = mapAnalyzeResponse("proj-1", ["a.pdf"], analyzeBody);
  assert.equal(a.partial, true);
  assert.deepEqual(a.failedAgents, ["engineering"]);
  assert.equal(a.qualityFlags[0].commitmentId, "C1");
  assert.equal(a.agentSteps[0].llmCalls, 2);
  assert.equal(a.agentSteps[0].durationMs, 1500);
  assert.equal(a.ledger[0].architectureFinding.summary, "arch");
  assert.equal(a.ledger[0].grounding, "not_found");
  assert.equal(a.commitments[0].category, "delivery");
});

const impactBody = {
  analysis: analyzeBody,
  status_changes: [
    {
      commitment_id: "C9",
      previous_commitment_id: "C1",
      match: "similar",
      title: "t",
      previous_status: "Supported",
      new_status: "Unsupported",
      reason: "Fifth integration not estimated",
      previous_evidence: { source_document: "a.pdf", source_pages: [1], evidence_snippet: "old" },
      new_evidence: { source_document: "a.pdf", source_pages: [2], evidence_snippet: "new", grounding: "verified" },
    },
  ],
  added: [{ commitment_id: "C10", title: "New", status: "Unverified", evidence: { source_document: "b.pdf", source_pages: [3], evidence_snippet: "n" } }],
  removed: [],
  unchanged_count: 4,
};

test("impact mapping keeps evidence, added/removed and the unadopted re-run analysis", () => {
  const e = mapImpactResponse({ projectId: "proj-1", changeDescription: "Add integration", documentNames: ["a.pdf"], previousAnalysisId: "base-1", body: impactBody });
  assert.equal(e.previousAnalysisId, "base-1");
  assert.equal(e.newAnalysisId, e.analysis.id);
  assert.deepEqual(e.affectedCommitmentIds, ["C9", "C10"]);
  assert.equal(e.statusChanges[0].match, "similar");
  assert.equal(e.statusChanges[0].previousEvidence.evidenceSnippet, "old");
  assert.equal(e.statusChanges[0].newEvidence.grounding, "verified");
  assert.equal(e.added[0].evidence.sourcePages[0], 3);
  assert.equal(e.unchangedCount, 4);
  assert.equal(e.adoptedAt, undefined);
  assert.throws(() => mapImpactResponse({ projectId: "p", changeDescription: "x", documentNames: [], previousAnalysisId: "b", body: {} }), /Invalid change impact response/);
});

test("impact storage keeps newest first and trims bulky analyses", () => {
  let entries = [];
  for (let i = 0; i < MAX_IMPACT_ENTRIES + 3; i++) {
    entries = addImpactEntry(entries, { id: `e${i}`, analysis: { id: `a${i}` } });
  }
  assert.equal(entries.length, MAX_IMPACT_ENTRIES);
  assert.equal(entries[0].id, `e${MAX_IMPACT_ENTRIES + 2}`);
  assert.equal(entries.filter((e) => e.analysis).length, MAX_IMPACT_ANALYSES);
  assert.ok(entries.slice(0, MAX_IMPACT_ANALYSES).every((e) => e.analysis));
});
