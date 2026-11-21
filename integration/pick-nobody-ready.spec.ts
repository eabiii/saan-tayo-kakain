import { expect, request as playwrightRequest, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Own source prefix and a centre matching the group Pick suite (same supported area).
const SOURCE_PREFIX = "pick-nobody-ready-integration-";
const CENTRE = { lat: 14.5825, lng: 121.0695 };
const PLACE = "20000000-0000-0000-0005-000000000001";

let service: SupabaseClient;
let personId: string | null = null;
let sessionId: string | null = null;

test.beforeAll(async () => {
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  await removeSeed();
  const { error } = await service.from("places").insert({
    id: PLACE, source: "overture", source_id: `${SOURCE_PREFIX}0`, name: "Nobody Ready Filipino",
    geog: `POINT(${CENTRE.lng} ${CENTRE.lat})`, cuisines: ["filipino"], price_band: 1,
    rating: 4.5, rating_count: 100, corpus_area: "kapitolyo",
  });
  if (error) throw error;
});

test.afterAll(removeSeed);

async function removeSeed() {
  if (sessionId) await service.from("sessions").delete().eq("id", sessionId);
  if (personId) await service.auth.admin.deleteUser(personId);
  await service.from("places").delete().like("source_id", `${SOURCE_PREFIX}%`);
}

test("a Pick with no Ready Participant is a 409 that writes nothing", async ({ baseURL }) => {
  const context = await playwrightRequest.newContext({ baseURL });
  try {
    const boot = await context.post("/api/auth/session");
    expect(boot.status()).toBe(200);
    const host = await boot.json() as { accessToken: string; personId: string };
    personId = host.personId;
    const headers = { Authorization: `Bearer ${host.accessToken}` };
    const created = await context.post("/api/sessions", {
      headers,
      data: { coordinates: CENTRE, area: "kapitolyo", reach: "lakad", mood: "tipid", cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana" },
    });
    expect(created.status()).toBe(201);
    sessionId = (await created.json() as { sessionId: string }).sessionId;

    // The Host un-readies themselves with a direct write through their own token.
    const own = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers },
    });
    const { data: nulled, error } = await own.from("participants").update({ mood: null }).eq("session_id", sessionId).select("mood");
    expect(error).toBeNull();
    expect(nulled).toEqual([{ mood: null }]);

    const pick = await context.post(`/api/sessions/${sessionId}/pick`, { headers });
    expect(pick.status()).toBe(409);
    expect(await pick.json()).toMatchObject({ error: { code: "nobody-ready" } });

    const { data: picks } = await service.from("picks").select("rank").eq("session_id", sessionId);
    expect(picks).toEqual([]);
    const { data: session } = await service.from("sessions").select("status,current_pick_rank").eq("id", sessionId).single();
    expect(session?.status).not.toBe("picked");
    expect(session?.current_pick_rank).toBeNull();
  } finally {
    await context.dispose();
  }
});
