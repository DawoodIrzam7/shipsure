import pytest

from app.agents.architecture import ArchitectureReviewerAgent
from app.agents.auditor import AdversarialAuditorAgent, AuditInput
from app.agents.dependencies import DependencyInvestigatorAgent
from app.agents.engineering import EngineeringEstimatorAgent
from app.agents.extractor import CommitmentExtractorAgent
from app.config import settings
from app.orchestrator.bundle import AgentBundle
from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import (
    ArchitectureFinding,
    CommitmentStatus,
    DependencyFinding,
    EngineeringFinding,
    EvidenceType,
    ExtractedCommitment,
    LedgerCommitment,
)
from app.schemas.documents import DocumentInput, PageText


@pytest.fixture
def enable_ai(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "litellm_base_url", "https://mock.test/v1")
    monkeypatch.setattr(settings, "litellm_api_key", "test-key")


class MockExtractor(CommitmentExtractorAgent):
    async def run(self, documents, *, change_description=None):
        return [
            ExtractedCommitment(
                commitment_id="CMT-001",
                title="Test commitment",
                description="Demo",
                source_document=documents[0].name,
                source_pages=[1],
                evidence_snippet="We deliver in 12 weeks",
                evidence_type=EvidenceType.FACT,
            )
        ]


class MockArchitecture(ArchitectureReviewerAgent):
    async def run(self, payload):
        docs, commitments = payload
        return [
            ArchitectureFinding(
                commitment_id=commitments[0].commitment_id,
                supports_commitment=True,
                summary="Architecture OK",
                evidence_refs=[docs[0].name],
            )
        ]


class MockEngineering(EngineeringEstimatorAgent):
    async def run(self, payload):
        _, commitments = payload
        return [
            EngineeringFinding(
                commitment_id=commitments[0].commitment_id,
                timeline_risk="low",
                summary="Timeline OK",
                disclaimer="Review only",
            )
        ]


class MockDependencies(DependencyInvestigatorAgent):
    async def run(self, payload):
        _, commitments = payload
        return [
            DependencyFinding(
                commitment_id=commitments[0].commitment_id,
                summary="No blockers",
            )
        ]


class MockAuditor(AdversarialAuditorAgent):
    async def run(self, payload: AuditInput):
        c = payload.commitments[0]
        return [
            LedgerCommitment(
                commitment_id=c.commitment_id,
                title=c.title,
                description=c.description,
                source_document=c.source_document,
                source_pages=c.source_pages,
                evidence_snippet=c.evidence_snippet,
                evidence_type=c.evidence_type,
                status=CommitmentStatus.SUPPORTED,
                confidence="high",
                risk="Low",
                recommendation="Proceed",
                assumptions=c.assumptions,
                audit_notes="Mock audit",
                explanation="Mock",
            )
        ]


@pytest.fixture
def mock_orchestrator():
    bundle = AgentBundle(
        extract=MockExtractor(),
        architecture=MockArchitecture(),
        engineering=MockEngineering(),
        dependencies=MockDependencies(),
        audit=MockAuditor(),
    )
    return WorkflowOrchestrator(agents=bundle)


@pytest.fixture
def sample_documents():
    return [
        DocumentInput(
            name="proposal.pdf",
            pages=[PageText(page=1, text="We deliver in 12 weeks with four integrations.")],
        )
    ]