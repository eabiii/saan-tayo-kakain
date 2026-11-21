import { NextResponse } from "next/server";
import { apiError, databaseFailure } from "@/lib/api/responses";
import { isReady } from "@/lib/api/participants";
import { avatarFor, participantKey } from "@/lib/domain/avatar";
import type { SessionStatus } from "@/lib/domain/types";
import { authorizeParticipant } from "@/lib/api/session-authorization";
import { hasExpired, newSessionOffer } from "@/lib/api/session-expiry";
import { createServiceClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeParticipant(request, id, { allowExpired: true });
  if ("response" in authorized) return authorized.response;
  const { identity, session } = authorized;

  // RLS lets a Participant read only their own row. The lobby shows everyone's name and
  // Ready state, so the list is read server-side, after the membership check above.
  const [{ data: sessionRow, error: sessionError }, { data: rows, error: participantsError }] = await Promise.all([
    identity.supabase.from("sessions").select("expected_size,join_code,area_label,radius_m").eq("id", id).single(),
    createServiceClient().from("participants").select("user_id,display_name,mood,cuisines,avoid,submitted_at").eq("session_id", id),
  ]);
  const readError = sessionError ?? participantsError;
  if (readError) return databaseFailure("lobby read", readError, "Hindi mabasa ang lobby ngayon.");
  if (!sessionRow || !rows) return apiError("internal-error", "Hindi mabasa ang lobby ngayon.");

  const expired = hasExpired(session);
  const viewerIsHost = session.host_id === identity.personId;
  const own = rows.find((row) => row.user_id === identity.personId);
  const participants = rows
    .map((row) => ({
      key: participantKey(id, row.user_id as string),
      displayName: row.display_name as string | null,
      ready: isReady(row),
      isHost: row.user_id === session.host_id,
      // Derived here, salted with the Session id, so the person id never reaches the client.
      avatar: avatarFor(id, row.user_id as string, row.display_name as string | null),
    }))
    .sort((a, b) => Number(b.isHost) - Number(a.isHost));

  return NextResponse.json({
    sessionId: id,
    expectedSize: sessionRow.expected_size as number,
    status: session.status as SessionStatus,
    expired,
    // Only an expired Session needs these: they prefill the new Session offer.
    ...newSessionOffer(expired, sessionRow as { area_label: string | null; radius_m: number }),
    viewerIsHost,
    joinCode: viewerIsHost ? (sessionRow.join_code as string | null) : null,
    me: own ? {
      displayName: own.display_name as string | null,
      ready: isReady(own),
      mood: own.mood as string | null,
      cuisines: own.cuisines as string[],
      avoid: own.avoid as string[],
    } : null,
    readyCount: participants.filter((participant) => participant.ready).length,
    participants,
  });
}
