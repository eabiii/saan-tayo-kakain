import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/** Remembers the Person's name on their profile when it differs. Returns false if the write failed. */
export async function rememberDisplayName(
  supabase: SupabaseClient,
  personId: string,
  displayName: string,
  currentName: string | null | undefined,
): Promise<boolean> {
  if (displayName === currentName) return true;
  const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", personId);
  return !error;
}
