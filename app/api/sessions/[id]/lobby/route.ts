import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/responses";
import { avatarFor } from "@/lib/domain/avatar";
import { authorizeParticipant } from "@/lib/api/session-authorization";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id);
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  const [{ data: sessionRow, error: sessionError }, { data: rows, error: participantsError }] = await Promise.all([
    identity.supabase.from("sessions").select("expected_size,join_code").eq("id", id).single(),
    identity.supabase.from("participants").select("user_id,display_name,mood,cuisines,avoid,submitted_at").eq("session_id", id),
  ]);
  if (sessionError || participantsError || !sessionRow || !rows) {
    return apiError("internal-error", "Hindi mabasa ang lobby ngayon.");
  }

  const viewerIsHost = session.host_id === identity.personId;
  const own = rows.find((row) => row.user_id === identity.personId);
  const participants = rows
    .map((row) => ({
      displayName: row.display_name as string | null,
      ready: row.mood !== null && row.submitted_at !== null,
      isHost: row.user_id === session.host_id,
      // Derived here so the person id never reaches the client.
      avatar: avatarFor(row.user_id as string, row.display_name as string | null),
    }))
    .sort((a, b) => Number(b.isHost) - Number(a.isHost));

  return NextResponse.json({
    sessionId: id,
    expectedSize: sessionRow.expected_size as number,
    status: session.status as string,
    viewerIsHost,
    joinCode: viewerIsHost ? (sessionRow.join_code as string | null) : null,
    me: own ? {
      displayName: own.display_name as string | null,
      ready: own.mood !== null && own.submitted_at !== null,
      mood: own.mood as string | null,
      cuisines: own.cuisines as string[],
      avoid: own.avoid as string[],
    } : null,
    readyCount: participants.filter((participant) => participant.ready).length,
    participants,
  });
}
