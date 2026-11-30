import { areaForLabel, reachForRadius } from "@/lib/domain/session";
import type { Reach, SupportedArea } from "@/lib/domain/types";

/**
 * A Session is expired once its status says so or `expires_at` has passed. Expiry is
 * computed, never stored by a job: the row and its history survive.
 */
export function hasExpired(session: { status: string; expires_at: string }, now: number = Date.now()): boolean {
  return session.status === "expired" || new Date(session.expires_at).getTime() <= now;
}


/** What the new-Session offer needs to prefill. Only an expired Session carries it; it names no Participant. */
export function newSessionOffer(
  expired: boolean,
  row: { area_label: string | null; radius_m: number } | null,
): { area: SupportedArea | null; reach: Reach | null } {
  if (!expired || !row) return { area: null, reach: null };
  return { area: areaForLabel(row.area_label), reach: reachForRadius(row.radius_m) };
}
