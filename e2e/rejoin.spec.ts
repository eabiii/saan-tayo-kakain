import { expect, test, type BrowserContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Real local Supabase: a Participant reopening the share link goes where their Session stands.

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];
let sourcePrefix = "";
// Each project seeds its own corner of Kapitolyo (each --repeat-each run has its own source_id prefix), so one project's Pick never lands on the other's places.
let lat = 14.575;


test.beforeAll(async ({}, testInfo) => {
  sourcePrefix = `e2e-rejoin-${testInfo.project.name}-r${testInfo.repeatEachIndex}-`;
  lat = testInfo.project.name.startsWith("mobile") ? 14.567 : 14.575;
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

test.afterAll(async () => {
  if (sessionIds.length) await service.from("sessions").delete().in("id", sessionIds);
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
  const { error } = await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  if (error) throw error;
});

async function identify(context: BrowserContext) {
  const response = await context.request.post("/api/auth/session");
  expect(response.status()).toBe(200);
  const identity = await response.json() as { accessToken: string; personId: string };
  personIds.push(identity.personId);
  return { ...identity, headers: { Authorization: `Bearer ${identity.accessToken}` } };
}

test("a returning Participant lands on the lobby, the Reveal, or the expired dead end", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  const { error: placesError } = await service.from("places").insert(Array.from({ length: 4 }, (_, index) => ({
    source: "overture",
    source_id: `${sourcePrefix}${index}`,
    name: `Rejoin Kainan ${testInfo.project.name} ${index + 1}`,
    geog: `POINT(${121.0615 + index * 0.0001} ${lat + index * 0.0001})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5 - index * 0.1,
    rating_count: 100 - index,
    corpus_area: "kapitolyo",
  })));
  expect(placesError).toBeNull();

  const hostContext = await browser.newContext(testInfo.project.use as never);
  const joinerContext = await browser.newContext(testInfo.project.use as never);
  const host = await identify(hostContext);
  const joiner = await identify(joinerContext);

  async function startShared() {
    const created = await hostContext.request.post("/api/sessions", {
      headers: host.headers,
      data: { coordinates: { lat, lng: 121.0615 }, area: "kapitolyo", reach: "lakad", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana" },
    });
    expect(created.status()).toBe(201);
    const { sessionId } = await created.json() as { sessionId: string };
    sessionIds.push(sessionId);
    const shared = await hostContext.request.post(`/api/sessions/${sessionId}/share`, { headers: host.headers });
    const { code } = await shared.json() as { code: string };
    const joined = await joinerContext.request.post(`/api/join/${code}`, { headers: joiner.headers, data: { displayName: "Ben" } });
    expect(joined.status()).toBe(200);
    const submitted = await joinerContext.request.post(`/api/sessions/${sessionId}/submit`, { headers: joiner.headers, data: { mood: "tipid", cuisines: [], avoid: [] } });
    expect(submitted.status()).toBe(200);
    return { sessionId, code };
  }

  const open = await startShared();
  const page = await joinerContext.newPage();
  await page.goto(`/join/${open.code}`);
  await expect(page).toHaveURL(new RegExp(`/sessions/${open.sessionId}/lobby$`), { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Ready na ako" })).toHaveCount(0);

  const picked = await hostContext.request.post(`/api/sessions/${open.sessionId}/pick`, { headers: host.headers });
  expect(picked.status()).toBe(200);
  await page.goto(`/join/${open.code}`);
  await expect(page).toHaveURL(new RegExp(`/sessions/${open.sessionId}/reveal$`), { timeout: 20_000 });

  const expired = await startShared();
  await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.sessionId);
  await page.goto(`/join/${expired.code}`);
  await expect(page.getByRole("heading", { name: "Tapos na ang session na 'to" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("link", { name: "Magsimula ng bagong Session" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ready na ako" })).toHaveCount(0);

  // A Participant already in the lobby when the Session expires gets the same dead end there.
  await page.goto(`/sessions/${expired.sessionId}/lobby`);
  await expect(page.getByRole("heading", { name: "Tapos na ang session na 'to" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Baguhin ang sagot ko" })).toHaveCount(0);
  await page.getByRole("link", { name: "Magsimula ng bagong Session" }).click();
  await expect(page).toHaveURL(/\/kain\?area=kapitolyo&reach=lakad$/);

  await hostContext.close();
  await joinerContext.close();
});
