import pytest

from app.orchestrator.workflow import WorkflowOrchestrator
from app.schemas.analysis import AnalyzeRequest, CommitmentStatus


@pytest.mark.asyncio
async def test_workflow_sequence_with_mocks(
    enable_ai, mock_orchestrator, sample_documents
):
    result = await mock_orchestrator.run_analysis(
        AnalyzeRequest(project_id="proj-1", documents=sample_documents)
    )
    assert result.project_id == "proj-1"
    assert len(result.commitments) == 1
    assert len(result.ledger) == 1
    assert result.ledger[0].status == CommitmentStatus.SUPPORTED
    ids = [s.agent_id for s in result.agent_steps]
    assert ids == ["extract", "architecture", "engineering", "dependencies", "audit"]
    assert all(s.status.value == "completed" for s in result.agent_steps)


@pytest.mark.asyncio
async def test_workflow_rejects_when_ai_disabled(monkeypatch, sample_documents):
    from app.config import settings

    monkeypatch.setattr(settings, "ai_enabled", False)
    orch = WorkflowOrchestrator()
    with pytest.raises(RuntimeError, match="disabled"):
        await orch.run_analysis(
            AnalyzeRequest(project_id="p", documents=sample_documents)
        )