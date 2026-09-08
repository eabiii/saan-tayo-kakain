import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SOURCE_PREFIX = "route-integration-";
const PLACE_IDS = Array.from({ length: 6 }, (_, index) => `20000000-0000-0000-0001-${String(index + 1).padStart(12, "0")}`);

interface IdentitySession {
  accessToken: string;
  personId: string;
}

let service: SupabaseClient;
const personIds: string[] = [];

test.beforeAll(async () => {
  service = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  await service.from("places").delete().like("source_id", `${SOURCE_PREFIX}%`);
  const { error } = await service.from("places").insert(PLACE_IDS.map((id, index) => ({
    id,
    source: "overture",
    source_id: `${SOURCE_PREFIX}${index}`,
    name: `Integration Kainan ${index + 1}`,
    geog: `POINT(${121.0455 + index * 0.0001} ${14.5465 + index * 0.0001})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5 - index * 0.1,
    rating_count: 100 - index,
    corpus_area: "bgc",
  })));
  if (error) throw error;
});

test.afterAll(async () => {
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
  await service.from("places").delete().like("source_id", `${SOURCE_PREFIX}%`);
});

async function bootstrapIdentity(context: APIRequestContext): Promise<IdentitySession> {
  const response = await context.post("/api/auth/session");
  expect(response.status()).toBe(200);
  expect(response.headers()["set-cookie"]).toContain("HttpOnly");
  const identity = await response.json() as IdentitySession;
  personIds.push(identity.personId);
  return identity;
}

function bearer(identity: IdentitySession) {
  return { Authorization: `Bearer ${identity.accessToken}` };
}

test("route handlers preserve RLS and Host boundaries against local Supabase", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const joiner = await bootstrapIdentity(joinerContext);

  const createResponse = await hostContext.post("/api/sessions/solo", {
    headers: bearer(host),
    data: {
      coordinates: { lat: 14.5465, lng: 121.0455 },
      area: "bgc",
      reach: "malapit",
      mood: "masarap-lang",
      cuisines: ["filipino"],
      avoid: [],
    },
  });
  expect(createResponse.status()).toBe(201);
  const { sessionId } = await createResponse.json() as { sessionId: string };

  const firstPick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
  expect(firstPick.status()).toBe(200);
  await expect(firstPick.json()).resolves.toMatchObject({ sessionId, rank: 0 });
  const repeatedPick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
  expect(repeatedPick.status()).toBe(200);
  await expect(repeatedPick.json()).resolves.toMatchObject({ sessionId, rank: 0 });

  const forgedRead = await joinerContext.get(`/api/sessions/${sessionId}/pick`, { headers: bearer(joiner) });
  expect(forgedRead.status()).toBe(404);

  const joinerClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: bearer(joiner) },
    },
  );
  const { data: hiddenSessions, error: hiddenSessionError } = await joinerClient.from("sessions").select("id").eq("id", sessionId);
  expect(hiddenSessionError).toBeNull();
  expect(hiddenSessions).toEqual([]);
  const { error: forgedPickError } = await joinerClient.from("picks").insert({
    session_id: sessionId,
    place_id: PLACE_IDS[0],
    rank: 4,
    score: 999,
  });
  expect(forgedPickError).not.toBeNull();

  const { error: participantError } = await service.from("participants").insert({
    session_id: sessionId,
    user_id: joiner.personId,
    mood: "masarap-lang",
    submitted_at: new Date().toISOString(),
  });
  expect(participantError).toBeNull();
  const forbiddenReroll = await joinerContext.post(`/api/sessions/${sessionId}/reroll`, { headers: bearer(joiner) });
  expect(forbiddenReroll.status()).toBe(403);

  const hostReroll = await hostContext.post(`/api/sessions/${sessionId}/reroll`, { headers: bearer(host) });
  expect(hostReroll.status()).toBe(200);
  await expect(hostReroll.json()).resolves.toMatchObject({ sessionId, rank: 1 });

  const { error: visitError } = await service.from("visits").insert({
    user_id: host.personId,
    session_id: sessionId,
    place_id: PLACE_IDS[0],
  });
  expect(visitError).toBeNull();
  const { data: hiddenVisits, error: hiddenVisitError } = await joinerClient.from("visits").select("id").eq("session_id", sessionId);
  expect(hiddenVisitError).toBeNull();
  expect(hiddenVisits).toEqual([]);

  await hostContext.dispose();
  await joinerContext.dispose();
});
