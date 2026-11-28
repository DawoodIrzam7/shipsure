/** Turns backend/network failures into messages a user can act on. */

type Body = Record<string, unknown> | null | undefined;

function detailText(data: Body): string | undefined {
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { msg?: unknown; loc?: unknown };
    const where = Array.isArray(first.loc) ? first.loc.slice(1).join(".") : "";
    return `${where ? `${where}: ` : ""}${String(first.msg ?? "invalid value")}`;
  }
  return undefined;
}

function waitText(retryAfter: string | null): string {
  const seconds = Number(retryAfter);
  if (!Number.isFinite(seconds) || seconds <= 0) return "Try again later.";
  if (seconds < 90) return `Try again in ${Math.ceil(seconds)} seconds.`;
  return `Try again in about ${Math.ceil(seconds / 60)} minutes.`;
}

export function describeHttpError(status: number, data: Body, retryAfter: string | null = null): string {
  const detail = detailText(data);
  switch (status) {
    case 413:
      return detail ?? "Too much document text for one analysis. Remove or split a document.";
    case 422:
      return `The request was rejected as invalid${detail ? ` (${detail})` : ""}. Re-upload the documents and try again.`;
    case 429:
      return `${detail ?? "Too many analyses right now."} ${waitText(retryAfter)}`;
    case 503:
      return detail ?? "The analysis service is unavailable. Try again shortly.";
    case 504:
      return detail ?? "The analysis took too long and was stopped. Try fewer or smaller documents.";
    case 502:
      return `The AI service returned an error${detail ? `: ${detail}` : ""}. Try again.`;
    default:
      return detail ?? `Request failed (HTTP ${status}).`;
  }
}

export function describeNetworkError(error: unknown, baseUrl: string): string {
  if (error instanceof TypeError) {
    return `Cannot reach the ShipSure backend at ${baseUrl}. Check that it is running and try again.`;
  }
  return error instanceof Error ? error.message : "Request failed";
}
