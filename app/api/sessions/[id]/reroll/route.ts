import { NextResponse } from "next/server";
import { readPickView } from "@/lib/api/picks";
import { apiError, databaseFailure } from "@/lib/api/responses";
import { authorizeHost } from "@/lib/api/session-authorization";

interface Context { params: Promise<{ id: string }> }

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeHost(request, id, "Host lang ang puwedeng mag-Re-roll.");
  if ("response" in authorized) return authorized.response;
  const { identity } = authorized;

  const { data: rank, error } = await identity.supabase.rpc("advance_pick", { p_session_id: id });
  if (error) {
    if (error.message.includes("no more picks")) return apiError("no-more-picks", "Iyon na ang huling Pick.");
    return databaseFailure("re-roll", error, "Hindi makapag-Re-roll ngayon.");
  }
  const { pick, error: pickError } = await readPickView(identity.supabase, id, rank, { viewerIsHost: true });
  if (pickError) return databaseFailure("re-roll pick read", pickError, "Hindi makapag-Re-roll ngayon.");
  return pick ? NextResponse.json(pick) : apiError("not-found", "Hindi makita ang susunod na Pick.");
}
