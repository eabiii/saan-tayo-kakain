import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PickView, SessionStatus } from "@/lib/domain/types";
import { createServiceClient } from "@/lib/supabase/server";
import { persistedPickToView } from "./mappers";
import { apiError, databaseFailure } from "./responses";

const PICK_SELECT = `
  rank,
  score_breakdown,
  places (
    id, google_place_id, name, cuisines, price_band, rating, rating_count,
    is_full_meal, is_quick_service, dietary_conflicts
  )
`;

/** A failed read, as Supabase reports it: a SQLSTATE `code` only when Postgres answered. */
export type ReadError = { code?: string; message: string };

/** A read that returns its failure instead of throwing: the row under `K` (null when absent), or the error. */
export type ReadResult<K extends string, T> =
  | ({ [P in K]: T | null } & { error: null })
  | ({ [P in K]: null } & { error: ReadError });

const PICK_NOT_FOUND_MESSAGE = "Hindi makita ang Pick na ito.";

/** Returns the failure instead of throwing, so the route can answer it through `databaseFailure`. */
export async function readPickView(
  supabase: SupabaseClient,
  sessionId: string,
  rank: number,
  { viewerIsHost }: { viewerIsHost: boolean },
): Promise<ReadResult<"pick", PickView>> {
  const [{ data: pick, error }, { count, error: countError }] = await Promise.all([
    supabase.from("picks").select(PICK_SELECT).eq("session_id", sessionId).eq("rank", rank).maybeSingle(),
    supabase.from("picks").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
  ]);
  if (error) return { pick: null, error };
  // Without the count, canReroll would read as false and Re-roll would silently vanish.
  if (countError) return { pick: null, error: countError };
  if (!pick) return { pick: null, error: null };
  return { pick: persistedPickToView(sessionId, rank, pick as unknown as Record<string, unknown>, count ?? 0, viewerIsHost), error: null };
}

/**
 * The Pick at `rank`, or the response a route gives instead: `databaseFailure` under `label` when
 * the read fails, and `missing` (a 404 by default) when there is no such Pick.
 */
export async function readPickOrRespond(
  supabase: SupabaseClient,
  sessionId: string,
  rank: number,
  viewer: { viewerIsHost: boolean },
  { label, failure, missing = () => apiError("not-found", PICK_NOT_FOUND_MESSAGE) }: { label: string; failure: string; missing?: () => Response },
): Promise<{ pick: PickView } | { response: Response }> {
  const { pick, error } = await readPickView(supabase, sessionId, rank, viewer);
  if (error) return { response: databaseFailure(label, error, failure) };
  if (!pick) return { response: missing() };
  return { pick };
}

export type SessionForCaller = {
  id: string; current_pick_rank: number | null; status: SessionStatus; expires_at: string;
  expected_size: number; join_code: string | null; area_label: string; radius_m: number; host_id: string;
};

/** Returns the failure instead of throwing, so authorization can answer it through `databaseFailure`. */
export async function readSessionForCaller(
  supabase: SupabaseClient,
  sessionId: string,
): Promise<ReadResult<"session", SessionForCaller>> {
  // The user's client proves membership through RLS. host_id is not readable by any token,
  // so it comes from the service role, only after that check passes, and stays server-side.
  const { data, error } = await supabase
    .from("sessions")
    .select("id, current_pick_rank, status, expires_at, expected_size, join_code, area_label, radius_m")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return { session: null, error };
  if (!data) return { session: null, error: null };
  const { data: host, error: hostError } = await createServiceClient()
    .from("sessions")
    .select("host_id")
    .eq("id", sessionId)
    .single();
  if (hostError) return { session: null, error: hostError };
  return { session: { ...data, host_id: host.host_id as string } as SessionForCaller, error: null };
}
