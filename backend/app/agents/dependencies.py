from app.agents.base import AgentService
from app.agents.evidence import specialist_prompt
from app.agents.llm_support import invoke_structured
from app.config import settings
from app.llm.client import LLMClient, ensure_litellm_ready
from app.prompts.system import DEPENDENCIES_SYSTEM
from app.schemas.analysis import DependencyFinding, ExtractedCommitment
from app.schemas.documents import DocumentInput
from app.schemas.llm_outputs import DependenciesOutput

SpecialistInput = tuple[list[DocumentInput], list[ExtractedCommitment]]


class DependencyInvestigatorAgent(AgentService[SpecialistInput, list[DependencyFinding]]):
    agent_id = "dependencies"
    label = "Dependency Investigator"

    def __init__(self, llm: LLMClient | None = None) -> None:
        self._llm = llm or LLMClient()

    async def run(self, payload: SpecialistInput) -> list[DependencyFinding]:
        documents, commitments = payload
        ensure_litellm_ready()
        user = specialist_prompt(documents, commitments, agent_id=self.agent_id)
        output = await invoke_structured(
            self._llm,
            agent_id=self.agent_id,
            system=DEPENDENCIES_SYSTEM,
            user=user,
            output_model=DependenciesOutput,
            max_tokens=settings.max_output_tokens_specialist,
        )
        return DependenciesOutput.model_validate(output).findings