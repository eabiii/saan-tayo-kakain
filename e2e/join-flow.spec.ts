import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Real local Supabase: real identity, routes, RLS and Realtime. Google enrichment is off
// in the server's environment (ENRICH_WITH_GOOGLE=false), so nothing here reaches Google.

let service: SupabaseClient;

// The Pick route does real scoring work, and parallel workers share one local Supabase, so the
// navigation to the Reveal can outlast the 5 s default. Raised here only, not globally.
const PICK_NAVIGATION = { timeout: 20_000 };

// Poblacion is this spec's area. Every test of every project gets its own corner of it
// (clear of the others' Reach), so one test's Pick can never land on another's places and
// the per-test cleanup never meets a picks_place_id_fkey from a neighbour.
const LATS = [14.56, 14.566, 14.572];
const LNGS = [121.021, 121.027, 121.033];
const TESTS = ["cold-open", "pick-confirm", "pick-now", "dead-ends"];

function cornerFor(projectName: string, testName: string) {
  const slot = (projectName.startsWith("mobile") ? 0 : TESTS.length) + TESTS.indexOf(testName);
  return { lat: LATS[slot % 3], lng: LNGS[Math.floor(slot / 3)] };
}

interface World {
  corner: { lat: number; lng: number };
  sourcePrefix: string;
  personIds: string[];
  sessionIds: string[];
  hostContext: BrowserContext;
  joinerContext: BrowserContext;
  host: { headers: Record<string, string> };
  joiner: { headers: Record<string, string> };
}

async function identify(context: BrowserContext, world: Pick<World, "personIds">) {
  const response = await context.request.post("/api/auth/session");
  expect(response.status()).toBe(200);
  const identity = await response.json() as { accessToken: string; personId: string };
  world.personIds.push(identity.personId);
  return { headers: { Authorization: `Bearer ${identity.accessToken}` } };
}

async function setUp(browser: Parameters<Parameters<typeof test>[2]>[0]["browser"], testInfo: { project: { name: string; use: unknown }; repeatEachIndex: number }, testName: string): Promise<World> {
  const corner = cornerFor(testInfo.project.name, testName);
  const sourcePrefix = `e2e-join-${testInfo.project.name}-${testName}-r${testInfo.repeatEachIndex}-`;
  const world = { corner, sourcePrefix, personIds: [] as string[], sessionIds: [] as string[] } as World;
  await service.from("places").delete().like("source_id", `${sourcePrefix}%`);
  const { error } = await service.from("places").insert(Array.from({ length: 4 }, (_, index) => ({
    source: "overture",
    source_id: `${sourcePrefix}${index}`,
    name: `Join Kainan ${testInfo.project.name} ${testName} ${index + 1}`,
    geog: `POINT(${corner.lng + index * 0.0001} ${corner.lat + index * 0.0001})`,
    cuisines: ["filipino"],
    price_band: 1,
    rating: 4.5 - index * 0.1,
    rating_count: 100 - index,
    corpus_area: "poblacion",
  })));
  expect(error).toBeNull();
  world.hostContext = await browser.newContext(testInfo.project.use as never);
  world.joinerContext = await browser.newContext(testInfo.project.use as never);
  world.host = await identify(world.hostContext, world);
  world.joiner = await identify(world.joinerContext, world);
  return world;
}

async function tearDown(world: World | undefined) {
  if (!world) return;
  await world.hostContext.close();
  await world.joinerContext.close();
  // Picks hold places with on delete restrict: Sessions first, then people, then places.
  if (world.sessionIds.length) await service.from("sessions").delete().in("id", world.sessionIds);
  for (const personId of world.personIds) await service.auth.admin.deleteUser(personId);
  // Concurrent --repeat-each runs share this corner (Poblacion's bounds leave no room to move it),
  // so a neighbour's Pick can briefly hold one of these places (picks_place_id_fkey, on delete
  // restrict). Its own tear-down removes that Session within moments: retry rather than fail.
  await expect(async () => {
    const { error } = await service.from("places").delete().like("source_id", `${world.sourcePrefix}%`);
    if (error) throw error;
  }).toPass({ timeout: 15_000 });
}

async function startShared(world: World, partySize: number) {
  const created = await world.hostContext.request.post("/api/sessions", {
    headers: world.host.headers,
    data: { coordinates: world.corner, area: "poblacion", reach: "lakad", mood: "masarap-lang", cuisines: ["filipino"], avoid: [], partySize, displayName: "Ana" },
  });
  expect(created.status()).toBe(201);
  const { sessionId } = await created.json() as { sessionId: string };
  world.sessionIds.push(sessionId);
  const shared = await world.hostContext.request.post(`/api/sessions/${sessionId}/share`, { headers: world.host.headers });
  const { code } = await shared.json() as { code: string };
  return { sessionId, code };
}

async function joinAndSubmit(context: BrowserContext, headers: Record<string, string>, code: string, sessionId: string, displayName: string) {
  const joined = await context.request.post(`/api/join/${code}`, { headers, data: { displayName } });
  expect(joined.status()).toBe(200);
  const submitted = await context.request.post(`/api/sessions/${sessionId}/submit`, { headers, data: { mood: "tipid", cuisines: [], avoid: [] } });
  expect(submitted.status()).toBe(200);
}

test.beforeAll(() => {
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

let world: World | undefined;
test.afterEach(async () => { await tearDown(world); world = undefined; });

// Someone who is not yet in the Session is asked for a name before the code is tried.
async function coldOpen(page: Page, code: string) {
  await page.goto(`/join/${code}`);
  await page.getByLabel("Pangalan mo").fill("Cy");
  await page.getByRole("button", { name: "Tuloy" }).click();
}

function watchEnrichment(page: Page) {
  const calls: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/enrichment")) calls.push(request.url()); });
  return calls;
}

test("a Joiner cold-opens the link and becomes Ready; the Host's lobby shows them", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  world = await setUp(browser, testInfo, "cold-open");
  const { sessionId, code } = await startShared(world, 2);

  const hostPage = await world.hostContext.newPage();
  await hostPage.goto(`/sessions/${sessionId}/lobby`);
  await expect(hostPage.getByText("1 of 2 ready")).toBeVisible({ timeout: 20_000 });
  await expect(hostPage.getByTestId("join-code")).toHaveText(code);

  const joinerPage = await world.joinerContext.newPage();
  await joinerPage.goto(`/join/${code.toLowerCase()}`);
  await expect(joinerPage.getByText("Para makilala ka ng mga kasama mo sa Session.")).toBeVisible();
  await joinerPage.getByLabel("Pangalan mo").fill("Ben");
  await joinerPage.getByRole("button", { name: "Tuloy" }).click();
  await joinerPage.getByText("Tipid Mode", { exact: true }).click();
  await joinerPage.getByRole("button", { name: "Filipino" }).first().click();
  await joinerPage.getByRole("button", { name: "Ready na ako" }).click();

  await expect(joinerPage).toHaveURL(new RegExp(`/sessions/${sessionId}/lobby$`));
  await expect(joinerPage.getByText("2 of 2 ready")).toBeVisible();
  await expect(joinerPage.getByRole("button", { name: "I-share ang Session" })).toHaveCount(0);
  await expect(joinerPage.getByRole("button", { name: "Baguhin ang sagot ko" })).toBeVisible();

  await expect(hostPage.getByText("2 of 2 ready")).toBeVisible();
  await expect(hostPage.getByText("Ben", { exact: true })).toBeVisible();
  await expect(hostPage.getByText("Nag-iisip pa")).toHaveCount(0);
  // Each Participant shows an initials avatar.
  await expect(hostPage.getByTestId("avatar")).toHaveCount(2);
  await expect(hostPage.getByTestId("avatar").filter({ hasText: "B" })).toBeVisible();
});

test("the Host picks with a confirm while someone is deciding; the Joiner reaches the same Pick with Re-roll locked", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  world = await setUp(browser, testInfo, "pick-confirm");
  const { sessionId, code } = await startShared(world, 3);
  await joinAndSubmit(world.joinerContext, world.joiner.headers, code, sessionId, "Ben");
  // A third Participant has joined but not submitted: still deciding.
  const deciderContext = await browser.newContext(testInfo.project.use as never);
  const decider = await identify(deciderContext, world);
  expect((await deciderContext.request.post(`/api/join/${code}`, { headers: decider.headers, data: { displayName: "Cy" } })).status()).toBe(200);

  const joinerPage = await world.joinerContext.newPage();
  const enrichment = watchEnrichment(joinerPage);
  await joinerPage.goto(`/sessions/${sessionId}/lobby`);
  await expect(joinerPage.getByText("2 of 3 ready")).toBeVisible({ timeout: 20_000 });
  await expect(joinerPage.getByRole("button", { name: /^Pick/ })).toHaveCount(0);

  const hostPage = await world.hostContext.newPage();
  await hostPage.goto(`/sessions/${sessionId}/lobby`);
  await hostPage.getByRole("button", { name: "Pick", exact: true }).click();
  await expect(hostPage.getByText("1 pa ang nag-iisip. Pick na?")).toBeVisible({ timeout: 20_000 });
  await expect(hostPage).toHaveURL(new RegExp(`/sessions/${sessionId}/lobby$`));
  await hostPage.getByRole("button", { name: "Pick na" }).click();
  await expect(hostPage).toHaveURL(new RegExp(`/sessions/${sessionId}/reveal$`), PICK_NAVIGATION);

  await expect(joinerPage).toHaveURL(new RegExp(`/sessions/${sessionId}/reveal$`), PICK_NAVIGATION);
  await expect(joinerPage.getByText("Pick #1").locator("visible=true")).toBeVisible();
  await expect(joinerPage.getByText("Open in Maps para sa buong detalye ng Kainan.").locator("visible=true")).toBeVisible();
  await expect(joinerPage.getByText("Corpus details lang muna")).toHaveCount(0);
  await expect(joinerPage.getByRole("button", { name: /Re-roll/ })).toBeDisabled();
  await expect(joinerPage.getByText("Host lang ang puwedeng mag-Re-roll").locator("visible=true")).toBeVisible();
  expect(enrichment).toEqual([]);
  await deciderContext.close();
});

test("when everyone is Ready the Host's Pick happens immediately", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  world = await setUp(browser, testInfo, "pick-now");
  const { sessionId, code } = await startShared(world, 2);
  await joinAndSubmit(world.joinerContext, world.joiner.headers, code, sessionId, "Ben");

  const hostPage = await world.hostContext.newPage();
  await hostPage.goto(`/sessions/${sessionId}/lobby`);
  await expect(hostPage.getByText("2 of 2 ready")).toBeVisible({ timeout: 20_000 });
  await hostPage.getByRole("button", { name: "Pick", exact: true }).click();
  await expect(hostPage).toHaveURL(new RegExp(`/sessions/${sessionId}/reveal$`), PICK_NAVIGATION);
  await expect(hostPage.getByText("pa ang nag-iisip")).toHaveCount(0);
});

test("an unknown code, an expired link and a late arrival each reach their own dead end", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  world = await setUp(browser, testInfo, "dead-ends");
  const page = await world.joinerContext.newPage();
  const enrichment = watchEnrichment(page);

  await coldOpen(page, "ZZZZZZ");
  await expect(page.getByText("Walang Session sa code na ito.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Join Code")).toBeVisible();

  const expired = await startShared(world, 2);
  await service.from("sessions").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.sessionId);
  await coldOpen(page, expired.code);
  await expect(page.getByRole("heading", { name: "Tapos na ang session na 'to" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Magsimula ng bagong Session" }).click();
  await expect(page).toHaveURL(/\/kain\?area=poblacion&reach=lakad$/);
  await expect(page.getByRole("button", { name: "Poblacion" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("radio", { name: /Lakad/ })).toBeChecked();

  // A late arrival: the Session was picked before they opened the link.
  const live = await startShared(world, 2);
  const picked = await world.hostContext.request.post(`/api/sessions/${live.sessionId}/pick`, { headers: world.host.headers });
  expect(picked.status()).toBe(200);
  await coldOpen(page, live.code);
  await expect(page.getByRole("heading", { name: "Dito na tayo!" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Join Kainan .* dead-ends \d/).first()).toBeVisible();
  await expect(page.getByText("Nahuli ka sa usapan")).toBeVisible();
  await expect(page.getByRole("button", { name: /Re-roll/ })).toHaveCount(0);
  expect(enrichment).toEqual([]);
});
