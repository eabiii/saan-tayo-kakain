import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The only Google response field allowed across the persistence boundary.
 * This deliberately has no generic "update enrichment" shape.
 */
export function googlePlaceIdWriter(supabase: SupabaseClient) {
  return async (placeId: string, googlePlaceId: string) => {
    const { error } = await supabase
      .from("places")
      .update({ google_place_id: googlePlaceId })
      .eq("id", placeId)
      .is("google_place_id", null);
    if (error) throw error;
  };
}
