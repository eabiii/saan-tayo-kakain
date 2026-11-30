import { NextResponse } from "next/server";
import { rememberDisplayName } from "@/lib/api/profile";
import { apiError, databaseFailure, jsonBody } from "@/lib/api/responses";
import { REACH } from "@/lib/domain/types";
import { DISPLAY_NAME_REQUIRED_MESSAGE, SUPPORTED_AREA_DETAILS, validateSessionInput } from "@/lib/domain/session";
import { authenticate } from "@/lib/api/session-authorization";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const authenticated = await authenticate(request);
  if ("response" in authenticated) return authenticated.response;
  const { identity } = authenticated;
  const validation = validateSessionInput(await jsonBody(request));
  if (!validation.success) return apiError(validation.code, validation.message);

  const input = validation.data;
  const { data: profile, error: profileError } = await identity.supabase.from("profiles").select("display_name").eq("id", identity.personId).maybeSingle();
  if (profileError) return databaseFailure("session profile read", profileError, "Hindi masimulan ang Session ngayon.");
  const displayName = input.displayName ?? profile?.display_name ?? undefined;
  if (!displayName) {
    return apiError("display-name-required", DISPLAY_NAME_REQUIRED_MESSAGE);
  }
  const renameError = input.displayName
    ? await rememberDisplayName(identity.supabase, identity.personId, input.displayName, profile?.display_name as string | null | undefined)
    : null;
  if (renameError) return databaseFailure("session rename", renameError, "Hindi masimulan ang Session ngayon.");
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
  if (sessionError) return databaseFailure("session insert", sessionError, "Hindi masimulan ang Session ngayon.");
  if (!session) return apiError("internal-error", "Hindi masimulan ang Session ngayon.");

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
    return databaseFailure("session host participant insert", participantError, "Hindi masimulan ang Session ngayon.");
  }

  return NextResponse.json({ sessionId: session.id }, { status: 201 });
}
