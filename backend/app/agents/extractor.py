from app.agents.base import AgentService
from app.agents.evidence import format_documents_block
from app.agents.llm_support import invoke_structured
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.llm.run_context import current_run
from app.prompts.system import EXTRACT_SYSTEM
from app.schemas.analysis import ExtractedCommitment
from app.schemas.documents import DocumentInput
from app.schemas.llm_outputs import ExtractOutput


class CommitmentExtractorAgent(
    AgentService[list[DocumentInput], list[ExtractedCommitment]]
):
    agent_id = "extract"
    label = "Commitment & Requirements Extractor"

    def __init__(self, llm: LLMClient | None = None) -> None:
        self._llm = llm or LLMClient()

    async def run(
        self,
        documents: list[DocumentInput],
        *,
        change_description: str | None = None,
    ) -> list[ExtractedCommitment]:
        ensure_litellm_ready()
        user = format_documents_block(
            documents, max_chars=settings.max_chars_total, agent_id=self.agent_id
        )
        if change_description:
            user = f"CHANGE CONTEXT:\n{change_description}\n\n{user}"
        output = await invoke_structured(
            self._llm,
            agent_id=self.agent_id,
            system=EXTRACT_SYSTEM,
            user=user,
            output_model=ExtractOutput,
            max_tokens=settings.max_output_tokens_extract,
        )
        commitments = ExtractOutput.model_validate(output).commitments
        limit = settings.max_commitments
        if len(commitments) > limit:
            ctx = current_run()
            if ctx is not None:
                ctx.warn(
                    f"extract: {len(commitments) - limit} commitment(s) beyond the "
                    f"{limit}-commitment limit were not analysed"
                )
            commitments = commitments[:limit]
        return commitments