import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PickView } from "@/lib/domain/types";
import { createServiceClient } from "@/lib/supabase/server";
import { persistedPickToView } from "./mappers";

const PICK_SELECT = `
  rank,
  score_breakdown,
  places (
    id, google_place_id, name, cuisines, price_band, rating, rating_count,
    is_full_meal, is_quick_service, dietary_conflicts
  )
`;

export async function readPickView(
  supabase: SupabaseClient,
  sessionId: string,
  rank: number,
  { viewerIsHost }: { viewerIsHost: boolean },
): Promise<PickView | null> {
  const [{ data: pick, error }, { count }] = await Promise.all([
    supabase.from("picks").select(PICK_SELECT).eq("session_id", sessionId).eq("rank", rank).maybeSingle(),
    supabase.from("picks").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
  ]);
  if (error) throw error;
  if (!pick) return null;
  return persistedPickToView(sessionId, rank, pick as unknown as Record<string, unknown>, count ?? 0, viewerIsHost);
}

export async function readSessionForCaller(supabase: SupabaseClient, sessionId: string) {
  // The user's client proves membership through RLS. host_id is not readable by any token,
  // so it comes from the service role, only after that check passes, and stays server-side.
  const { data, error } = await supabase
    .from("sessions")
    .select("id, current_pick_rank, status, expires_at, expected_size, join_code, area_label, radius_m")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: host, error: hostError } = await createServiceClient()
    .from("sessions")
    .select("host_id")
    .eq("id", sessionId)
    .single();
  if (hostError) throw hostError;
  return { ...data, host_id: host.host_id as string };
}
