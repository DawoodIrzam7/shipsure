/**
 * Phase 1: AI analysis is off by default until LLM integration is enabled.
 * Server routes read AI_ENABLED; the browser reads NEXT_PUBLIC_AI_ENABLED.
 */

export function isAiEnabledServer(): boolean {
  const v = process.env.AI_ENABLED;
  if (v === undefined || v === "") return false;
  return v === "true" || v === "1";
}

/** Inlined at build time — same value on SSR and client (do not branch on `window`). */
export function isAiEnabledClient(): boolean {
  const v = process.env.NEXT_PUBLIC_AI_ENABLED;
  if (v === undefined || v === "") return false;
  return v === "true" || v === "1";
}

export const AI_DISABLED_MESSAGE =
  "AI analysis is not configured yet. Upload and validate your project documents now. AI analysis will become available after the LLM integration phase.";