import { NextResponse } from "next/server";
import { isReady } from "@/lib/api/participants";
import { databasePlaceToDomain } from "@/lib/api/mappers";
import { readPickView } from "@/lib/api/picks";
import { apiError, databaseFailure } from "@/lib/api/responses";
import { hasExpired, newSessionOffer } from "@/lib/api/session-expiry";
import { authorizeHost, authorizeParticipant } from "@/lib/api/session-authorization";
import type { Cuisine, Dietary, Mood, Participant } from "@/lib/domain/types";
import { rankPlaces } from "@/lib/domain/selection/score";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id, { allowExpired: true });
  if ("response" in authorized) return authorized.response;
  const rank = authorized.session.current_pick_rank;
  if (rank === null) return apiError("not-found", "Wala pang Pick ang Session na ito.");
  const viewerIsHost = authorized.session.host_id === authorized.identity.personId;
  const { pick, error: pickError } = await readPickView(authorized.identity.supabase, id, rank, { viewerIsHost });
  if (pickError) return databaseFailure("pick read", pickError, "Hindi mabasa ang Pick ngayon.");
  if (!pick) return apiError("not-found", "Hindi makita ang Pick na ito.");
  const expired = hasExpired(authorized.session);
  // Only an expired Session needs the area and Reach: they prefill the new Session offer.
  const { data: offerRow } = expired
    ? await authorized.identity.supabase.from("sessions").select("area_label,radius_m").eq("id", id).single()
    : { data: null };
  return NextResponse.json({ ...pick, expired, ...newSessionOffer(expired, offerRow) });
}

export async function POST(request: Request, context: Context) {
  const startedAt = performance.now();
  const { id } = await context.params;
  const authorized = await authorizeHost(request, id, "Host lang ang puwedeng mag-Pick.");
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  if (session.current_pick_rank !== null) {
    const { pick: persisted, error: persistedError } = await readPickView(identity.supabase, id, session.current_pick_rank, { viewerIsHost: true });
    if (persistedError) return databaseFailure("pick replay read", persistedError, "Hindi mabasa ang Pick ngayon.");
    if (!persisted) return apiError("not-found", "Hindi makita ang Pick na ito.");
    const response = NextResponse.json(persisted);
    response.headers.set("Server-Timing", `pick;dur=${(performance.now() - startedAt).toFixed(1)}`);
    return response;
  }

  // Reading every Participant's Dietary and Visits needs the service client; the
  // rows stay server-side and only counts reach the client.
  const service = createServiceClient();
  const [{ data: candidateRows, error: candidateError }, { data: participantRows, error: participantsError }] = await Promise.all([
    identity.supabase.rpc("candidates_for_session", { p_session_id: id }),
    service.from("participants").select("user_id,mood,cuisines,avoid,submitted_at").eq("session_id", id),
  ]);
  const ready = (participantRows ?? []).filter(isReady);
  if (candidateError) return databaseFailure("pick candidates", candidateError, "Hindi makapag-Pick ngayon.");
  if (participantsError) return databaseFailure("pick participants", participantsError, "Hindi makapag-Pick ngayon.");
  if (ready.length === 0) return apiError("nobody-ready", "Walang Ready na Participant. Mag-submit muna ng Mood bago mag-Pick.");

  const readyIds = ready.map((row) => row.user_id as string);
  const [{ data: profileRows, error: profilesError }, { data: visits, error: visitsError }] = await Promise.all([
    service.from("profiles").select("id,display_name,dietary").in("id", readyIds),
    service.from("visits").select("user_id,place_id,sentiment").in("user_id", readyIds),
  ]);
  // A failed read must not become an empty Dietary or no Visits: the Pick is idempotent, so a wrong one is final.
  if (profilesError) return databaseFailure("pick profiles", profilesError, "Hindi makapag-Pick ngayon.");
  if (visitsError) return databaseFailure("pick visits", visitsError, "Hindi makapag-Pick ngayon.");
  const participants: Participant[] = ready.map((row) => {
    const profile = profileRows?.find((candidate) => candidate.id === row.user_id);
    const own = (visits ?? []).filter((visit) => visit.user_id === row.user_id);
    return {
      person: {
        id: row.user_id as string,
        displayName: profile?.display_name ?? null,
        dietary: (profile?.dietary ?? []) as Dietary[],
      },
      mood: row.mood as Mood,
      cuisines: row.cuisines as Cuisine[],
      avoid: row.avoid as Cuisine[],
      visitedPlaceIds: new Set(own.map((visit) => visit.place_id)),
      lovedPlaceIds: new Set(own.filter((visit) => visit.sentiment === "loved").map((visit) => visit.place_id)),
    };
  });
  const ranked = rankPlaces((candidateRows ?? []).map((row: Record<string, unknown>) => databasePlaceToDomain(row)), participants);
  if (ranked.length === 0) return apiError("no-candidates", "Walang sapat na Kainan dito. Pumili ng ibang area o Reach.");

  const { error: insertError } = await service.from("picks").insert(ranked.map((pick) => ({
    session_id: id,
    place_id: pick.place.id,
    rank: pick.rank,
    score: pick.score,
    // Aggregate only: per-person scores would reveal who has Visited a Place, and picks_read is open to the Session.
    score_breakdown: {
      alreadyTriedCount: pick.alreadyTriedCount,
      lat: pick.place.lat,
      lng: pick.place.lng,
      distanceM: pick.place.distanceM,
    },
  })));
  if (insertError && insertError.code !== "23505") return databaseFailure("pick insert", insertError, "Hindi mai-save ang Pick ngayon.");

  const { error: activateError } = await service.from("sessions")
    .update({ current_pick_rank: 0, status: "picked" })
    .eq("id", id)
    .is("current_pick_rank", null);
  if (activateError) return databaseFailure("pick activate", activateError, "Hindi maipakita ang Pick ngayon.");
  const { pick, error: pickReadError } = await readPickView(service, id, 0, { viewerIsHost: true });
  if (pickReadError) return databaseFailure("pick final read", pickReadError, "Hindi maipakita ang Pick ngayon.");
  if (!pick) return apiError("internal-error", "Hindi maipakita ang Pick ngayon.");
  const response = NextResponse.json(pick);
  response.headers.set("Server-Timing", `pick;dur=${(performance.now() - startedAt).toFixed(1)}`);
  return response;
}
