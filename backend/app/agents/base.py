from abc import ABC, abstractmethod
from typing import Generic, TypeVar

InputT = TypeVar("InputT")
OutputT = TypeVar("OutputT")


class AgentService(ABC, Generic[InputT, OutputT]):
    """Agent interface — LLM integration plugs in behind run()."""

    agent_id: str
    label: str

    @abstractmethod
    async def run(self, payload: InputT) -> OutputT:
        ...