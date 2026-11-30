import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Own source prefix and a centre matching the group Pick suite (same supported area).
const SOURCE_PREFIX = "pick-fails-closed-integration-";
const CENTRE = { lat: 14.5825, lng: 121.0695 };
const PLACE = "20000000-0000-0000-0004-000000000001";
const FAULT_ENDPOINT = `${process.env.FAULT_PROXY_URL ?? "http://127.0.0.1:3102"}/__fault`;

interface IdentitySession { accessToken: string; personId: string }
type FailedRead = "profiles" | "visits";
type Failure = "gateway" | "postgres";

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];

test.describe.configure({ mode: "serial" });

// A code-less 502 never reached Postgres; a PostgREST error body carries a SQLSTATE code.
async function arm(read: FailedRead, failure: Failure) {
  const control = await playwrightRequest.newContext();
  try {
    const response = await control.post(FAULT_ENDPOINT, {
      data: failure === "gateway"
        ? { path: `/rest/v1/${read}`, method: "GET", status: 502 }
        : { path: `/rest/v1/${read}`, method: "GET", status: 500, body: { code: "XX000", message: "injected", details: null, hint: null } },
    });
    expect(response.status()).toBe(204);
  } finally {
    await control.dispose();
  }
}

async function disarm() {
  const control = await playwrightRequest.newContext();
  try {
    await control.delete(FAULT_ENDPOINT);
  } finally {
    await control.dispose();
  }
}

test.beforeAll(async () => {
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  await removeSeed();
  const { error } = await service.from("places").insert({
    id: PLACE,
    source: "overture",
    source_id: `${SOURCE_PREFIX}0`,
    name: "Fails Closed Filipino",
    geog: `POINT(${CENTRE.lng} ${CENTRE.lat})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5,
    rating_count: 100,
    corpus_area: "kapitolyo",
  });
  if (error) throw error;
});

test.afterEach(async () => {
  await disarm();
});

test.afterAll(async () => {
  await disarm();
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

// A solo Host who is Ready, with Dietary on their profile, ready to Pick.
async function readySession(context: APIRequestContext) {
  const host = await bootstrapIdentity(context);
  const headers = { Authorization: `Bearer ${host.accessToken}` };
  const created = await context.post("/api/sessions", {
    headers,
    data: {
      coordinates: CENTRE, area: "kapitolyo", reach: "lakad", mood: "tipid",
      cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana",
    },
  });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };
  sessionIds.push(sessionId);
  return { sessionId, headers };
}

async function expectNothingPersisted(sessionId: string) {
  const { data: picks } = await service.from("picks").select("rank").eq("session_id", sessionId);
  expect(picks).toEqual([]);
  const { data: session } = await service.from("sessions").select("status,current_pick_rank").eq("id", sessionId).single();
  expect(session?.status).not.toBe("picked");
  expect(session?.current_pick_rank).toBeNull();
}

test("with nothing armed the Pick succeeds through the proxy", async ({ baseURL }) => {
  const context = await playwrightRequest.newContext({ baseURL });
  try {
    const { sessionId, headers } = await readySession(context);
    const pick = await context.post(`/api/sessions/${sessionId}/pick`, { headers });
    expect(pick.status()).toBe(200);
  } finally {
    await context.dispose();
  }
});

for (const read of ["profiles", "visits"] as const) {
  for (const [failure, status] of [["gateway", 503], ["postgres", 500]] as const) {
    test(`a failed ${read} read (${failure}) refuses the Pick with ${status} and writes nothing`, async ({ baseURL }) => {
      const context = await playwrightRequest.newContext({ baseURL });
      try {
        const { sessionId, headers } = await readySession(context);
        await arm(read, failure);
        const pick = await context.post(`/api/sessions/${sessionId}/pick`, { headers });
        expect(pick.status()).toBe(status);
        await disarm();
        await expectNothingPersisted(sessionId);
      } finally {
        await context.dispose();
      }
    });
  }
}
