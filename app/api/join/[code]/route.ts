import { NextResponse } from "next/server";
import { apiError, jsonBody } from "@/lib/api/responses";
import { MAX_DISPLAY_NAME_LENGTH, MAX_PARTY_SIZE } from "@/lib/domain/solo";
import { normaliseJoinCode } from "@/lib/domain/join-code";
import { createServiceClient, requestIdentity } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ code: string }> }

export async function POST(request: Request, context: Context) {
  const identity = await requestIdentity(request);
  if (!identity) return apiError("unauthorized", "Kailangan munang ihanda ang identity mo.");
  const { code: rawCode } = await context.params;
  const code = normaliseJoinCode(rawCode);
  if (!code) return apiError("unknown-code", "Walang Session sa code na ito.");

  // A Joiner is not a Participant yet, so RLS hides the Session: look it up as the service.
  const service = createServiceClient();
  const { data: session, error: sessionError } = await service
    .from("sessions")
    .select("id,status,expires_at")
    .eq("join_code", code)
    .maybeSingle();
  if (sessionError) return apiError("internal-error", "Hindi ka maisama sa Session ngayon.");
  if (!session) return apiError("unknown-code", "Walang Session sa code na ito.");

  const { data: existing } = await service
    .from("participants")
    .select("user_id")
    .eq("session_id", session.id)
    .eq("user_id", identity.personId)
    .maybeSingle();
  const expired = session.status === "expired" || new Date(session.expires_at as string).getTime() <= Date.now();
  // A returning Participant is told where the Session stands so the client can route them.
  if (existing) return NextResponse.json({ sessionId: session.id, returning: true, state: expired ? "expired" : session.status === "open" ? "open" : "picked" });

  if (expired) {
    return apiError("session-expired", "Tapos na ang session na 'to.");
  }
  if (session.status !== "open") return apiError("session-picked", "Napili na ang Kainan. Tingnan na lang ang Reveal.");

  const body = await jsonBody(request);
  const bodyName = body && typeof body === "object" ? (body as Record<string, unknown>).displayName : undefined;
  if (bodyName !== undefined && bodyName !== null && (typeof bodyName !== "string" || bodyName.trim().length > MAX_DISPLAY_NAME_LENGTH)) {
    return apiError("invalid-preferences", "Masyadong mahaba ang pangalan.");
  }
  const { data: profile } = await service.from("profiles").select("display_name").eq("id", identity.personId).maybeSingle();
  const displayName = (typeof bodyName === "string" ? bodyName.trim() : "") || (profile?.display_name as string | null) || null;
  if (!displayName) return apiError("display-name-required", "Ano ang pangalan mo? Para makilala ka ng mga kasama mo sa Session.");

  const { count } = await service.from("participants").select("user_id", { count: "exact", head: true }).eq("session_id", session.id);
  if ((count ?? 0) >= MAX_PARTY_SIZE) return apiError("session-full", "Puno na ang Session na ito.");

  if (displayName !== profile?.display_name) {
    const { error } = await service.from("profiles").update({ display_name: displayName }).eq("id", identity.personId);
    if (error) return apiError("internal-error", "Hindi ka maisama sa Session ngayon.");
  }
  // The user is the verified token's; nothing about the row comes from the client except the name.
  const { error: insertError } = await service.from("participants").insert({
    session_id: session.id,
    user_id: identity.personId,
    display_name: displayName,
  });
  // The database cap (53400) is what holds under concurrency; the count above is the fast path.
  if (insertError?.code === "53400") return apiError("session-full", "Puno na ang Session na ito.");
  if (insertError && insertError.code !== "23505") return apiError("internal-error", "Hindi ka maisama sa Session ngayon.");
  return NextResponse.json({ sessionId: session.id, returning: false, state: "open" });
}
