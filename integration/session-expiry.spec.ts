import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Own source prefix; the centre is shared with group-pick, whose seed is removed before this file runs (serial).
const SOURCE_PREFIX = "session-expiry-integration-";
const CENTRE = { lat: 14.5825, lng: 121.0695 };
const PLACE = "20000000-0000-0000-0003-000000000001";

interface IdentitySession { accessToken: string; personId: string }

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];

// Serial: per-file cleanup of shared seed data must not race another worker.
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  service = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  await removeSeed();
  const { error } = await service.from("places").insert({
    id: PLACE,
    source: "overture",
    source_id: `${SOURCE_PREFIX}0`,
    name: "Expiry Filipino",
    geog: `POINT(${CENTRE.lng} ${CENTRE.lat})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5,
    rating_count: 100,
    corpus_area: "kapitolyo",
  });
  if (error) throw error;
});

test.afterAll(async () => {
  await removeSeed();
});

async function removeSeed() {
  if (sessionIds.length > 0) await service.from("sessions").delete().in("id", sessionIds);
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
  await service.from("places").delete().like("source_id", `${SOURCE_PREFIX}%`);
}

async function bootstrapIdentity(context: APIRequestContext): Promise<IdentitySession> {
  const response = await context.post("/api/auth/session");
  expect(response.status()).toBe(200);
  const identity = await response.json() as IdentitySession;
  personIds.push(identity.personId);
  return identity;
}

function bearer(identity: IdentitySession) {
  return { Authorization: `Bearer ${identity.accessToken}` };
}

async function expire(sessionId: string) {
  const { error } = await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", sessionId);
  expect(error).toBeNull();
}

test("an expired Session refuses Submit, Pick, Re-roll and Share but still reads", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  try {
    const host = await bootstrapIdentity(hostContext);
    const create = async () => {
      const created = await hostContext.post("/api/sessions", {
        headers: bearer(host),
        data: {
          coordinates: CENTRE, area: "kapitolyo", reach: "lakad", mood: "tipid",
          cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana",
        },
      });
      expect(created.status()).toBe(201);
      const { sessionId } = await created.json() as { sessionId: string };
      sessionIds.push(sessionId);
      return sessionId;
    };
    const expectExpired = async (response: Awaited<ReturnType<APIRequestContext["post"]>>) => {
      expect(response.status()).toBe(410);
      await expect(response.json()).resolves.toMatchObject({ error: { code: "session-expired" } });
    };

    // Open and expired: Submit, Pick and Share are refused.
    const open = await create();
    await expire(open);
    await expectExpired(await hostContext.post(`/api/sessions/${open}/submit`, {
      headers: bearer(host), data: { mood: "tipid", cuisines: ["filipino"], avoid: [] },
    }));
    await expectExpired(await hostContext.post(`/api/sessions/${open}/pick`, { headers: bearer(host) }));
    await expectExpired(await hostContext.post(`/api/sessions/${open}/share`, { headers: bearer(host) }));

    // Reading still works and says the Session has expired.
    const lobby = await hostContext.get(`/api/sessions/${open}/lobby`, { headers: bearer(host) });
    expect(lobby.status()).toBe(200);
    await expect(lobby.json()).resolves.toMatchObject({ expired: true, area: "kapitolyo", reach: "lakad" });
    const { data: survivors } = await service.from("sessions").select("id").eq("id", open);
    expect(survivors).toHaveLength(1);

    // Picked, then expired: Re-roll is refused.
    const picked = await create();
    const pick = await hostContext.post(`/api/sessions/${picked}/pick`, { headers: bearer(host) });
    expect(pick.status()).toBe(200);
    const liveLobby = await hostContext.get(`/api/sessions/${picked}/lobby`, { headers: bearer(host) });
    await expect(liveLobby.json()).resolves.toMatchObject({ expired: false });
    await expire(picked);
    await expectExpired(await hostContext.post(`/api/sessions/${picked}/reroll`, { headers: bearer(host) }));
    await expectExpired(await hostContext.post(`/api/sessions/${picked}/enrichment`, { headers: bearer(host) }));
    const read = await hostContext.get(`/api/sessions/${picked}/pick`, { headers: bearer(host) });
    expect(read.status()).toBe(200);
  } finally {
    await hostContext.dispose();
  }
});

test("an expired Pick read says so, with the area and Reach, to a Host and a Joiner alike", async ({ baseURL }) => {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  try {
    const host = await bootstrapIdentity(hostContext);
    const joiner = await bootstrapIdentity(joinerContext);
    const created = await hostContext.post("/api/sessions", {
      headers: bearer(host),
      data: {
        coordinates: CENTRE, area: "kapitolyo", reach: "lakad", mood: "tipid",
        cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana",
      },
    });
    expect(created.status()).toBe(201);
    const { sessionId } = await created.json() as { sessionId: string };
    sessionIds.push(sessionId);
    const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
    const { code } = await shared.json() as { code: string };
    const joined = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner), data: { displayName: "Ben" } });
    expect(joined.status()).toBe(200);
    const submitted = await joinerContext.post(`/api/sessions/${sessionId}/submit`, { headers: bearer(joiner), data: { mood: "tipid", cuisines: [], avoid: [] } });
    expect(submitted.status()).toBe(200);
    const pick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
    expect(pick.status()).toBe(200);

    const live = await joinerContext.get(`/api/sessions/${sessionId}/pick`, { headers: bearer(joiner) });
    await expect(live.json()).resolves.toMatchObject({ expired: false, area: null, reach: null });

    await expire(sessionId);
    for (const [context, identity] of [[hostContext, host], [joinerContext, joiner]] as const) {
      const read = await context.get(`/api/sessions/${sessionId}/pick`, { headers: bearer(identity) });
      expect(read.status()).toBe(200);
      await expect(read.json()).resolves.toMatchObject({ expired: true, area: "kapitolyo", reach: "lakad" });
    }
  } finally {
    await hostContext.dispose();
    await joinerContext.dispose();
  }
});
