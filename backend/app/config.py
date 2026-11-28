from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ai_enabled: bool = False
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    max_documents: int = 10
    max_commitments: int = 40
    max_chars_total: int = 200_000
    max_previous_ledger: int = 100
    max_request_bytes: int = 3_000_000

    # Must stay below the hosting function limit (Vercel Hobby: 300s).
    request_timeout_seconds: float = 270
    llm_request_timeout_seconds: float = 150
    min_seconds_per_llm_call: float = 20
    max_agent_retries: int = 2
    retry_backoff_base_seconds: float = 1.0
    retry_backoff_max_seconds: float = 8.0

    max_concurrent_runs: int = 2
    max_runs_per_client_per_window: int = 10
    rate_limit_window_seconds: int = 3600

    litellm_base_url: str = "https://apissidevbuddy-qa.ssidecisions.com/litellm/v1"
    litellm_api_key: str | None = None
    litellm_model_primary: str = "claude-sonnet-5-5"
    litellm_model_fast: str = "claude-haiku"

    max_output_tokens_extract: int = 12_288
    max_output_tokens_specialist: int = 8192
    max_output_tokens_audit: int = 12_288
    max_tokens_per_workflow: int = 200_000
    max_output_tokens_cap: int = 16_384
    specialist_char_budget: int = 40_000
    # "cited_pages" cuts specialist input; keep "full" until validated on the golden set.
    specialist_context: Literal["full", "cited_pages"] = "full"
    audit_evidence_char_budget: int = 30_000
    audit_findings_char_budget: int = 12_000

    # Recommendations run on demand over a stored analysis (no document text is re-sent).
    max_output_tokens_recommend: int = 6144
    recommend_batch_size: int = 6
    recommend_max_commitments: int = 40
    recommend_batch_char_budget: int = 16_000
    recommend_concurrency: int = 3

    # Set by Vercel at runtime; docs are hidden in production unless forced on.
    vercel_env: str | None = None
    expose_docs: bool | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def docs_enabled(self) -> bool:
        if self.expose_docs is not None:
            return self.expose_docs
        return self.vercel_env != "production"


settings = Settings()
