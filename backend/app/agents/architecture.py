from app.agents.base import AgentService
from app.agents.evidence import specialist_prompt
from app.agents.llm_support import invoke_structured
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.prompts.system import ARCHITECTURE_SYSTEM
from app.schemas.analysis import ArchitectureFinding, ExtractedCommitment
from app.schemas.documents import DocumentInput
from app.schemas.llm_outputs import ArchitectureOutput

SpecialistInput = tuple[list[DocumentInput], list[ExtractedCommitment]]


class ArchitectureReviewerAgent(AgentService[SpecialistInput, list[ArchitectureFinding]]):
    agent_id = "architecture"
    label = "Architecture Reviewer"

    def __init__(self, llm: LLMClient | None = None) -> None:
        self._llm = llm or LLMClient()

    async def run(self, payload: SpecialistInput) -> list[ArchitectureFinding]:
        documents, commitments = payload
        ensure_litellm_ready()
        user = specialist_prompt(documents, commitments, agent_id=self.agent_id)
        output = await invoke_structured(
            self._llm,
            agent_id=self.agent_id,
            system=ARCHITECTURE_SYSTEM,
            user=user,
            output_model=ArchitectureOutput,
            max_tokens=settings.max_output_tokens_specialist,
        )
        return ArchitectureOutput.model_validate(output).findings