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

  const createResponse = await hostContext.post("/api/sessions", {
    headers: bearer(host),
    data: {
      coordinates: { lat: 14.5465, lng: 121.0455 },
      area: "bgc",
      reach: "malapit",
      mood: "masarap-lang",
      cuisines: ["filipino"],
      avoid: [],
      displayName: "Ana",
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
  // Now a Participant, the Joiner reads the Session row but never the Host's person id.
  const { error: hostIdError } = await joinerClient.from("sessions").select("host_id").eq("id", sessionId);
  expect(hostIdError?.code).toBe("42501");
  const { error: starError } = await joinerClient.from("sessions").select("*").eq("id", sessionId);
  expect(starError?.code).toBe("42501");
  const { data: visibleSession, error: visibleSessionError } = await joinerClient
    .from("sessions").select("id,status,expected_size").eq("id", sessionId).single();
  expect(visibleSessionError).toBeNull();
  expect(visibleSession).toMatchObject({ id: sessionId });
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

  const nameless = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 3 } });
  expect(nameless.status()).toBe(422);
  await expect(nameless.json()).resolves.toMatchObject({ error: { code: "display-name-required" } });

  // A Party of 1 is asked for a name in the same way when the Person has none.
  const namelessSolo = await hostContext.post("/api/sessions", { headers: bearer(host), data: groupBody });
  expect(namelessSolo.status()).toBe(422);
  await expect(namelessSolo.json()).resolves.toMatchObject({ error: { code: "display-name-required" } });

  const tooBig = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 11, displayName: "Ana" } });
  expect(tooBig.status()).toBe(422);

  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 3, displayName: "Ana" } });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };

  const lobby = await hostContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(host) });
  expect(lobby.status()).toBe(200);
  const lobbyBody = await lobby.json();
  expect(lobbyBody).toEqual({
    sessionId,
    status: "open",
    expired: false,
    area: null,
    reach: null,
    expectedSize: 3,
    readyCount: 1,
    viewerIsHost: true,
    joinCode: null,
    me: { displayName: "Ana", ready: true, mood: "masarap-lang", cuisines: ["filipino"], avoid: [] },
    participants: [{ key: expect.any(String), displayName: "Ana", ready: true, isHost: true, avatar: { initials: "A", colour: expect.any(Number) } }],
  });
  // The avatar is derived server-side; no person id reaches the client.
  const hostPersonId = (await service.from("participants").select("user_id").eq("session_id", sessionId).single()).data?.user_id as string;
  expect(JSON.stringify(lobbyBody)).not.toContain(hostPersonId);
  expect(lobbyBody.participants[0].avatar.colour).toBeLessThan(6);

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
  const again = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2 } });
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

  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 3, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };
  const untouched = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2 } });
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

test("join, submit, and lobby outcomes", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  const outsiderContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const joiner = await bootstrapIdentity(joinerContext);
  const outsider = await bootstrapIdentity(outsiderContext);

  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };

  // Never shared: no code exists to join with.
  const unknown = await joinerContext.post("/api/join/ZZZZZZ", { headers: bearer(joiner), data: { displayName: "Ben" } });
  expect(unknown.status()).toBe(404);
  await expect(unknown.json()).resolves.toMatchObject({ error: { code: "unknown-code" } });
  const malformed = await joinerContext.post("/api/join/hello", { headers: bearer(joiner), data: { displayName: "Ben" } });
  expect(malformed.status()).toBe(404);
  const anonymous = await joinerContext.post("/api/join/ZZZZZZ");
  expect(anonymous.status()).toBe(401);

  const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
  const { code } = await shared.json() as { code: string };

  const nameless = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner), data: {} });
  expect(nameless.status()).toBe(422);
  await expect(nameless.json()).resolves.toMatchObject({ error: { code: "display-name-required" } });

  // Lowercase is understood; the user comes from the token, never the body.
  const joined = await joinerContext.post(`/api/join/${code.toLowerCase()}`, {
    headers: bearer(joiner),
    data: { displayName: "Ben", userId: host.personId, sessionId: "00000000-0000-0000-0000-000000000000" },
  });
  expect(joined.status()).toBe(200);
  await expect(joined.json()).resolves.toEqual({ sessionId, returning: false, state: "open" });
  const again = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner), data: { displayName: "Ben" } });
  expect(again.status()).toBe(200);
  const { data: rows } = await service.from("participants").select("user_id,display_name,mood").eq("session_id", sessionId);
  expect(rows).toHaveLength(2);
  expect(rows?.find((row) => row.user_id === joiner.personId)).toMatchObject({ display_name: "Ben", mood: null });

  // Deciding until submitted; the Host sees "1 of 2".
  const deciding = await hostContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(host) });
  await expect(deciding.json()).resolves.toMatchObject({
    readyCount: 1, viewerIsHost: true, joinCode: code,
    participants: [{ displayName: "Ana", ready: true, isHost: true }, { displayName: "Ben", ready: false, isHost: false }],
  });
  const joinerLobby = await joinerContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(joiner) });
  const joinerBody = await joinerLobby.json();
  expect(joinerBody).toMatchObject({ viewerIsHost: false, joinCode: null, me: { ready: false, mood: null } });

  const badSubmit = await joinerContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(joiner), data: { mood: "nope" } });
  expect(badSubmit.status()).toBe(422);
  const outsiderSubmit = await outsiderContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(outsider), data: { mood: "tipid" } });
  expect(outsiderSubmit.status()).toBe(404);

  const submit = await joinerContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(joiner), data: { mood: "tipid", cuisines: ["korean"], avoid: ["cafe"] } });
  expect(submit.status()).toBe(200);
  const edit = await joinerContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(joiner), data: { mood: "comfort-food" } });
  expect(edit.status()).toBe(200);
  const ready = await hostContext.get(`/api/sessions/${sessionId}/lobby`, { headers: bearer(host) });
  await expect(ready.json()).resolves.toMatchObject({ readyCount: 2, participants: [{ ready: true }, { displayName: "Ben", ready: true }] });
  const { data: edited } = await service.from("participants").select("mood,cuisines").eq("session_id", sessionId).eq("user_id", joiner.personId).single();
  expect(edited).toEqual({ mood: "comfort-food", cuisines: [] });

  // Outsiders still cannot read the Participants.
  const outsiderClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: bearer(outsider) } });
  const { data: hidden } = await outsiderClient.from("participants").select("user_id").eq("session_id", sessionId);
  expect(hidden).toEqual([]);

  // After the Pick: edits are refused and nobody new can join.
  const pick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
  expect(pick.status()).toBe(200);
  const late = await joinerContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(joiner), data: { mood: "tipid" } });
  expect(late.status()).toBe(409);
  await expect(late.json()).resolves.toMatchObject({ error: { code: "session-picked" } });
  const { data: frozen } = await service.from("participants").select("mood").eq("session_id", sessionId).eq("user_id", joiner.personId).single();
  expect(frozen?.mood).toBe("comfort-food");
  const tooLate = await outsiderContext.post(`/api/join/${code}`, { headers: bearer(outsider), data: { displayName: "Cy" } });
  expect(tooLate.status()).toBe(409);
  await expect(tooLate.json()).resolves.toMatchObject({ error: { code: "session-picked" } });

  await hostContext.dispose();
  await joinerContext.dispose();
  await outsiderContext.dispose();
});

test("a full Session says puno na, while a Party size exceeded but under 10 is admitted", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };
  const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
  const { code } = await shared.json() as { code: string };

  const contexts: APIRequestContext[] = [];
  const statuses: number[] = [];
  let lastBody: unknown;
  for (let index = 0; index < 10; index++) {
    const context = await playwrightRequest.newContext({ baseURL });
    contexts.push(context);
    const person = await bootstrapIdentity(context);
    const response = await context.post(`/api/join/${code}`, { headers: bearer(person), data: { displayName: `Kasama ${index}` } });
    statuses.push(response.status());
    lastBody = await response.json();
  }
  // Host + 9 joiners = 10 (Party of 2 exceeded, still admitted); the 10th joiner is the 11th person.
  expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 200, 409]);
  expect(lastBody).toMatchObject({ error: { code: "session-full" } });

  for (const context of contexts) await context.dispose();
  await hostContext.dispose();
});

test("a refused join says why in order and leaves the profile name untouched", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const create = async () => {
    const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
    const { sessionId } = await created.json() as { sessionId: string };
    const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
    const { code } = await shared.json() as { code: string };
    return { sessionId, code };
  };
  const profileName = async (personId: string) => {
    const { data } = await service.from("profiles").select("display_name").eq("id", personId).single();
    return data?.display_name as string | null;
  };

  const full = await create();
  const contexts: APIRequestContext[] = [];
  const fillers = await Promise.all(Array.from({ length: 9 }, async () => {
    const context = await playwrightRequest.newContext({ baseURL });
    contexts.push(context);
    return bootstrapIdentity(context);
  }));
  const { error: fillError } = await service.from("participants").insert(
    fillers.map((person, index) => ({ session_id: full.sessionId, user_id: person.personId, display_name: `Kasama ${index}` })),
  );
  expect(fillError).toBeNull();

  const lateContext = await playwrightRequest.newContext({ baseURL });
  contexts.push(lateContext);
  const late = await bootstrapIdentity(lateContext);
  await service.from("profiles").update({ display_name: "Dati" }).eq("id", late.personId);

  // Full beats the name requirement: a nameless 11th person is told puno na.
  const emptyProfile = await playwrightRequest.newContext({ baseURL });
  contexts.push(emptyProfile);
  const nameless = await bootstrapIdentity(emptyProfile);
  const namelessFull = await emptyProfile.post(`/api/join/${full.code}`, { headers: bearer(nameless), data: {} });
  expect(namelessFull.status()).toBe(409);
  await expect(namelessFull.json()).resolves.toMatchObject({ error: { code: "session-full" } });

  // A refused join does not rename the profile.
  const refusedFull = await lateContext.post(`/api/join/${full.code}`, { headers: bearer(late), data: { displayName: "Bago" } });
  expect(refusedFull.status()).toBe(409);
  expect(await profileName(late.personId)).toBe("Dati");

  const expired = await create();
  await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.sessionId);
  const refusedExpired = await lateContext.post(`/api/join/${expired.code}`, { headers: bearer(late), data: { displayName: "Bago" } });
  expect(refusedExpired.status()).toBe(410);
  expect(await profileName(late.personId)).toBe("Dati");

  const picked = await create();
  await service.from("sessions").update({ status: "picked" }).eq("id", picked.sessionId);
  const refusedPicked = await lateContext.post(`/api/join/${picked.code}`, { headers: bearer(late), data: { displayName: "Bago" } });
  expect(refusedPicked.status()).toBe(409);
  expect(await profileName(late.personId)).toBe("Dati");

  // A successful join still remembers the new name.
  const open = await create();
  const ok = await lateContext.post(`/api/join/${open.code}`, { headers: bearer(late), data: { displayName: "Bago" } });
  expect(ok.status()).toBe(200);
  expect(await profileName(late.personId)).toBe("Bago");

  for (const context of contexts) await context.dispose();
  await hostContext.dispose();
});

test("an expired link says session-expired with only the area, and a picked link shows the Pick without joining", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const lateContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const late = await bootstrapIdentity(lateContext);

  const create = async () => {
    const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
    const { sessionId } = await created.json() as { sessionId: string };
    const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
    const { code } = await shared.json() as { code: string };
    return { sessionId, code };
  };

  // Expired: computed from expires_at, the row survives, no Participant is created.
  const expired = await create();
  await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.sessionId);
  const expiredJoin = await lateContext.post(`/api/join/${expired.code}`, { headers: bearer(late), data: { displayName: "Cy" } });
  expect(expiredJoin.status()).toBe(410);
  await expect(expiredJoin.json()).resolves.toMatchObject({ error: { code: "session-expired" } });
  const expiredLate = await lateContext.get(`/api/join/${expired.code}/late`, { headers: bearer(late) });
  expect(expiredLate.status()).toBe(200);
  const expiredBody = await expiredLate.json();
  expect(expiredBody).toEqual({ outcome: "expired", area: "bgc", reach: "malapit" });
  const { data: survivor } = await service.from("sessions").select("id").eq("id", expired.sessionId);
  expect(survivor).toHaveLength(1);
  const { data: expiredRows } = await service.from("participants").select("user_id").eq("session_id", expired.sessionId);
  expect(expiredRows).toHaveLength(1);

  // Open sessions have nothing to show a late arrival.
  const open = await create();
  const openLate = await lateContext.get(`/api/join/${open.code}/late`, { headers: bearer(late) });
  expect(openLate.status()).toBe(409);
  await expect(openLate.json()).resolves.toMatchObject({ error: { code: "session-open" } });
  const unknownLate = await lateContext.get("/api/join/ZZZZZZ/late", { headers: bearer(late) });
  expect(unknownLate.status()).toBe(404);
  const anonymousLate = await lateContext.get(`/api/join/${open.code}/late`);
  expect(anonymousLate.status()).toBe(401);

  // Picked: the Pick comes from our own corpus, nothing about the group, and no row is added.
  const pick = await hostContext.post(`/api/sessions/${open.sessionId}/pick`, { headers: bearer(host) });
  expect(pick.status()).toBe(200);
  const picked = await lateContext.get(`/api/join/${open.code.toLowerCase()}/late`, { headers: bearer(late) });
  expect(picked.status()).toBe(200);
  const pickedBody = await picked.json();
  expect(pickedBody).toMatchObject({ outcome: "picked", pick: { place: { name: expect.stringContaining("Integration Kainan") } } });
  expect(Object.keys(pickedBody.pick).sort()).toEqual(["place", "rank"]);
  const serialised = JSON.stringify(pickedBody);
  expect(serialised).not.toContain("Ana");
  expect(serialised).not.toContain(host.personId);
  expect(serialised).not.toContain("masarap-lang");
  const { data: pickedRows } = await service.from("participants").select("user_id").eq("session_id", open.sessionId);
  expect(pickedRows).toHaveLength(1);
  const { data: lateVisits } = await service.from("visits").select("id").eq("user_id", late.personId);
  expect(lateVisits).toEqual([]);

  await hostContext.dispose();
  await lateContext.dispose();
});

test("a returning Participant is told the Session state, and re-joining adds no row", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const joiner = await bootstrapIdentity(joinerContext);

  const create = async () => {
    const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
    const { sessionId } = await created.json() as { sessionId: string };
    const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
    const { code } = await shared.json() as { code: string };
    const joined = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner), data: { displayName: "Ben" } });
    expect(joined.status()).toBe(200);
    return { sessionId, code };
  };
  const rejoin = async (code: string) => {
    const response = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner) });
    expect(response.status()).toBe(200);
    return response.json();
  };

  const open = await create();
  await expect(rejoin(open.code)).resolves.toEqual({ sessionId: open.sessionId, returning: true, state: "open" });

  const pick = await hostContext.post(`/api/sessions/${open.sessionId}/pick`, { headers: bearer(host) });
  expect(pick.status()).toBe(200);
  await expect(rejoin(open.code)).resolves.toEqual({ sessionId: open.sessionId, returning: true, state: "picked" });

  const expired = await create();
  await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.sessionId);
  await expect(rejoin(expired.code)).resolves.toEqual({ sessionId: expired.sessionId, returning: true, state: "expired" });

  for (const { sessionId } of [open, expired]) {
    const { data: rows } = await service.from("participants").select("user_id").eq("session_id", sessionId);
    expect(rows).toHaveLength(2);
  }

  await hostContext.dispose();
  await joinerContext.dispose();
});

test("a group Pick scores every Ready Participant, ignores deciding ones, and any Dietary eliminates a Place", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  const deciderContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const joiner = await bootstrapIdentity(joinerContext);
  const decider = await bootstrapIdentity(deciderContext);

  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 3, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };
  const soloHost = await hostContext.post("/api/sessions", { headers: bearer(host), data: groupBody });
  const { sessionId: soloId } = await soloHost.json() as { sessionId: string };

  // Alone, Integration Kainan 1 wins: highest rating and nearest.
  const alone = await hostContext.post(`/api/sessions/${soloId}/pick`, { headers: bearer(host) });
  const aloneBody = await alone.json();
  expect(aloneBody.place.name).toBe("Integration Kainan 1");

  const now = new Date().toISOString();
  const { error: seedError } = await service.from("participants").insert([
    { session_id: sessionId, user_id: joiner.personId, display_name: "Ben", mood: "masarap-lang", cuisines: ["filipino"], submitted_at: now },
    { session_id: sessionId, user_id: decider.personId, display_name: "Cy", mood: null, cuisines: [], submitted_at: null },
  ]);
  expect(seedError).toBeNull();
  // The Joiner's Dietary conflicts with the top Place only.
  await service.from("places").update({ dietary_conflicts: ["halal"] }).eq("id", PLACE_IDS[0]);
  await service.from("profiles").update({ dietary: ["halal"] }).eq("id", joiner.personId);
  await service.from("visits").insert({ user_id: joiner.personId, session_id: soloId, place_id: PLACE_IDS[1] });
  // The deciding Participant has Visited it too; the count stays 1 only if deciders are ignored.
  await service.from("visits").insert({ user_id: decider.personId, session_id: soloId, place_id: PLACE_IDS[1] });

  const forbidden = await joinerContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(joiner) });
  expect(forbidden.status()).toBe(403);

  const pick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
  expect(pick.status()).toBe(200);
  const body = await pick.json();
  expect(body.place.name).not.toBe("Integration Kainan 1");
  // Group "already tried" stays a count and never names a Participant.
  expect(JSON.stringify(body)).not.toContain(joiner.personId);

  const { data: picks } = await service.from("picks").select("place_id").eq("session_id", sessionId);
  expect(picks?.some((row) => row.place_id === PLACE_IDS[0])).toBe(false);

  // Neither the Joiner nor the Host can read any per-person breakdown from picks.
  for (const reader of [joiner, host]) {
    const readerClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: bearer(reader) } },
    );
    const { error: scoreError } = await readerClient.from("picks").select("score").eq("session_id", sessionId);
    expect(scoreError?.code).toBe("42501");
    const { error: starError } = await readerClient.from("picks").select("*").eq("session_id", sessionId);
    expect(starError?.code).toBe("42501");
    const { data: visible, error: visibleError } = await readerClient.from("picks").select("rank, score_breakdown").eq("session_id", sessionId);
    expect(visibleError).toBeNull();
    expect((visible ?? []).length).toBeGreaterThan(0);
    const serialised = JSON.stringify(visible);
    for (const id of [host.personId, joiner.personId, decider.personId]) expect(serialised).not.toContain(id);
    for (const row of visible ?? []) {
      expect(row.score_breakdown).not.toHaveProperty("participantScores");
      expect(Object.keys(row.score_breakdown as object).sort()).toEqual(["alreadyTriedCount", "distanceM", "lat", "lng"]);
    }
  }
  // Already Tried is still a correct count: only the two Ready Participants are counted, the decider is not.
  const second = picks?.find((row) => row.place_id === PLACE_IDS[1]);
  const { data: secondRow } = await service.from("picks").select("score_breakdown").eq("session_id", sessionId).eq("place_id", PLACE_IDS[1]).single();
  expect(second).toBeDefined();
  expect((secondRow?.score_breakdown as { alreadyTriedCount: number }).alreadyTriedCount).toBe(1);

  // A Joiner reads the same Pick, and is told they are not the Host.
  const joinerRead = await joinerContext.get(`/api/sessions/${sessionId}/pick`, { headers: bearer(joiner) });
  expect(joinerRead.status()).toBe(200);
  await expect(joinerRead.json()).resolves.toMatchObject({ rank: 0, viewerIsHost: false, place: { name: body.place.name } });
  const hostRead = await hostContext.get(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
  await expect(hostRead.json()).resolves.toMatchObject({ viewerIsHost: true });

  await service.from("places").update({ dietary_conflicts: [] }).eq("id", PLACE_IDS[0]);
  await hostContext.dispose();
  await joinerContext.dispose();
  await deciderContext.dispose();
});

test("concurrent joins at 9 Participants admit exactly one and the rest say puno na", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const host = await bootstrapIdentity(hostContext);
  const created = await hostContext.post("/api/sessions", { headers: bearer(host), data: { ...groupBody, partySize: 2, displayName: "Ana" } });
  const { sessionId } = await created.json() as { sessionId: string };
  const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
  const { code } = await shared.json() as { code: string };

  const contexts: APIRequestContext[] = [];
  const bootstrap = async () => {
    const context = await playwrightRequest.newContext({ baseURL });
    contexts.push(context);
    return { context, person: await bootstrapIdentity(context) };
  };
  // Fill to 9 directly (host + 8), so the race is only over the last seat.
  const fillers = await Promise.all(Array.from({ length: 8 }, bootstrap));
  const { error: fillError } = await service.from("participants").insert(
    fillers.map(({ person }, index) => ({ session_id: sessionId, user_id: person.personId, display_name: `Kasama ${index}` })),
  );
  expect(fillError).toBeNull();

  const racers = await Promise.all(Array.from({ length: 5 }, bootstrap));
  const responses = await Promise.all(racers.map(({ context, person }, index) =>
    context.post(`/api/join/${code}`, { headers: bearer(person), data: { displayName: `Racer ${index}` } })));
  const statuses = responses.map((response) => response.status()).sort();
  expect(statuses).toEqual([200, 409, 409, 409, 409]);
  for (const response of responses.filter((r) => r.status() === 409)) {
    await expect(response.json()).resolves.toMatchObject({ error: { code: "session-full" } });
  }
  const { count } = await service.from("participants").select("user_id", { count: "exact", head: true }).eq("session_id", sessionId);
  expect(count).toBe(10);

  for (const context of contexts) await context.dispose();
  await hostContext.dispose();
});
