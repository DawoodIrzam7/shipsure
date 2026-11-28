from dataclasses import dataclass

from app.agents.architecture import ArchitectureReviewerAgent
from app.agents.auditor import AdversarialAuditorAgent
from app.agents.dependencies import DependencyInvestigatorAgent
from app.agents.engineering import EngineeringEstimatorAgent
from app.agents.extractor import CommitmentExtractorAgent
from app.llm.client import LLMClient


@dataclass
class AgentBundle:
    extract: CommitmentExtractorAgent
    architecture: ArchitectureReviewerAgent
    engineering: EngineeringEstimatorAgent
    dependencies: DependencyInvestigatorAgent
    audit: AdversarialAuditorAgent


def default_agents(llm: LLMClient | None = None) -> AgentBundle:
    client = llm if llm is not None else LLMClient()
    return AgentBundle(
        extract=CommitmentExtractorAgent(client),
        architecture=ArchitectureReviewerAgent(client),
        engineering=EngineeringEstimatorAgent(client),
        dependencies=DependencyInvestigatorAgent(client),
        audit=AdversarialAuditorAgent(client),
    )