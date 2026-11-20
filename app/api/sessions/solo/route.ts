import { NextResponse } from "next/server";
import { apiError, jsonBody } from "@/lib/api/responses";
import { REACH } from "@/lib/domain/types";
import { SUPPORTED_AREA_DETAILS, validateSoloSessionInput } from "@/lib/domain/solo";
import { createServiceClient, requestIdentity } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const identity = await requestIdentity(request);
  if (!identity) return apiError("unauthorized", "Kailangan munang ihanda ang identity mo.");
  const validation = validateSoloSessionInput(await jsonBody(request));
  if (!validation.success) return apiError(validation.code, validation.message);

  const input = validation.data;
  const { data: profile } = await identity.supabase.from("profiles").select("display_name").eq("id", identity.personId).maybeSingle();
  const displayName = input.displayName ?? profile?.display_name ?? undefined;
  if (input.partySize >= 2 && !displayName) {
    return apiError("display-name-required", "Ano ang pangalan mo? Para makilala ka ng mga kasama mo sa Session.");
  }
  if (input.displayName && input.displayName !== profile?.display_name) {
    const { error: nameError } = await identity.supabase.from("profiles").update({ display_name: input.displayName }).eq("id", identity.personId);
    if (nameError) return apiError("internal-error", "Hindi masimulan ang Session ngayon.");
  }
  const { data: session, error: sessionError } = await identity.supabase
    .from("sessions")
    .insert({
      host_id: identity.personId,
      center: `POINT(${input.coordinates.lng} ${input.coordinates.lat})`,
      area_label: SUPPORTED_AREA_DETAILS[input.area].label,
      radius_m: REACH[input.reach],
      expected_size: input.partySize,
    })
    .select("id")
    .single();
  if (sessionError || !session) return apiError("internal-error", "Hindi masimulan ang Session ngayon.");

  const { error: participantError } = await identity.supabase.from("participants").insert({
    session_id: session.id,
    user_id: identity.personId,
    display_name: displayName ?? null,
    mood: input.mood,
    cuisines: input.cuisines,
    avoid: input.avoid,
    submitted_at: new Date().toISOString(),
  });
  if (participantError) {
    await createServiceClient().from("sessions").delete().eq("id", session.id);
    return apiError("internal-error", "Hindi masimulan ang Session ngayon.");
  }

  return NextResponse.json({ sessionId: session.id }, { status: 201 });
}
