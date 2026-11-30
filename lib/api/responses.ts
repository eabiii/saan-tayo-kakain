import { NextResponse } from "next/server";
import type { ApiErrorBody, ApiErrorCode } from "@/lib/domain/types";

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  "not-found": 404,
  "no-more-picks": 409,
  "enrichment-already-attempted": 409,
  "unknown-code": 404,
  "session-full": 409,
  "session-picked": 409,
  "session-open": 409,
  "session-expired": 410,
  "invalid-preferences": 422,
  "display-name-required": 422,
  "unsupported-area": 422,
  "no-candidates": 422,
  "nobody-ready": 409,
  "service-unavailable": 503,
  "internal-error": 500,
};

export function apiError(code: ApiErrorCode, message: string) {
  return NextResponse.json<ApiErrorBody>(
    { error: { code, message } },
    { status: STATUS_BY_CODE[code] },
  );
}

export function unauthorized() {
  return apiError("unauthorized", "Kailangan munang ihanda ang identity mo.");
}

/** A dependency could not be reached; the caller can retry. */
export function serviceUnavailable() {
  return apiError("service-unavailable", "Medyo abala ang serbisyo. Subukan ulit sa ilang sandali.");
}

export async function jsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/**
 * Answer a failed database call. A real Postgres error always carries a SQLSTATE `code`;
 * an error without one never reached Postgres (a gateway 502 right after a reset, a dropped
 * connection), so the caller can retry: 503, not 500. The real error is logged, never its details.
 */
export function databaseFailure(label: string, error: { code?: string; message: string }, message: string) {
  console.error(`${label} failed`, { code: error.code, message: error.message });
  return error.code ? apiError("internal-error", message) : serviceUnavailable();
}
