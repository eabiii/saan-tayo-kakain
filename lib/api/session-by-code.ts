import "server-only";

import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normaliseJoinCode } from "@/lib/domain/join-code";
import { apiError, databaseFailure } from "./responses";
import { hasExpired } from "./session-expiry";

type SessionRow = { id: string; status: string; expires_at: string };

/** Extra Session columns a caller may ask for. id, status and expires_at are always read. */
type ExtraColumn = "area_label" | "radius_m" | "current_pick_rank";
type ExtraColumns = { area_label: string | null; radius_m: number; current_pick_rank: number | null };

/**
 * Find the Session a Join Code names and say whether it has expired. A Joiner is not a
 * Participant, so RLS hides the Session from them: pass the service client. `options.extra`
 * adds columns to the always-read id, status and expires_at; `options.readError` is what a
 * failed read says.
 */
export async function findSessionByJoinCode<Extra extends ExtraColumn = never>(
  service: SupabaseClient,
  rawCode: string,
  options: { extra?: readonly Extra[]; readError: string },
): Promise<{ session: SessionRow & Pick<ExtraColumns, Extra>; expired: boolean } | { response: NextResponse }> {
  const code = normaliseJoinCode(rawCode);
  if (!code) return { response: apiError("unknown-code", "Walang Session sa code na ito.") };
  const columns = ["id", "status", "expires_at", ...(options.extra ?? [])].join(",");
  const { data, error } = await service.from("sessions").select(columns).eq("join_code", code).maybeSingle();
  if (error) return { response: databaseFailure("join code lookup", error, options.readError) };
  if (!data) return { response: apiError("unknown-code", "Walang Session sa code na ito.") };
  const session = data as unknown as SessionRow & Pick<ExtraColumns, Extra>;
  return { session, expired: hasExpired(session) };
}
