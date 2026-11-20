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

const groupBody = {
  coordinates: { lat: 14.5465, lng: 121.0455 },
  area: "bgc",
  reach: "malapit",
  mood: "masarap-lang",
  cuisines: ["filipino"],
  avoid: [],
};

test("a Party of 2 or more creates a lobby with the Host Ready, and the name is remembered", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const outsiderContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const outsider = await bootstrapIdentity(outsiderContext);

  const nameless = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 3 } });
  expect(nameless.status()).toBe(422);
  await expect(nameless.json()).resolves.toMatchObject({ error: { code: "display-name-required" } });

  const tooBig = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 11, displayName: "Ana" } });
  expect(tooBig.status()).toBe(422);

  const created = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 3, displayName: "Ana" } });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };

  const lobby = await hostContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(host) });
  expect(lobby.status()).toBe(200);
  await expect(lobby.json()).resolves.toEqual({
    sessionId,
    expectedSize: 3,
    readyCount: 1,
    participants: [{ displayName: "Ana", ready: true, isHost: true }],
  });

  const outsiderLobby = await outsiderContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(outsider) });
  expect(outsiderLobby.status()).toBe(404);
  const outsiderClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: bearer(outsider) } },
  );
  const { data: hiddenSessions } = await outsiderClient.from("sessions").select("id").eq("id", sessionId);
  expect(hiddenSessions).toEqual([]);
  const { data: hiddenParticipants } = await outsiderClient.from("participants").select("user_id").eq("session_id", sessionId);
  expect(hiddenParticipants).toEqual([]);

  // Remembered: the next Session needs no name, and the bootstrap pre-fills it.
  const again = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 2 } });
  expect(again.status()).toBe(201);
  const refreshed = await hostContext.post("/api/auth/session");
  await expect(refreshed.json()).resolves.toMatchObject({ displayName: "Ana" });

  await hostContext.dispose();
  await outsiderContext.dispose();
});

test("Share is Host-only, idempotent, and a never-shared Session keeps a null join_code", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const joiner = await bootstrapIdentity(joinerContext);

  const created = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 3, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };
  const untouched = await hostContext.post("/api/sessions/solo", { headers: bearer(host), data: { ...groupBody, partySize: 2 } });
  const { sessionId: unsharedId } = await untouched.json() as { sessionId: string };

  const unauthenticated = await hostContext.post(`/api/sessions/${sessionId}/share`);
  expect(unauthenticated.status()).toBe(401);

  const unknown = await hostContext.post("/api/sessions/00000000-0000-0000-0000-000000000000/share", { headers: bearer(host) });
  expect(unknown.status()).toBe(404);

  const outsider = await joinerContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(joiner) });
  expect(outsider.status()).toBe(404);

  const first = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
  expect(first.status()).toBe(200);
  const { code, path } = await first.json() as { code: string; path: string };
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
  expect(path).toBe(`/join/${code}`);

  const second = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
  await expect(second.json()).resolves.toEqual({ code, path });

  const { error: participantError } = await service.from("participants").insert({ session_id: sessionId, user_id: joiner.personId, mood: "masarap-lang", submitted_at: new Date().toISOString() });
  expect(participantError).toBeNull();
  const forbidden = await joinerContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(joiner) });
  expect(forbidden.status()).toBe(403);

  const { data: rows } = await service.from("sessions").select("id,join_code").in("id", [sessionId, unsharedId]);
  expect(rows?.find((row) => row.id === sessionId)?.join_code).toBe(code);
  expect(rows?.find((row) => row.id === unsharedId)?.join_code).toBeNull();

  await hostContext.dispose();
  await joinerContext.dispose();
});
