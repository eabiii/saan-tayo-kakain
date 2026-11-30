import { expect, test, type BrowserContext, type WebSocketRoute } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// These specs use the real local Supabase: real identity, real routes, real
// Realtime. Only the socket is intercepted (and passed through) so a test can drop it.

// Serial: the afterAll cleanup of one worker must never run under the other test.
test.describe.configure({ mode: "serial" });

let service: SupabaseClient;

// The Pick route does real scoring work, and parallel workers share one local Supabase, so the
// navigation to the Reveal can outlast the 5 s default. Raised here only, not globally.
const PICK_NAVIGATION = { timeout: 20_000 };
const personIds: string[] = [];
const sessionIds: string[] = [];
let sourcePrefix = "";

test.beforeAll(async ({}, testInfo) => {
  sourcePrefix = `e2e-realtime-${testInfo.project.name}-r${testInfo.repeatEachIndex}-`;
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

test.afterAll(async () => {
  // Picks hold places with on delete restrict, so the Sessions go first.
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

test("the lobby and Reveal follow the group live, and an honest connection state shows when the socket drops", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  // Pixel 7 and desktop run in parallel: each gets its own end of BGC (about 2 km apart,
  // beyond Malapit), so one project's Pick can never land on the other's places.
  const lng = testInfo.project.name.startsWith("mobile") ? 121.0365 : 121.0545;
  const lat = 14.5465;
  await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  const { error: placesError } = await service.from("places").insert(Array.from({ length: 4 }, (_, index) => ({
    source: "overture",
    source_id: `${sourcePrefix}${index}`,
    name: `Live Kainan ${testInfo.project.name} ${index + 1}`,
    geog: `POINT(${lng + index * 0.0001} ${lat + index * 0.0001})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5 - index * 0.1,
    rating_count: 100 - index,
    corpus_area: "bgc",
  })));
  expect(placesError).toBeNull();

  const hostContext = await browser.newContext(testInfo.project.use as never);
  const joinerContext = await browser.newContext(testInfo.project.use as never);
  const host = await identify(hostContext);
  await identify(joinerContext);

  const created = await hostContext.request.post("/api/sessions", {
    headers: host.headers,
    data: { coordinates: { lat, lng }, area: "bgc", reach: "malapit", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize: 3, displayName: "Ana" },
  });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };
  sessionIds.push(sessionId);
  const shared = await hostContext.request.post(`/api/sessions/${sessionId}/share`, { headers: host.headers });
  const { code } = await shared.json() as { code: string };

  // The Host's socket is real, passed through, and can be dropped on demand.
  const sockets: WebSocketRoute[] = [];
  let blocked = false;
  const hostPage = await hostContext.newPage();
  await hostPage.clock.install();
  await hostPage.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    if (blocked) { void socket.close(); return; }
    sockets.push(socket);
    socket.connectToServer();
  });
  await hostPage.goto(`/sessions/${sessionId}/lobby`);
  // The first load compiles routes under `next dev`, so allow it more than the default.
  await expect(hostPage.getByText("1 of 3 ready")).toBeVisible({ timeout: 20_000 });
  await expect(hostPage.getByTestId("connection-state")).toHaveCount(0);

  // A Joiner joins and submits; the Host's lobby updates with no refocus.
  const joinerPage = await joinerContext.newPage();
  await joinerPage.goto(`/join/${code.toLowerCase()}`);
  await joinerPage.getByLabel("Pangalan mo").fill("Ben");
  await joinerPage.getByRole("button", { name: "Tuloy" }).click();
  await expect(joinerPage.getByText("Tipid Mode", { exact: true })).toBeVisible();
  await expect(hostPage.getByText("Ben", { exact: true })).toBeVisible();
  await expect(hostPage.getByText("Nag-iisip pa")).toBeVisible();

  // The socket drops: reconnecting at once, stale after 30 s.
  blocked = true;
  for (const socket of sockets) void socket.close();
  await expect(hostPage.getByTestId("connection-state")).toHaveAttribute("data-status", "reconnecting");
  await hostPage.clock.fastForward(31_000);
  await expect(hostPage.getByTestId("connection-state")).toHaveAttribute("data-status", "stale");
  await expect(hostPage.getByTestId("connection-state")).toContainText("Huling update");

  // Ben submits while the Host is cut off; the Host's lobby is frozen, not live.
  await joinerPage.getByText("Tipid Mode", { exact: true }).click();
  await joinerPage.getByRole("button", { name: "Ready na ako" }).click();
  await expect(joinerPage.getByText("2 of 3 ready")).toBeVisible();
  await expect(hostPage.getByText("1 of 3 ready")).toBeVisible();

  // The socket returns: the whole state is refetched, nothing replayed.
  blocked = false;
  await expect(async () => {
    await hostPage.clock.fastForward(10_000);
    await expect(hostPage.getByText("2 of 3 ready")).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(hostPage.getByTestId("connection-state")).toHaveCount(0);

  // The Host's Pick moves the Joiner to the Reveal with no refocus.
  const joinerEnrichment: string[] = [];
  joinerPage.on("request", (request) => { if (request.url().includes("/enrichment")) joinerEnrichment.push(request.url()); });
  await hostPage.getByRole("button", { name: "Pick", exact: true }).click();
  await expect(hostPage).toHaveURL(new RegExp(`/sessions/${sessionId}/reveal$`), PICK_NAVIGATION);
  await expect(joinerPage).toHaveURL(new RegExp(`/sessions/${sessionId}/reveal$`), PICK_NAVIGATION);
  await expect(joinerPage.getByText("Pick #1").locator("visible=true")).toBeVisible();
  await expect(joinerPage.getByText("Open in Maps para sa buong detalye ng Kainan.").locator("visible=true")).toBeVisible();

  // A Re-roll follows on the Joiner's screen, which keeps Re-roll locked.
  await expect(hostPage.getByRole("button", { name: "Re-roll" })).toBeEnabled({ timeout: 15_000 });
  await hostPage.getByRole("button", { name: "Re-roll" }).click();
  await expect(hostPage.getByText("Pick #2").locator("visible=true")).toBeVisible();
  await expect(joinerPage.getByText("Pick #2").locator("visible=true")).toBeVisible();
  await expect(joinerPage.getByRole("button", { name: /Re-roll/ })).toBeDisabled();
  expect(joinerEnrichment).toEqual([]);

  await hostContext.close();
  await joinerContext.close();
});

test("a socket that never connects stays quiet at first, then says reconnecting, then stale", async ({ browser }, testInfo) => {
  test.setTimeout(60_000);
  const hostContext = await browser.newContext(testInfo.project.use as never);
  const host = await identify(hostContext);
  const created = await hostContext.request.post("/api/sessions", {
    headers: host.headers,
    data: { coordinates: { lat: 14.5465, lng: 121.0365 }, area: "bgc", reach: "malapit", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize: 3, displayName: "Ana" },
  });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };
  sessionIds.push(sessionId);

  const page = await hostContext.newPage();
  await page.clock.install();
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => { void socket.close(); });
  await page.goto(`/sessions/${sessionId}/lobby`);
  await expect(page.getByText("1 of 3 ready")).toBeVisible({ timeout: 20_000 });
  // A cold load that has not yet connected is not an alarm.
  await expect(page.getByTestId("connection-state")).toHaveCount(0);

  await page.clock.fastForward(4_000);
  await expect(page.getByTestId("connection-state")).toHaveAttribute("data-status", "reconnecting");
  await page.clock.fastForward(30_000);
  await expect(page.getByTestId("connection-state")).toHaveAttribute("data-status", "stale");
  await hostContext.close();
});
