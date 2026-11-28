import { describeHttpError, describeNetworkError } from "@/lib/api-errors";
import type { ApiDocument } from "@/lib/analysis-payload";

/** FastAPI backend base URL (browser). */
export function getFastApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_FASTAPI_URL?.replace(/\/$/, "") ||
    "http://localhost:8000"
  );
}

export type ApiResult = {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
  status?: number;
  cancelled?: boolean;
};

export type RequestOptions = { signal?: AbortSignal; timeoutMs: number };

/** POST with a hard timeout and caller cancellation; errors come back as readable text. */
async function postJson(path: string, body: unknown, options: RequestOptions): Promise<ApiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), options.timeoutMs);
  const cancel = () => controller.abort("cancelled");
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener("abort", cancel);
  try {
    const res = await fetch(`${getFastApiBaseUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: describeHttpError(res.status, data, res.headers.get("Retry-After")),
      };
    }
    return { ok: true, data };
  } catch (e) {
    if (controller.signal.aborted) {
      const cancelled = controller.signal.reason === "cancelled";
      return {
        ok: false,
        cancelled,
        error: cancelled
          ? "Cancelled. The server may finish the current step, but no result will be saved."
          : `No response within ${Math.round(options.timeoutMs / 1000)} seconds. Try fewer or smaller documents, or retry.`,
      };
    }
    return { ok: false, error: describeNetworkError(e, getFastApiBaseUrl()) };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

export async function fetchFastApiHealth(): Promise<{
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const res = await fetch(`${getFastApiBaseUrl()}/api/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}`, data };
    }
    return { ok: true, data };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Cannot reach FastAPI backend",
    };
  }
}

export type ValidateDocumentsPayload = {
  project_id?: string;
  documents: ApiDocument[];
};

export async function validateDocumentsOnBackend(
  payload: ValidateDocumentsPayload
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  try {
    const res = await fetch(
      `${getFastApiBaseUrl()}/api/projects/validate-documents`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}`, data };
    }
    return { ok: true, data };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Validation request failed",
    };
  }
}

export type AnalyzeProjectPayload = {
  project_id: string;
  documents: ApiDocument[];
};

export function analyzeProjectOnBackend(
  payload: AnalyzeProjectPayload,
  options: RequestOptions
): Promise<ApiResult> {
  return postJson("/api/projects/analyze", payload, options);
}

export type ImpactProjectPayload = {
  project_id: string;
  change_description: string;
  documents: ApiDocument[];
  previous_ledger: Record<string, unknown>[];
};

export function runImpactOnBackend(
  projectId: string,
  payload: ImpactProjectPayload,
  options: RequestOptions
): Promise<ApiResult> {
  return postJson(`/api/projects/${encodeURIComponent(projectId)}/impact`, payload, options);
}

/** Generates recommendations from a stored analysis. */
export function requestRecommendationsOnBackend(
  projectId: string,
  payload: Record<string, unknown>,
  options: RequestOptions
): Promise<ApiResult> {
  return postJson(`/api/projects/${encodeURIComponent(projectId)}/recommendations`, payload, options);
}
