import { NextResponse } from "next/server";
import { readPickView } from "@/lib/api/picks";
import { apiError, databaseFailure } from "@/lib/api/responses";
import { authorizeHost } from "@/lib/api/session-authorization";
import { enrichPickWithGoogle } from "@/lib/places/google/client";
import { observeGoogleRequest } from "@/lib/places/google/observability";
import { googlePlaceIdWriter } from "@/lib/places/google/persistence";
import { createServiceClient } from "@/lib/supabase/server";

interface Context { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeHost(request, id, "Host lang ang puwedeng kumuha ng live na detalye.");
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  const { data: claimed, error: claimError } = await identity.supabase.rpc("claim_google_enrichment", { p_session_id: id });
  if (claimError) return databaseFailure("enrichment claim", claimError, "Hindi makuha ang live na detalye ngayon.");
  if (!claimed) return apiError("enrichment-already-attempted", "Nakuha na ang live na detalye para sa Session na ito.");

  const rank = session.current_pick_rank;
  if (rank === null) return apiError("not-found", "Wala pang Pick ang Session na ito.");
  const current = await readPickView(identity.supabase, id, rank, { viewerIsHost: true });
  if (current.error) return databaseFailure("enrichment pick read", current.error, "Hindi makuha ang live na detalye ngayon.");
  let pick = current.pick;
  if (!pick) return apiError("not-found", "Hindi makita ang Pick na ito.");

  const service = createServiceClient();
  const enriched = await enrichPickWithGoogle(pick.place, {
    apiKey: process.env.GOOGLE_PLACES_API_KEY ?? "",
    sessionId: id,
    enabled: process.env.ENRICH_WITH_GOOGLE !== "false",
    rememberGooglePlaceId: googlePlaceIdWriter(service),
    observe: observeGoogleRequest,
  });

  if (
    enriched.kind === "google"
    && (enriched.google.businessStatus === "CLOSED_TEMPORARILY"
      || enriched.google.businessStatus === "CLOSED_PERMANENTLY")
  ) {
    const { data: fallbackRank, error } = await identity.supabase.rpc("advance_pick", { p_session_id: id });
    if (error) return apiError("no-candidates", "Mukhang sarado ang mga Pick dito. Subukan ang ibang area o Reach.");
    const fallback = await readPickView(identity.supabase, id, fallbackRank, { viewerIsHost: true });
    if (fallback.error) return databaseFailure("enrichment fallback read", fallback.error, "Hindi makuha ang live na detalye ngayon.");
    pick = fallback.pick;
    if (!pick) return apiError("no-candidates", "Mukhang sarado ang mga Pick dito. Subukan ang ibang area o Reach.");
    return NextResponse.json({ pick, enrichment: null, replacedClosedPick: true });
  }

  return NextResponse.json({
    pick,
    enrichment: enriched.kind === "google" ? enriched.google : null,
    replacedClosedPick: false,
  });
}
