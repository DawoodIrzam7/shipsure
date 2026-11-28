"""Recommendations & remediation planning (scripted LLM only — no network, no credits)."""

import json

import pytest
from fastapi.testclient import TestClient

import app.routers.projects as projects_router
from app.agents.remediation import RemediationPlannerAgent
from app.config import settings
from app.llm.run_context import run_scope
from app.main import app
from app.orchestrator.workflow import WorkflowOrchestrator
from app.quality.remediation import build_contexts, select_for_recommendation
from app.schemas.analysis import (
    ArchitectureFinding,
    CommitmentStatus,
    DependencyFinding,
    DependencyItem,
    EngineeringFinding,
    Grounding,
    LedgerCommitment,
)
from app.schemas.recommendations import Priority, RecommendationsRequest
from tests.support.scripted_llm import ScriptedLLMClient

S = CommitmentStatus


def row(cid, title, status, *, risk="", page=1, snippet=None, grounding=Grounding.VERIFIED, evidence_type="fact"):
    return LedgerCommitment(
        commitment_id=cid,
        title=title,
        description=title,
        source_document="proposal.pdf",
        source_pages=[page],
        evidence_snippet=snippet or f"quote for {cid}",
        evidence_type=evidence_type,
        status=status,
        confidence="medium",
        risk=risk,
        recommendation="",
        assumptions=["Client provides test data"] if status != S.SUPPORTED else [],
        grounding=grounding,
    )


def request(**overrides) -> RecommendationsRequest:
    data = dict(
        project_id="p1",
        analysis_run_id="run-abc",
        ledger=[
            row("CMT-001", "Go-live within 12 weeks", S.UNSUPPORTED, risk="Estimate is 18 weeks", page=2),
            row("CMT-002", "99.9% availability", S.PARTIALLY_SUPPORTED, risk="Single region", page=3),
            row("CMT-003", "Weekly status reports", S.SUPPORTED, page=4),
            row("CMT-004", "SSO with MFA", S.SUPPORTED, page=5),
            row("CMT-005", "30-day hypercare", S.UNVERIFIED, page=6, evidence_type="inference"),
        ],
        commitments=[
            {"commitment_id": "CMT-001", "category": "delivery"},
            {"commitment_id": "CMT-002", "category": "availability"},
            {"commitment_id": "CMT-003", "category": "functional"},
            {"commitment_id": "CMT-004", "category": "security"},
            {"commitment_id": "CMT-005", "category": "other"},
        ],
        architecture=[
            ArchitectureFinding(
                commitment_id="CMT-002",
                supports_commitment=None,
                summary="Only one region is described",
                gaps=["No failover design"],
                source_document="architecture.pdf",
                source_pages=[7],
            ),
            ArchitectureFinding(commitment_id="CMT-003", supports_commitment=True, summary="OK"),
        ],
        engineering=[
            EngineeringFinding(
                commitment_id="CMT-001",
                timeline_risk="high",
                summary="Estimate totals 18 weeks",
                estimate_conflicts=["Proposal 12 weeks vs estimate 18 weeks"],
                source_document="estimate.pdf",
                source_pages=[2],
            )
        ],
        dependencies=[
            DependencyFinding(
                commitment_id="CMT-001",
                summary="SAP sandbox needed",
                dependencies=[
                    DependencyItem(
                        name="Client SAP sandbox",
                        status="unconfirmed",
                        blocker_risk="high",
                        notes="Not confirmed",
                        missing_information=["Availability date"],
                    )
                ],
            ),
            DependencyFinding(
                commitment_id="CMT-004",
                summary="IdP",
                dependencies=[
                    DependencyItem(name="Client IdP", status="assumed", blocker_risk="high", notes="")
                ],
            ),
        ],
    )
    data.update(overrides)
    return RecommendationsRequest.model_validate(data)


def _ids_in(user: str) -> list[dict]:
    return json.loads(user.split("\n", 1)[1])


def default_draft(c: dict) -> dict:
    return {
        "commitment_ids": [c["commitment_id"]],
        "issue_ids": [i["issue_id"] for i in c["issues"]],
        "title": f"Fix {c['commitment_id']}",
        "issue": "issue",
        "action": "action",
        "plan_phase": "planning",
        "roles": ["Project Manager"],
    }


def handler_factory(calls: list[list[str]], customize=None, fail_on: set[str] | None = None):
    def handler(user: str) -> dict:
        batch = _ids_in(user)
        ids = [c["commitment_id"] for c in batch]
        calls.append(ids)
        if fail_on and fail_on & set(ids):
            raise RuntimeError("scripted batch failure")
        drafts = [default_draft(c) for c in batch]
        if customize:
            drafts = customize(batch, drafts)
        return {"recommendations": drafts}

    return handler


async def run_planner(req, handler, *, budget=100_000):
    planner = RemediationPlannerAgent(ScriptedLLMClient({"recommend": handler}))
    with run_scope(token_budget=budget, timeout_seconds=60) as ctx:
        resp = await planner.run(req)
    return resp, ctx


# --- deterministic rules ---------------------------------------------------------------------


def test_priorities_follow_explicit_rules():
    ctxs = {c.cid: c for c in build_contexts(request())}
    assert ctxs["CMT-001"].priority == Priority.CRITICAL
    assert any("Client SAP sandbox" in r for r in ctxs["CMT-001"].priority_reasons)
    assert any("timeline risk as high" in r for r in ctxs["CMT-001"].priority_reasons)
    assert ctxs["CMT-002"].priority == Priority.HIGH  # partial + client-facing availability
    assert ctxs["CMT-003"].priority == Priority.LOW
    assert ctxs["CMT-004"].priority == Priority.MEDIUM  # supported, but high-risk assumed dependency
    assert ctxs["CMT-005"].priority == Priority.MEDIUM  # unverified, no factors


def test_unsupported_without_factors_is_high_not_critical():
    req = request(commitments=[], architecture=[], engineering=[], dependencies=[])
    ctxs = {c.cid: c for c in build_contexts(req)}
    assert ctxs["CMT-001"].priority == Priority.HIGH


def test_issue_ids_are_stable_and_only_for_real_problems():
    ctxs = {c.cid: c for c in build_contexts(request())}
    assert [i.issue_id for i in ctxs["CMT-001"].issues] == [
        "ISS-CMT-001-AUD",
        "ISS-CMT-001-ENG",
        "ISS-CMT-001-DEP-1",
    ]
    assert ctxs["CMT-003"].issues == []  # supported, architecture OK
    aud = ctxs["CMT-001"].issues[0]
    assert aud.evidence[0].source_pages == [2] and aud.evidence[0].verified is True
    eng = ctxs["CMT-001"].issues[1]
    assert eng.evidence[0].cited_by == "engineering" and eng.evidence[0].verified is False


def test_selection_skips_clean_supported_and_orders_by_priority():
    selected, skipped = select_for_recommendation(build_contexts(request()), limit=40)
    assert [c.cid for c in selected] == ["CMT-001", "CMT-002", "CMT-004", "CMT-005"]
    assert skipped == []
    selected, skipped = select_for_recommendation(build_contexts(request()), limit=2)
    assert [c.cid for c in skipped] == ["CMT-004", "CMT-005"]


# --- planner with scripted LLM ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_traceability_and_guardrails(enable_ai):
    def customize(batch, drafts):
        for d in drafts:
            if d["commitment_ids"] == ["CMT-001"]:
                d.update(
                    plan_phase="monitor",  # too late for a Critical item
                    priority="Low",  # model may not override priority
                    source_pages=[99],  # model-supplied pages are ignored
                    issue_ids=["ISS-CMT-001-ENG", "ISS-FAKE-1"],
                    roles=["Engineering Lead", "John Smith", "project manager"],
                    alternatives=[
                        {"option": "Revise timeline to the estimate", "tradeoffs": "Client may object"},
                        {"option": "Phase the scope"},
                    ],
                )
        drafts.append({"commitment_ids": ["CMT-999"], "title": "x", "issue": "x", "action": "x"})
        return drafts

    calls: list[list[str]] = []
    resp, ctx = await run_planner(request(), handler_factory(calls, customize))

    assert len(calls) == 1  # 4 commitments fit one batch
    assert [r.recommendation_id for r in resp.recommendations] == ["REC-001", "REC-002", "REC-003", "REC-004"]
    first = resp.recommendations[0]
    assert first.commitment_ids == ["CMT-001"]
    assert first.priority == Priority.CRITICAL
    assert first.plan_phase == "before_commitment"
    assert first.issue_ids == ["ISS-CMT-001-ENG"]
    assert first.roles == ["Engineering Lead", "Project Manager"]
    assert len(first.alternatives) == 2
    pages = {(e.source_document, tuple(e.source_pages)) for e in first.evidence}
    assert ("proposal.pdf", (2,)) in pages and ("estimate.pdf", (2,)) in pages
    assert all(99 not in e.source_pages for e in first.evidence)
    assert first.source_documents == ["estimate.pdf", "proposal.pdf"]
    assert first.related_dependencies == ["Client SAP sandbox"]

    codes = {f["code"] for f in ctx.quality_flags}
    assert {"recommendation_unknown_commitment", "recommendation_unknown_issue", "recommendation_phase_adjusted"} <= codes
    assert not resp.partial and resp.uncovered_commitment_ids == []
    assert [g.phase for g in resp.plan] == ["before_commitment", "planning"]


@pytest.mark.asyncio
async def test_readiness_is_deterministic_and_never_claims_resolved(enable_ai):
    resp, _ = await run_planner(request(), handler_factory([]))
    r = resp.readiness
    assert r.verdict == "not_ready"
    assert "1 unsupported commitment" in r.headline and "blocking dependenc" in r.headline
    assert [c.commitment_id for c in r.critical_commitments] == ["CMT-001"]
    assert {d.name for d in r.blocking_dependencies} == {"Client SAP sandbox", "Client IdP"}
    assert r.resolved_risks == 0 and r.open_risks == len(resp.issues)
    assert "No risk is treated as resolved" in r.resolution_note
    assert any("CMT-005: relies on inferred" in a for a in r.assumptions_to_confirm)
    assert r.status_counts["Unsupported"] == 1 and r.priority_counts["Critical"] == 1


@pytest.mark.asyncio
async def test_all_supported_makes_no_llm_call_and_no_safe_claim(enable_ai):
    req = request(
        ledger=[row("CMT-003", "Weekly status reports", S.SUPPORTED)],
        commitments=[],
        architecture=[],
        engineering=[],
        dependencies=[],
    )
    calls: list[list[str]] = []
    resp, ctx = await run_planner(req, handler_factory(calls))
    assert calls == [] and resp.recommendations == []
    assert resp.readiness.verdict == "no_blocking_issues_identified"
    assert "not a delivery guarantee" in resp.readiness.headline
    assert ctx.ledger.calls == []


@pytest.mark.asyncio
async def test_batches_and_partial_failure(enable_ai, monkeypatch):
    monkeypatch.setattr(settings, "recommend_batch_size", 2)
    calls: list[list[str]] = []
    resp, ctx = await run_planner(request(), handler_factory(calls, fail_on={"CMT-004"}))
    assert sorted(map(tuple, calls)) == [("CMT-001", "CMT-002"), ("CMT-004", "CMT-005")]
    assert resp.partial is True
    assert resp.uncovered_commitment_ids == ["CMT-004", "CMT-005"]
    assert {cid for r in resp.recommendations for cid in r.commitment_ids} == {"CMT-001", "CMT-002"}
    assert any("could not be generated for CMT-004, CMT-005" in w for w in ctx.warnings)


@pytest.mark.asyncio
async def test_missing_commitment_in_output_is_reported(enable_ai):
    drop_005 = lambda batch, drafts: [d for d in drafts if d["commitment_ids"] != ["CMT-005"]]  # noqa: E731
    resp, ctx = await run_planner(request(), handler_factory([], drop_005))
    assert resp.uncovered_commitment_ids == ["CMT-005"] and resp.partial
    assert any(f["code"] == "recommendation_missing" for f in ctx.quality_flags)


@pytest.mark.asyncio
async def test_all_batches_failing_raises(enable_ai):
    with pytest.raises(RuntimeError, match="Recommendation generation failed"):
        await run_planner(request(), handler_factory([], fail_on={"CMT-001", "CMT-004"}))


@pytest.mark.asyncio
async def test_recommendation_limit_warns(enable_ai, monkeypatch):
    monkeypatch.setattr(settings, "recommend_max_commitments", 2)
    resp, ctx = await run_planner(request(), handler_factory([]))
    assert len(resp.recommendations) == 2
    assert any("2 lower-priority commitment(s)" in w for w in ctx.warnings)


def test_phase_and_role_coercion():
    from app.schemas.recommendations import RecommendationDraft

    d = RecommendationDraft.model_validate(
        {
            "commitment_ids": "CMT-1",
            "title": "t",
            "issue": "i",
            "action": "a",
            "plan_phase": "During implementation",
            "roles": "Solution Architect",
        }
    )
    assert d.plan_phase == "implementation" and d.roles == ["Solution Architect"]
    assert RecommendationDraft.model_validate(
        {"commitment_ids": ["x"], "title": "t", "issue": "i", "action": "a", "plan_phase": "someday"}
    ).plan_phase is None


# --- HTTP ------------------------------------------------------------------------------------


def _payload():
    return request().model_dump(mode="json")


@pytest.fixture
def api(enable_ai, monkeypatch):
    llm = ScriptedLLMClient({"recommend": handler_factory([])})
    monkeypatch.setattr(projects_router, "orchestrator", WorkflowOrchestrator(llm=llm))
    return TestClient(app, raise_server_exceptions=False)


def test_endpoint_returns_traceable_plan(api):
    r = api.post("/api/projects/p1/recommendations", json=_payload())
    assert r.status_code == 200
    data = r.json()
    assert data["run_id"] and data["analysis_run_id"] == "run-abc"
    assert data["recommendations"][0]["priority"] == "Critical"
    assert data["readiness"]["verdict"] == "not_ready"
    assert data["token_usage"]["total_tokens"] == 10


def test_endpoint_rejects_mismatch_and_empty_ledger(api):
    assert api.post("/api/projects/other/recommendations", json=_payload()).status_code == 400
    body = _payload() | {"ledger": []}
    assert api.post("/api/projects/p1/recommendations", json=body).status_code == 422


def test_endpoint_disabled_without_ai(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)
    r = TestClient(app).post("/api/projects/p1/recommendations", json=_payload())
    assert r.status_code == 503


def test_endpoint_all_failed_maps_to_502(api, monkeypatch):
    llm = ScriptedLLMClient({"recommend": handler_factory([], fail_on={"CMT-001", "CMT-004"})})
    monkeypatch.setattr(projects_router, "orchestrator", WorkflowOrchestrator(llm=llm))
    r = api.post("/api/projects/p1/recommendations", json=_payload())
    assert r.status_code == 502
