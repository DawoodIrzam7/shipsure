import { apiSuccess } from "@/lib/api-response";
import { isAiEnabledServer } from "@/lib/feature-flags";

export async function GET() {
  const aiEnabled = isAiEnabledServer();
  return apiSuccess({
    aiEnabled,
    phase: aiEnabled
      ? "UI + FastAPI agents (enable backend AI_ENABLED)"
      : "UI and PDF only — agent orchestration on FastAPI, LLM disabled",
    orchestration: "FastAPI + LangGraph (backend)",
  });
}