import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Remembers the Person's name on their profile when it differs. Returns the error if the write failed, else null. */
export async function rememberDisplayName(
  supabase: SupabaseClient,
  personId: string,
  displayName: string,
  currentName: string | null | undefined,
): Promise<{ code?: string; message: string } | null> {
  if (displayName === currentName) return null;
  const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", personId);
  return error;
}
