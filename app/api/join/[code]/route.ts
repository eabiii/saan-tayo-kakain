import { NextResponse } from "next/server";
import { apiError, jsonBody } from "@/lib/api/responses";
import { rememberDisplayName } from "@/lib/api/profile";
import { findSessionByJoinCode } from "@/lib/api/session-by-code";
import { DISPLAY_NAME_REQUIRED_MESSAGE, MAX_PARTICIPANTS, parseDisplayName } from "@/lib/domain/session";
import { createServiceClient, requestIdentity } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ code: string }> }

export async function POST(request: Request, context: Context) {
  const identity = await requestIdentity(request);
  if (!identity) return apiError("unauthorized", "Kailangan munang ihanda ang identity mo.");
  const { code } = await context.params;

  // A Joiner is not a Participant yet, so RLS hides the Session: look it up as the service.
  const service = createServiceClient();
  const found = await findSessionByJoinCode(service, code, "id,status,expires_at", "Hindi ka maisama sa Session ngayon.");
  if ("response" in found) return found.response;
  const { session, expired } = found;

  const { data: existing } = await service
    .from("participants")
    .select("user_id")
    .eq("session_id", session.id)
    .eq("user_id", identity.personId)
    .maybeSingle();
  // A returning Participant is told where the Session stands so the client can route them.
  if (existing) return NextResponse.json({ sessionId: session.id, returning: true, state: expired ? "expired" : session.status === "open" ? "open" : "picked" });

  if (expired) {
    return apiError("session-expired", "Tapos na ang session na 'to.");
  }
  if (session.status !== "open") return apiError("session-picked", "Napili na ang Kainan. Tingnan na lang ang Reveal.");

  // Cheapest refusal first: a full Session says puno na before it asks anyone for a name.
  const { count } = await service.from("participants").select("user_id", { count: "exact", head: true }).eq("session_id", session.id);
  if ((count ?? 0) >= MAX_PARTICIPANTS) return apiError("session-full", "Puno na ang Session na ito.");

  const body = await jsonBody(request);
  const bodyName = body && typeof body === "object" ? (body as Record<string, unknown>).displayName : undefined;
  const parsedName = parseDisplayName(bodyName);
  if (!parsedName.success) return apiError("invalid-preferences", parsedName.message);
  const { data: profile } = await service.from("profiles").select("display_name").eq("id", identity.personId).maybeSingle();
  const currentName = profile?.display_name as string | null | undefined;
  const displayName = parsedName.displayName || currentName || null;
  if (!displayName) return apiError("display-name-required", DISPLAY_NAME_REQUIRED_MESSAGE);

  // The user is the verified token's; nothing about the row comes from the client except the name.
  const { error: insertError } = await service.from("participants").insert({
    session_id: session.id,
    user_id: identity.personId,
    display_name: displayName,
  });
  // The database cap (53400) is what holds under concurrency; the count above is the fast path.
  if (insertError?.code === "53400") return apiError("session-full", "Puno na ang Session na ito.");
  if (insertError && insertError.code !== "23505") {
    console.error("join insert failed", { code: insertError.code, message: insertError.message });
    return apiError("internal-error", "Hindi ka maisama sa Session ngayon.");
  }
  // Only a join that landed may rename the profile.
  if (!await rememberDisplayName(service, identity.personId, displayName, currentName)) {
    return apiError("internal-error", "Hindi ka maisama sa Session ngayon.");
  }
  return NextResponse.json({ sessionId: session.id, returning: false, state: "open" });
}
