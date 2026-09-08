import { NextResponse } from "next/server";
import { databasePlaceToDomain } from "@/lib/api/mappers";
import { readPickView } from "@/lib/api/picks";
import { apiError } from "@/lib/api/responses";
import { authorizeHost, authorizeParticipant } from "@/lib/api/session-authorization";
import type { Cuisine, Dietary, Mood, Participant } from "@/lib/domain/types";
import { rankPlaces } from "@/lib/domain/selection/score";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id);
  if ("response" in authorized) return authorized.response;
  const rank = authorized.session.current_pick_rank;
  if (rank === null) return apiError("not-found", "Wala pang Pick ang Session na ito.");
  const pick = await readPickView(authorized.identity.supabase, id, rank);
  return pick ? NextResponse.json(pick) : apiError("not-found", "Hindi makita ang Pick na ito.");
}

export async function POST(request: Request, context: Context) {
  const startedAt = performance.now();
  const { id } = await context.params;
  const authorized = await authorizeHost(request, id, "Host lang ang puwedeng mag-Pick.");
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  if (session.current_pick_rank !== null) {
    const persisted = await readPickView(identity.supabase, id, session.current_pick_rank);
    if (!persisted) return apiError("not-found", "Hindi makita ang Pick na ito.");
    const response = NextResponse.json(persisted);
    response.headers.set("Server-Timing", `pick;dur=${(performance.now() - startedAt).toFixed(1)}`);
    return response;
  }

  const [{ data: candidateRows, error: candidateError }, { data: participantRow }, { data: profileRow }, { data: visits }] = await Promise.all([
    identity.supabase.rpc("candidates_for_session", { p_session_id: id }),
    identity.supabase.from("participants").select("mood,cuisines,avoid").eq("session_id", id).eq("user_id", identity.personId).single(),
    identity.supabase.from("profiles").select("display_name,dietary").eq("id", identity.personId).single(),
    identity.supabase.from("visits").select("place_id,sentiment").eq("user_id", identity.personId),
  ]);
  if (candidateError || !participantRow || !profileRow) return apiError("internal-error", "Hindi makapag-Pick ngayon.");

  const visitedPlaceIds = new Set((visits ?? []).map((visit) => visit.place_id));
  const lovedPlaceIds = new Set((visits ?? []).filter((visit) => visit.sentiment === "loved").map((visit) => visit.place_id));
  const participant: Participant = {
    person: {
      id: identity.personId,
      displayName: profileRow.display_name,
      dietary: profileRow.dietary as Dietary[],
    },
    mood: participantRow.mood as Mood,
    cuisines: participantRow.cuisines as Cuisine[],
    avoid: participantRow.avoid as Cuisine[],
    visitedPlaceIds,
    lovedPlaceIds,
  };
  const ranked = rankPlaces((candidateRows ?? []).map((row: Record<string, unknown>) => databasePlaceToDomain(row)), [participant]);
  if (ranked.length === 0) return apiError("no-candidates", "Walang sapat na Kainan dito. Pumili ng ibang area o Reach.");

  const service = createServiceClient();
  const { error: insertError } = await service.from("picks").insert(ranked.map((pick) => ({
    session_id: id,
    place_id: pick.place.id,
    rank: pick.rank,
    score: pick.score,
    score_breakdown: {
      participantScores: pick.participantScores,
      alreadyTriedCount: pick.alreadyTriedCount,
      lat: pick.place.lat,
      lng: pick.place.lng,
      distanceM: pick.place.distanceM,
    },
  })));
  if (insertError && insertError.code !== "23505") return apiError("internal-error", "Hindi mai-save ang Pick ngayon.");

  const { error: activateError } = await service.from("sessions")
    .update({ current_pick_rank: 0, status: "picked" })
    .eq("id", id)
    .is("current_pick_rank", null);
  if (activateError) return apiError("internal-error", "Hindi maipakita ang Pick ngayon.");
  const pick = await readPickView(service, id, 0);
  if (!pick) return apiError("internal-error", "Hindi maipakita ang Pick ngayon.");
  const response = NextResponse.json(pick);
  response.headers.set("Server-Timing", `pick;dur=${(performance.now() - startedAt).toFixed(1)}`);
  return response;
}
