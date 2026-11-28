"""In-memory token usage for a single workflow run (no persistence)."""

from dataclasses import dataclass, field


@dataclass
class TokenUsage:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


@dataclass
class AgentUsageRecord:
    agent_id: str
    model: str
    usage: TokenUsage


@dataclass
class UsageLedger:
    calls: list[AgentUsageRecord] = field(default_factory=list)

    def record(self, agent_id: str, model: str, usage: TokenUsage) -> None:
        self.calls.append(AgentUsageRecord(agent_id=agent_id, model=model, usage=usage))

    @property
    def total_tokens(self) -> int:
        return sum(c.usage.total_tokens for c in self.calls)

    def to_dict(self) -> dict:
        return {
            "total_tokens": self.total_tokens,
            "by_agent": [
                {
                    "agent_id": c.agent_id,
                    "model": c.model,
                    "prompt_tokens": c.usage.prompt_tokens,
                    "completion_tokens": c.usage.completion_tokens,
                    "total_tokens": c.usage.total_tokens,
                }
                for c in self.calls
            ],
        }