import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/responses";
import { authorizeParticipant } from "@/lib/api/session-authorization";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id);
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  const [{ data: sessionRow, error: sessionError }, { data: rows, error: participantsError }] = await Promise.all([
    identity.supabase.from("sessions").select("expected_size").eq("id", id).single(),
    identity.supabase.from("participants").select("user_id,display_name,mood,submitted_at").eq("session_id", id),
  ]);
  if (sessionError || participantsError || !sessionRow || !rows) {
    return apiError("internal-error", "Hindi mabasa ang lobby ngayon.");
  }

  const participants = rows
    .map((row) => ({
      displayName: row.display_name as string | null,
      ready: row.mood !== null && row.submitted_at !== null,
      isHost: row.user_id === session.host_id,
    }))
    .sort((a, b) => Number(b.isHost) - Number(a.isHost));

  return NextResponse.json({
    sessionId: id,
    expectedSize: sessionRow.expected_size as number,
    readyCount: participants.filter((participant) => participant.ready).length,
    participants,
  });
}
