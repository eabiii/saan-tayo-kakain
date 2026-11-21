import { NextResponse } from "next/server";
import { apiError, databaseFailure, jsonBody } from "@/lib/api/responses";
import { authorizeParticipant } from "@/lib/api/session-authorization";
import { validateSubmissionInput } from "@/lib/domain/session";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id);
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;
  if (session.status !== "open") return apiError("session-picked", "Napili na ang Kainan. Hindi na mababago ang sagot.");

  const validation = validateSubmissionInput(await jsonBody(request));
  if (!validation.success) return apiError(validation.code, validation.message);
  const { mood, cuisines, avoid, displayName } = validation.data;

  const { data, error } = await identity.supabase
    .from("participants")
    .update({
      mood,
      cuisines,
      avoid,
      submitted_at: new Date().toISOString(),
      ...(displayName ? { display_name: displayName } : {}),
    })
    .eq("session_id", id)
    .eq("user_id", identity.personId)
    .select("user_id");
  if (error) return databaseFailure("submit", error, "Hindi ma-save ang sagot mo ngayon.");
  if (!data || data.length === 0) return apiError("not-found", "Hindi makita ang Session na ito.");
  return NextResponse.json({ ready: true });
}
