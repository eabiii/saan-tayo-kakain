import { NextResponse } from "next/server";
import { readPickOrRespond } from "@/lib/api/picks";
import { apiError } from "@/lib/api/responses";
import { findSessionByJoinCode } from "@/lib/api/session-by-code";
import { areaForLabel, reachForRadius } from "@/lib/domain/session";
import { authenticate } from "@/lib/api/session-authorization";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ code: string }> }

/**
 * What a late arrival may see: for an expired link, only the area and Reach to start again in;
 * for a picked one, the current Pick from our own corpus. Never Participants, Moods,
 * Already Tried, or Google content. The Session is found by Join Code alone.
 */
export async function GET(request: Request, context: Context) {
  const authenticated = await authenticate(request);
  if ("response" in authenticated) return authenticated.response;
  const { code } = await context.params;

  const service = createServiceClient();
  const found = await findSessionByJoinCode(service, code, {
    extra: ["area_label", "radius_m", "current_pick_rank"],
    readError: "Hindi mabasa ang Session ngayon.",
  });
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
  const read = await readPickOrRespond(service, session.id, session.current_pick_rank, { viewerIsHost: false }, { label: "late pick read", failure: "Hindi mabasa ang Pick ngayon." });
  if ("response" in read) return read.response;
  return NextResponse.json({
    outcome: "picked",
    pick: { rank: read.pick.rank, place: read.pick.place },
  });
}
