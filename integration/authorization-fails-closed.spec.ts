import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Own source prefix and a centre matching the group Pick suite (same supported area).
const SOURCE_PREFIX = "authorization-fails-closed-integration-";
const CENTRE = { lat: 14.5825, lng: 121.0695 };
// Two candidates, so a Re-roll has a next Pick to read rather than answering no-more-picks.
const PLACES = ["20000000-0000-0000-0005-000000000001", "20000000-0000-0000-0005-000000000002"];
const FAULT_ENDPOINT = `${process.env.FAULT_PROXY_URL ?? "http://127.0.0.1:3102"}/__fault`;

interface IdentitySession { accessToken: string; personId: string }
type FailedRead = "sessions" | "picks";
type Failure = "gateway" | "postgres";

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];

test.describe.configure({ mode: "serial" });

// Faults match by path prefix plus method. Authorization reads `sessions` twice (the caller's
// client, then the service client for host_id); both are GETs on the same path, and failing
// either must give the same answer, so arming the prefix covers both. readPickView's row read
// is a GET and its count is a HEAD, so arming GET fails only the row read.
async function arm(read: FailedRead, failure: Failure, method: "GET" | "HEAD" = "GET") {
  const control = await playwrightRequest.newContext();
  try {
    const response = await control.post(FAULT_ENDPOINT, {
      data: failure === "gateway"
        ? { path: `/rest/v1/${read}`, method, status: 502 }
        : { path: `/rest/v1/${read}`, method, status: 500, body: { code: "XX000", message: "injected", details: null, hint: null } },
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
  const { error } = await service.from("places").insert(PLACES.map((id, index) => ({
    id,
    source: "overture",
    source_id: `${SOURCE_PREFIX}${index}`,
    name: `Authorization Fails Closed Filipino ${index + 1}`,
    geog: `POINT(${CENTRE.lng + index * 0.0005} ${CENTRE.lat})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5,
    rating_count: 100,
    corpus_area: "kapitolyo",
  })));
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

// A solo Host who is Ready, optionally already Picked and Shared.
async function hostSession(context: APIRequestContext, { picked = false, shared = false } = {}) {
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
  let code = "";
  if (shared) {
    const share = await context.post(`/api/sessions/${sessionId}/share`, { headers });
    expect(share.status()).toBe(200);
    code = (await share.json() as { code: string }).code;
  }
  if (picked) {
    const pick = await context.post(`/api/sessions/${sessionId}/pick`, { headers });
    expect(pick.status()).toBe(200);
  }
  return { sessionId, headers, code };
}

const FAILURES = [["gateway", 503, "service-unavailable"], ["postgres", 500, "internal-error"]] as const;

for (const [failure, status, code] of FAILURES) {
  test(`a failed Session read (${failure}) answers ${status} ${code} on a participant route`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { sessionId, headers } = await hostSession(context);
      await arm("sessions", failure);
      const lobby = await context.get(`/api/sessions/${sessionId}/lobby`, { headers });
      expect(lobby.status()).toBe(status);
      expect((await lobby.json()).error.code).toBe(code);
    } finally {
      await context.dispose();
    }
  });

  test(`a failed Session read (${failure}) answers ${status} ${code} on a host route`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { sessionId, headers } = await hostSession(context);
      await arm("sessions", failure);
      const reroll = await context.post(`/api/sessions/${sessionId}/reroll`, { headers });
      expect(reroll.status()).toBe(status);
      expect((await reroll.json()).error.code).toBe(code);
    } finally {
      await context.dispose();
    }
  });

  test(`a failed Pick read (${failure}) answers ${status} ${code} on the Pick routes`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { sessionId, headers } = await hostSession(context, { picked: true });
      await arm("picks", failure);
      const read = await context.get(`/api/sessions/${sessionId}/pick`, { headers });
      expect(read.status()).toBe(status);
      expect((await read.json()).error.code).toBe(code);
      const replay = await context.post(`/api/sessions/${sessionId}/pick`, { headers });
      expect(replay.status()).toBe(status);
      expect((await replay.json()).error.code).toBe(code);
    } finally {
      await context.dispose();
    }
  });

  test(`a failed Pick read (${failure}) answers ${status} ${code} on the enrichment route`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { sessionId, headers } = await hostSession(context, { picked: true });
      await arm("picks", failure);
      const enrichment = await context.post(`/api/sessions/${sessionId}/enrichment`, { headers });
      expect(enrichment.status()).toBe(status);
      expect((await enrichment.json()).error.code).toBe(code);
    } finally {
      await context.dispose();
    }
  });

  test(`a failed Pick read (${failure}) answers ${status} ${code} on the late-arrival route`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { code: joinCode } = await hostSession(context, { picked: true, shared: true });
      const late = await playwrightRequest.newContext({ baseURL });
      try {
        const latecomer = await bootstrapIdentity(late);
        await arm("picks", failure);
        const response = await late.get(`/api/join/${joinCode}/late`, { headers: { Authorization: `Bearer ${latecomer.accessToken}` } });
        expect(response.status()).toBe(status);
        expect((await response.json()).error.code).toBe(code);
      } finally {
        await late.dispose();
      }
    } finally {
      await context.dispose();
    }
  });
}

// readPickView's count is a HEAD, and a HEAD response has no body, so a Postgres error code
// never reaches the client: either failure arrives code-less and is answered as 503.
for (const failure of ["gateway", "postgres"] as const) {
  test(`a failed Pick count (${failure}) answers 503 service-unavailable on the Pick routes`, async ({ baseURL }) => {
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const { sessionId, headers } = await hostSession(context, { picked: true });
      await arm("picks", failure, "HEAD");
      for (const response of [
        await context.get(`/api/sessions/${sessionId}/pick`, { headers }),
        await context.post(`/api/sessions/${sessionId}/reroll`, { headers }),
        await context.post(`/api/sessions/${sessionId}/enrichment`, { headers }),
      ]) {
        expect(response.status()).toBe(503);
        expect((await response.json()).error.code).toBe("service-unavailable");
      }
    } finally {
      await context.dispose();
    }
  });
}
