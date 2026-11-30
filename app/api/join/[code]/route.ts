import { NextResponse } from "next/server";
import { apiError, databaseFailure, jsonBody } from "@/lib/api/responses";
import { rememberDisplayName } from "@/lib/api/profile";
import { findSessionByJoinCode } from "@/lib/api/session-by-code";
import { DISPLAY_NAME_REQUIRED_MESSAGE, MAX_PARTICIPANTS, SESSION_EXPIRED_MESSAGE, SESSION_FULL_MESSAGE, parseDisplayName } from "@/lib/domain/session";
import { authenticate } from "@/lib/api/session-authorization";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ code: string }> }

/** Where a returning Participant's Session stands, so the client can route them. */
type JoinState = "open" | "picked" | "expired";

function returningState(status: string, expired: boolean): JoinState {
  if (expired) return "expired";
  return status === "open" ? "open" : "picked";
}

export async function POST(request: Request, context: Context) {
  const authenticated = await authenticate(request);
  if ("response" in authenticated) return authenticated.response;
  const { identity } = authenticated;
  const { code } = await context.params;

  // A Joiner is not a Participant yet, so RLS hides the Session: look it up as the service.
  const service = createServiceClient();
  const found = await findSessionByJoinCode(service, code, { readError: "Hindi ka maisama sa Session ngayon." });
  if ("response" in found) return found.response;
  const { session, expired } = found;

  const { data: existing, error: lookupError } = await service
    .from("participants")
    .select("user_id")
    .eq("session_id", session.id)
    .eq("user_id", identity.personId)
    .maybeSingle();
  if (lookupError) return databaseFailure("join participant lookup", lookupError, "Hindi ka maisama sa Session ngayon.");
  // A returning Participant is told where the Session stands so the client can route them.
  if (existing) return NextResponse.json({ sessionId: session.id, returning: true, state: returningState(session.status, expired) });

  if (expired) {
    return apiError("session-expired", SESSION_EXPIRED_MESSAGE);
  }
  if (session.status !== "open") return apiError("session-picked", "Napili na ang Kainan. Tingnan na lang ang Reveal.");

  // Cheapest refusal first: a full Session says puno na before it asks anyone for a name.
  const { count, error: countError } = await service.from("participants").select("user_id", { count: "exact", head: true }).eq("session_id", session.id);
  if (countError) return databaseFailure("join participant count", countError, "Hindi ka maisama sa Session ngayon.");
  if ((count ?? 0) >= MAX_PARTICIPANTS) return apiError("session-full", SESSION_FULL_MESSAGE);

  const body = await jsonBody(request);
  const bodyName = body && typeof body === "object" ? (body as Record<string, unknown>).displayName : undefined;
  const parsedName = parseDisplayName(bodyName);
  if (!parsedName.success) return apiError("invalid-preferences", parsedName.message);
  const { data: profile, error: profileError } = await service.from("profiles").select("display_name").eq("id", identity.personId).maybeSingle();
  if (profileError) return databaseFailure("join profile read", profileError, "Hindi ka maisama sa Session ngayon.");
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
  if (insertError?.code === "53400") return apiError("session-full", SESSION_FULL_MESSAGE);
  if (insertError && insertError.code !== "23505") {
    return databaseFailure("join insert", insertError, "Hindi ka maisama sa Session ngayon.");
  }
  // Only a join that landed may rename the profile.
  const renameError = await rememberDisplayName(service, identity.personId, displayName, currentName);
  if (renameError) return databaseFailure("join rename", renameError, "Hindi ka maisama sa Session ngayon.");
  return NextResponse.json({ sessionId: session.id, returning: false, state: "open" });
}
