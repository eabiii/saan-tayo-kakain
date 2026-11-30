import { expect, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Runs against the server started with REALTIME_ENABLED=false (the `kill-switch` project).
// Real local Supabase; the lobby must still follow the group, only without a socket.

let service: SupabaseClient;
const personIds: string[] = [];
const sessionIds: string[] = [];
let sourcePrefix = "e2e-kill-switch-";

test.beforeAll(({}, testInfo) => {
  sourcePrefix = `e2e-kill-switch-r${testInfo.repeatEachIndex}-`;
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

test.afterAll(async () => {
  if (sessionIds.length) await service.from("sessions").delete().in("id", sessionIds);
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
  const { error } = await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  if (error) throw error;
});

test("with Realtime off the lobby opens no socket and shows no banner, yet catches up on focus and visibility", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  // Its own corner of Poblacion, so no other spec's Pick can land on these places.
  const lat = 14.5675;
  const { error: placesError } = await service.from("places").insert(Array.from({ length: 4 }, (_, index) => ({
    source: "overture",
    source_id: `${sourcePrefix}${index}`,
    name: `Kill Switch Kainan ${index + 1}`,
    geog: `POINT(${121.028 + index * 0.0001} ${lat + index * 0.0001})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5 - index * 0.1,
    rating_count: 100 - index,
    corpus_area: "poblacion",
  })));
  expect(placesError).toBeNull();

  const hostContext = await browser.newContext(testInfo.project.use as never);
  const joinerContext = await browser.newContext(testInfo.project.use as never);
  async function identify(context: typeof hostContext) {
    const response = await context.request.post("/api/auth/session");
    expect(response.status()).toBe(200);
    const identity = await response.json() as { accessToken: string; personId: string };
    personIds.push(identity.personId);
    return { headers: { Authorization: `Bearer ${identity.accessToken}` } };
  }
  const host = await identify(hostContext);
  const joiner = await identify(joinerContext);

  const created = await hostContext.request.post("/api/sessions", {
    headers: host.headers,
    data: { coordinates: { lat, lng: 121.028 }, area: "poblacion", reach: "lakad", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize: 3, displayName: "Ana" },
  });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };
  sessionIds.push(sessionId);
  const shared = await hostContext.request.post(`/api/sessions/${sessionId}/share`, { headers: host.headers });
  const { code } = await shared.json() as { code: string };

  const hostPage = await hostContext.newPage();
  const sockets: string[] = [];
  hostPage.on("websocket", (socket) => sockets.push(socket.url()));
  await hostPage.goto(`/sessions/${sessionId}/lobby`);
  await expect(hostPage.getByText("1 of 3 ready")).toBeVisible({ timeout: 20_000 });
  await expect(hostPage.getByTestId("connection-state")).toHaveCount(0);

  // A Joiner joins and submits; with no socket the Host's lobby changes only when the Host returns to it.
  const joined = await joinerContext.request.post(`/api/join/${code}`, { headers: joiner.headers, data: { displayName: "Ben" } });
  expect(joined.status()).toBe(200);
  const submitted = await joinerContext.request.post(`/api/sessions/${sessionId}/submit`, { headers: joiner.headers, data: { mood: "tipid", cuisines: [], avoid: [] } });
  expect(submitted.status()).toBe(200);

  await hostPage.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(hostPage.getByText("2 of 3 ready")).toBeVisible();
  await expect(hostPage.getByText("Ben", { exact: true })).toBeVisible();

  // Focus alone is enough too: a third Participant, caught up on window focus.
  const lateContext = await browser.newContext(testInfo.project.use as never);
  const late = await identify(lateContext);
  const lateJoined = await lateContext.request.post(`/api/join/${code}`, { headers: late.headers, data: { displayName: "Cai" } });
  expect(lateJoined.status()).toBe(200);
  await hostPage.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(hostPage.getByText("Cai", { exact: true })).toBeVisible();

  await expect(hostPage.getByTestId("connection-state")).toHaveCount(0);
  expect(sockets.filter((url) => url.includes("/realtime/"))).toEqual([]);

  await hostContext.close();
  await joinerContext.close();
  await lateContext.close();
});
