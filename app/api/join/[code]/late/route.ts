import { NextResponse } from "next/server";
import { readPickView } from "@/lib/api/picks";
import { apiError } from "@/lib/api/responses";
import { hasExpired } from "@/lib/api/session-expiry";
import { areaForLabel, reachForRadius } from "@/lib/domain/session";
import { normaliseJoinCode } from "@/lib/domain/join-code";
import { createServiceClient, requestIdentity } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ code: string }> }

/**
 * What a late arrival may see: for an expired link, only the area and Reach to start again in;
 * for a picked one, the current Pick from our own corpus. Never Participants, Moods,
 * Already Tried, or Google content. The Session is found by Join Code alone.
 */
export async function GET(request: Request, context: Context) {
  const identity = await requestIdentity(request);
  if (!identity) return apiError("unauthorized", "Kailangan munang ihanda ang identity mo.");
  const { code: rawCode } = await context.params;
  const code = normaliseJoinCode(rawCode);
  if (!code) return apiError("unknown-code", "Walang Session sa code na ito.");

  const service = createServiceClient();
  const { data: session, error } = await service
    .from("sessions")
    .select("id,status,expires_at,area_label,radius_m,current_pick_rank")
    .eq("join_code", code)
    .maybeSingle();
  if (error) return apiError("internal-error", "Hindi mabasa ang Session ngayon.");
  if (!session) return apiError("unknown-code", "Walang Session sa code na ito.");

  if (hasExpired(session as { status: string; expires_at: string })) {
    return NextResponse.json({
      outcome: "expired",
      area: areaForLabel(session.area_label as string | null),
      reach: reachForRadius(session.radius_m as number),
    });
  }
  if (session.status === "open" || session.current_pick_rank === null) {
    return apiError("session-open", "Wala pang Pick ang Session na ito.");
  }
  const pick = await readPickView(service, session.id as string, session.current_pick_rank as number, false);
  if (!pick) return apiError("not-found", "Hindi makita ang Pick na ito.");
  return NextResponse.json({
    outcome: "picked",
    pick: { rank: pick.rank, place: pick.place, alreadyTriedCount: 0, canReroll: false },
  });
}
