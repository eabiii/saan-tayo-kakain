import { NextResponse } from "next/server";
import { readPickView } from "@/lib/api/picks";
import { apiError } from "@/lib/api/responses";
import { findSessionByJoinCode } from "@/lib/api/session-by-code";
import { areaForLabel, reachForRadius } from "@/lib/domain/session";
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
  const { code } = await context.params;

  const service = createServiceClient();
  const found = await findSessionByJoinCode<{ area_label: string | null; radius_m: number; current_pick_rank: number | null }>(
    service, code, "id,status,expires_at,area_label,radius_m,current_pick_rank", "Hindi mabasa ang Session ngayon.",
  );
  if ("response" in found) return found.response;
  const { session, expired } = found;

  if (expired) {
    return NextResponse.json({
      outcome: "expired",
      area: areaForLabel(session.area_label),
      reach: reachForRadius(session.radius_m),
    });
  }
  if (session.status === "open" || session.current_pick_rank === null) {
    return apiError("session-open", "Wala pang Pick ang Session na ito.");
  }
  const pick = await readPickView(service, session.id, session.current_pick_rank, false);
  if (!pick) return apiError("not-found", "Hindi makita ang Pick na ito.");
  return NextResponse.json({
    outcome: "picked",
    pick: { rank: pick.rank, place: pick.place, alreadyTriedCount: 0, canReroll: false },
  });
}
