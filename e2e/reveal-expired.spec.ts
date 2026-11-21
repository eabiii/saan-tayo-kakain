import { expect, test, type BrowserContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Real local Supabase: an expired Reveal is a dead end for the Host and a Joiner alike.

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];
let sourcePrefix = "";
// Its own corner of Kapitolyo, over 700m from the rejoin spec, so no Pick lands on their places.
let lat = 14.575;
const lng = 121.0545;

test.beforeAll(async ({}, testInfo) => {
  sourcePrefix = `e2e-reveal-expired-${testInfo.project.name}-r${testInfo.repeatEachIndex}-`;
  const mobile = testInfo.project.name.startsWith("mobile");
  lat = mobile ? 14.568 : 14.576;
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

async function expire(sessionId: string) {
  const { error } = await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", sessionId);
  expect(error).toBeNull();
}

test("an expired Reveal shows the dead end to a Joiner and a Host, and a Re-roll after expiry lands there", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  const { error: placesError } = await service.from("places").insert(Array.from({ length: 4 }, (_, index) => ({
    source: "overture",
    source_id: `${sourcePrefix}${index}`,
    name: `Expired Reveal Kainan ${testInfo.project.name} ${index + 1}`,
    geog: `POINT(${lng + index * 0.0001} ${lat + index * 0.0001})`,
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

  async function startPicked() {
    const created = await hostContext.request.post("/api/sessions", {
      headers: host.headers,
      data: { coordinates: { lat, lng }, area: "kapitolyo", reach: "lakad", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize: 2, displayName: "Ana" },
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
    const picked = await hostContext.request.post(`/api/sessions/${sessionId}/pick`, { headers: host.headers });
    expect(picked.status()).toBe(200);
    return sessionId;
  }

  const deadEnd = { name: "Tapos na ang Session na 'to" };

  // Opened after expiry: both viewers see it, with area and Reach prefilled.
  const expiredId = await startPicked();
  await expire(expiredId);
  const joinerPage = await joinerContext.newPage();
  await joinerPage.goto(`/sessions/${expiredId}/reveal`);
  await expect(joinerPage.getByRole("heading", deadEnd)).toBeVisible({ timeout: 20_000 });
  await expect(joinerPage.getByRole("heading", { name: "Dito na tayo!" }).locator("visible=true")).toHaveCount(0);
  await expect(joinerPage.getByRole("link", { name: "Magsimula ng bagong Session" })).toHaveAttribute("href", "/kain?area=kapitolyo&reach=lakad");
  const hostPage = await hostContext.newPage();
  await hostPage.goto(`/sessions/${expiredId}/reveal`);
  await expect(hostPage.getByRole("heading", deadEnd)).toBeVisible({ timeout: 20_000 });
  await expect(hostPage.getByRole("link", { name: "Magsimula ng bagong Session" })).toHaveAttribute("href", "/kain?area=kapitolyo&reach=lakad");

  // Expires while the Host is looking at a live Reveal. Realtime would show the dead end on its own, and so would any
  // Pick read still in flight when the Session expires (the Realtime subscribe reread lands at an unpredictable time),
  // so every Pick read is held at its live answer from before the page opens until the Re-roll goes out:
  // the 410 itself must land on the dead end.
  const liveId = await startPicked();
  const live = await hostContext.request.get(`/api/sessions/${liveId}/pick`, { headers: host.headers });
  let frozenRead: string | null = await live.text();
  await hostPage.route(`**/api/sessions/${liveId}/pick`, (route) => (
    route.request().method() === "GET" && frozenRead !== null
      ? route.fulfill({ status: 200, contentType: "application/json", body: frozenRead })
      : route.continue()
  ));
  await hostPage.route(`**/api/sessions/${liveId}/reroll`, (route) => {
    frozenRead = null;
    return route.continue();
  });
  await hostPage.goto(`/sessions/${liveId}/reveal`);
  const reroll = hostPage.getByRole("button", { name: "Re-roll" }).locator("visible=true");
  await expect(reroll).toBeEnabled({ timeout: 30_000 });
  await expire(liveId);
  const rerolled = hostPage.waitForResponse((response) => response.url().endsWith(`/api/sessions/${liveId}/reroll`));
  await reroll.click();
  expect((await rerolled).status()).toBe(410);
  await expect(hostPage.getByRole("heading", deadEnd)).toBeVisible({ timeout: 20_000 });
  await expect(hostPage.getByRole("link", { name: "Magsimula ng bagong Session" })).toHaveAttribute("href", "/kain?area=kapitolyo&reach=lakad");

  await hostContext.close();
  await joinerContext.close();
});
