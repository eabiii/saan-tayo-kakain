import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Own source prefix and a centre far from every other integration seed, so the
// candidate set for these Sessions is exactly the two Places below.
const SOURCE_PREFIX = "group-pick-integration-";
const CENTRE = { lat: 14.5825, lng: 121.0695 };
const FILIPINO_PLACE = "20000000-0000-0000-0002-000000000001";
const KOREAN_JAPANESE_PLACE = "20000000-0000-0000-0002-000000000002";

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
  const { error } = await service.from("places").insert([
    { id: FILIPINO_PLACE, name: "Group Pick Filipino", cuisines: ["filipino"], offset: 0 },
    { id: KOREAN_JAPANESE_PLACE, name: "Group Pick Korean Japanese", cuisines: ["korean", "japanese"], offset: 0 },
  ].map(({ id, name, cuisines, offset }, index) => ({
    id,
    source: "overture",
    source_id: `${SOURCE_PREFIX}${index}`,
    name,
    geog: `POINT(${CENTRE.lng + offset} ${CENTRE.lat})`,
    cuisines,
    price_band: 1,
    rating: 4.5,
    rating_count: 100,
    corpus_area: "kapitolyo",
  })));
  if (error) throw error;
});

test.afterAll(async () => {
  await removeSeed();
});

// picks.place_id is on delete restrict: Sessions go first, then users, then Places.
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

// Host Ready for Filipino; a Joiner is Ready for Korean and Japanese when withJoiner.
async function pickedPlaceName(baseURL: string | undefined, withJoiner: boolean): Promise<string> {
  const hostContext = await playwrightRequest.newContext({ baseURL });
  const joinerContext = await playwrightRequest.newContext({ baseURL });
  try {
    const host = await bootstrapIdentity(hostContext);
    const created = await hostContext.post("/api/sessions/solo", {
      headers: bearer(host),
      data: {
        coordinates: CENTRE, area: "kapitolyo", reach: "lakad", mood: "tipid",
        cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana",
      },
    });
    expect(created.status()).toBe(201);
    const { sessionId } = await created.json() as { sessionId: string };
    sessionIds.push(sessionId);

    if (withJoiner) {
      const joiner = await bootstrapIdentity(joinerContext);
      const shared = await hostContext.post(`/api/sessions/${sessionId}/share`, { headers: bearer(host) });
      const { code } = await shared.json() as { code: string };
      const joined = await joinerContext.post(`/api/join/${code}`, { headers: bearer(joiner), data: { displayName: "Ben" } });
      expect(joined.status()).toBe(200);
      const submit = await joinerContext.post(`/api/sessions/${sessionId}/submit`, {
        headers: bearer(joiner),
        data: { mood: "tipid", cuisines: ["korean", "japanese"], avoid: [] },
      });
      expect(submit.status()).toBe(200);
    }

    const pick = await hostContext.post(`/api/sessions/${sessionId}/pick`, { headers: bearer(host) });
    expect(pick.status()).toBe(200);
    const body = await pick.json() as { place: { name: string } };
    return body.place.name;
  } finally {
    await hostContext.dispose();
    await joinerContext.dispose();
  }
}

test("with only the Host Ready the Host's Cuisine wins the group Pick", async ({ baseURL }) => {
  expect(await pickedPlaceName(baseURL, false)).toBe("Group Pick Filipino");
});

test("a Ready Joiner's Cuisine adds to the Host's and flips the group Pick", async ({ baseURL }) => {
  expect(await pickedPlaceName(baseURL, true)).toBe("Group Pick Korean Japanese");
});
