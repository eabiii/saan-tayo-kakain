import "server-only";

import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normaliseJoinCode } from "@/lib/domain/join-code";
import { apiError, databaseFailure } from "./responses";
import { hasExpired } from "./session-expiry";

type SessionRow = { id: string; status: string; expires_at: string };

/**
 * Find the Session a Join Code names and say whether it has expired. A Joiner is not a
 * Participant, so RLS hides the Session from them: pass the service client. `columns`
 * must include `id,status,expires_at`; `readError` is what a failed read says.
 */
export async function findSessionByJoinCode<Row extends Record<string, unknown> = Record<string, never>>(
  service: SupabaseClient,
  rawCode: string,
  columns: string,
  readError: string,
): Promise<{ session: SessionRow & Row; expired: boolean } | { response: NextResponse }> {
  const code = normaliseJoinCode(rawCode);
  if (!code) return { response: apiError("unknown-code", "Walang Session sa code na ito.") };
  const { data, error } = await service.from("sessions").select(columns).eq("join_code", code).maybeSingle();
  if (error) return { response: databaseFailure("join code lookup", error, readError) };
  if (!data) return { response: apiError("unknown-code", "Walang Session sa code na ito.") };
  const session = data as unknown as SessionRow & Row;
  return { session, expired: hasExpired(session) };
}
