import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRecommendationsRequest,
  filterRecommendations,
  formatPages,
  isStale,
  mapRecommendationsResponse,
  recommendationsForCommitment,
} from "../lib/recommendations.ts";

const ledgerItem = (id, status, extra = {}) => ({
  commitmentId: id,
  title: `Title ${id}`,
  description: "d",
  sourceDocument: "proposal.pdf",
  sourcePages: [2],
  evidenceSnippet: "We deliver in 12 weeks",
  evidenceType: "fact",
  assumptions: [],
  status,
  confidence: "medium",
  risk: "r",
  recommendation: "x",
  agentSources: [],
  ...extra,
});

/** Shape saved by older builds: no category, grounding, run id or finding sources. */
export const legacyAnalysis = {
  id: "analysis-1",
  projectId: "proj-1",
  createdAt: "2026-11-28T00:00:00Z",
  commitments: [{ commitmentId: "CMT-001", title: "t", description: "d", sourceDocument: "proposal.pdf", sourcePages: [2], evidenceSnippet: "q", evidenceType: "fact" }],
  architecture: [{ commitmentId: "CMT-001", supportsCommitment: null, summary: "s", gaps: ["g"], contradictions: [], evidenceRefs: [] }],
  engineering: [{ commitmentId: "CMT-001", timelineRisk: "high", summary: "s", estimateConflicts: [], scopeGaps: [], evidenceRefs: [], disclaimer: "" }],
  dependencies: [{ commitmentId: "CMT-001", dependencies: [{ name: "SAP", status: "unconfirmed", blockerRisk: "high", notes: "" }], summary: "s", openQuestions: [] }],
  ledger: [ledgerItem("CMT-001", "Unsupported")],
  agentSteps: [],
  documentNames: ["proposal.pdf"],
};

test("request from a legacy analysis fills safe defaults and sends no document text", () => {
  const body = buildRecommendationsRequest(legacyAnalysis);
  assert.equal(body.project_id, "proj-1");
  assert.equal(body.analysis_run_id, null);
  assert.deepEqual(body.commitments, []); // no category stored -> omitted, not invented
  assert.equal(body.ledger[0].grounding, null);
  assert.deepEqual(body.architecture[0].source_pages, []);
  assert.equal(body.dependencies[0].dependencies[0].blocker_risk, "high");
  assert.ok(!JSON.stringify(body).includes('"pages":[{'), "no document pages are sent");
  assert.ok(!("documents" in body));
});

test("request from a new analysis carries category, grounding and stable keys", () => {
  const analysis = {
    ...legacyAnalysis,
    runId: "run-9",
    commitments: [{ ...legacyAnalysis.commitments[0], category: "delivery" }],
    ledger: [ledgerItem("CMT-001", "Unsupported", { grounding: "verified", stableKey: "SK-abc", contradictoryEvidence: ["c"] })],
  };
  const body = buildRecommendationsRequest(analysis);
  assert.equal(body.analysis_run_id, "run-9");
  assert.deepEqual(body.commitments, [{ commitment_id: "CMT-001", category: "delivery" }]);
  assert.equal(body.ledger[0].grounding, "verified");
  assert.equal(body.ledger[0].stable_key, "SK-abc");
  assert.deepEqual(body.ledger[0].contradictory_evidence, ["c"]);
});

const response = {
  run_id: "r1",
  recommendations: [
    {
      recommendation_id: "REC-001",
      priority: "Critical",
      priority_reasons: ["Commitment status is Unsupported"],
      plan_phase: "before_commitment",
      commitment_ids: ["CMT-001"],
      issue_ids: ["ISS-CMT-001-AUD"],
      source_documents: ["proposal.pdf"],
      evidence: [{ source_document: "proposal.pdf", source_pages: [2], evidence_snippet: "q", cited_by: "audit", verified: true, grounding: "verified" }],
      title: "Revise timeline",
      issue: "i",
      action: "a",
      alternatives: [{ option: "Phase scope", tradeoffs: "Later value" }],
      roles: ["Project Manager"],
    },
    { recommendation_id: "REC-002", priority: "Medium", plan_phase: "implementation", commitment_ids: ["CMT-002", "CMT-003"], title: "t", issue: "i", action: "a" },
  ],
  issues: [{ issue_id: "ISS-CMT-001-AUD", commitment_id: "CMT-001", source: "audit", summary: "s", evidence: [] }],
  plan: [{ phase: "before_commitment", label: "Resolve before project commitment", recommendation_ids: ["REC-001"] }],
  readiness: {
    verdict: "not_ready",
    headline: "Not ready to commit",
    status_counts: { Unsupported: 1 },
    priority_counts: { Critical: 1, Medium: 1 },
    open_risks: 3,
    resolved_risks: 0,
    resolution_note: "No risk is treated as resolved",
    critical_commitments: [{ commitment_id: "CMT-001", title: "t", status: "Unsupported", priority: "Critical" }],
    blocking_dependencies: [{ name: "SAP", commitment_id: "CMT-001", status: "unconfirmed", blocker_risk: "high", missing_information: [] }],
  },
  uncovered_commitment_ids: [],
  partial: false,
  warnings: [],
  token_usage: { total_tokens: 1234 },
};

test("response mapping keeps traceability and readiness", () => {
  const set = mapRecommendationsResponse(response, legacyAnalysis, new Date("2026-11-28T10:00:00Z"));
  assert.equal(set.analysisId, "analysis-1");
  assert.equal(set.createdAt, "2026-11-28T10:00:00.000Z");
  const rec = set.recommendations[0];
  assert.equal(rec.priority, "Critical");
  assert.equal(rec.evidence[0].verified, true);
  assert.deepEqual(rec.alternatives, [{ option: "Phase scope", tradeoffs: "Later value" }]);
  assert.deepEqual(set.recommendations[1].openQuestions, []); // missing lists become []
  assert.equal(set.readiness.verdict, "not_ready");
  assert.equal(set.readiness.resolvedRisks, 0);
  assert.equal(set.readiness.blockingDependencies[0].blockerRisk, "high");
  assert.equal(set.totalTokens, 1234);
});

test("filters by priority and commitment", () => {
  const set = mapRecommendationsResponse(response, legacyAnalysis);
  assert.equal(filterRecommendations(set.recommendations, { priority: "Critical" }).length, 1);
  assert.equal(filterRecommendations(set.recommendations, { commitmentId: "CMT-003" })[0].recommendationId, "REC-002");
  assert.equal(filterRecommendations(set.recommendations, { priority: "Low", commitmentId: "all" }).length, 0);
  assert.equal(filterRecommendations(set.recommendations, { priority: "all", commitmentId: "all" }).length, 2);
  assert.equal(recommendationsForCommitment(set, "CMT-002").length, 1);
  assert.deepEqual(recommendationsForCommitment(null, "CMT-002"), []);
});

test("stale detection and page formatting", () => {
  const set = mapRecommendationsResponse(response, legacyAnalysis);
  assert.equal(isStale(set, legacyAnalysis), false);
  assert.equal(isStale(set, { ...legacyAnalysis, id: "analysis-2" }), true);
  assert.equal(isStale(null, legacyAnalysis), false);
  assert.equal(formatPages([4]), "p. 4");
  assert.equal(formatPages([1, 3]), "pp. 1, 3");
});
