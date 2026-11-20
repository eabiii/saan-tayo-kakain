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
  "internal-error": 500,
};

export function apiError(code: ApiErrorCode, message: string) {
  return NextResponse.json<ApiErrorBody>(
    { error: { code, message } },
    { status: STATUS_BY_CODE[code] },
  );
}

export async function jsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
