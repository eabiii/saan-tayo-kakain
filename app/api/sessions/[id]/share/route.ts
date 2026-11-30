import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createJoinCode } from "@/lib/domain/join-code";
import { claimJoinCode } from "@/lib/api/join-code-claim";
import { apiError, databaseFailure } from "@/lib/api/responses";
import { authorizeHost } from "@/lib/api/session-authorization";

export const runtime = "nodejs";

interface Context { params: Promise<{ id: string }> }

const UNIQUE_VIOLATION = "23505";
const MAX_ATTEMPTS = 5;

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const authorized = await authorizeHost(request, id, "Ang Host lang ang puwedeng mag-share ng Session.");
  if ("response" in authorized) return authorized.response;
  const { supabase } = authorized.identity;

  const existing = await readCode(supabase, id);
  if (existing.error) return databaseFailure("share read", existing.error, "Hindi ma-share ang Session ngayon.");
  if (existing.code) return shared(existing.code);

  const result = await claimJoinCode(createJoinCode, async (candidate) => {
    // Guarded on null so a concurrent Share cannot overwrite the first code.
    const { data, error } = await supabase
      .from("sessions")
      .update({ join_code: candidate })
      .eq("id", id)
      .is("join_code", null)
      .select("join_code");
    if (error?.code === UNIQUE_VIOLATION) return "collision";
    if (error) return "error";
    return data && data.length > 0 ? "claimed" : "taken";
  }, MAX_ATTEMPTS);
  if (result.kind === "claimed") return shared(result.code);
  if (result.kind === "taken") {
    // Lost a race with another Share: return whatever won.
    const winner = await readCode(supabase, id);
    if (winner.code) return shared(winner.code);
  }
  return apiError("internal-error", "Hindi ma-share ang Session ngayon.");
}

async function readCode(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from("sessions").select("join_code").eq("id", id).single();
  return { code: (data?.join_code as string | null) ?? null, error };
}

function shared(code: string) {
  return NextResponse.json({ code, path: `/join/${code}` });
}
