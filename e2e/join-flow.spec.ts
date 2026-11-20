import { expect, test, type BrowserContext } from "@playwright/test";

interface Member { displayName: string | null; ready: boolean; isHost: boolean }

// One in-memory Session shared by two browser contexts: the Host's and a Joiner's.
function createSession() {
  const members: Member[] = [{ displayName: "Ana", ready: true, isHost: true }];
  const submissions: Record<string, unknown>[] = [];
  const joins: string[] = [];
  return { members, submissions, joins };
}

async function mockIdentity(context: BrowserContext, personId: string, displayName: string | null) {
  await context.route("**/api/auth/session", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ accessToken: "memory-only", expiresAt: Math.floor(Date.now() / 1000) + 3600, personId, displayName }),
    headers: { "set-cookie": "stk-refresh-token=opaque; HttpOnly; SameSite=Lax; Path=/" },
  }));
}

function lobbyBody(state: ReturnType<typeof createSession>, viewer: "host" | "joiner") {
  const me = viewer === "host" ? state.members[0] : state.members[1];
  return {
    sessionId: "session-3",
    expectedSize: 2,
    readyCount: state.members.filter((member) => member.ready).length,
    viewerIsHost: viewer === "host",
    joinCode: viewer === "host" ? "AB3D9Z" : null,
    me: me ? { displayName: me.displayName, ready: me.ready, mood: me.ready ? "tipid" : null, cuisines: [], avoid: [] } : null,
    participants: state.members,
  };
}

test("a Joiner cold-opens the link and becomes Ready; the Host sees them after refocus", async ({ browser }) => {
  const state = createSession();
  const hostContext = await browser.newContext();
  const joinerContext = await browser.newContext();
  await mockIdentity(hostContext, "person-host", "Ana");
  await mockIdentity(joinerContext, "person-joiner", null);
  await hostContext.route("**/api/sessions/session-3/lobby", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lobbyBody(state, "host")) }));
  await joinerContext.route("**/api/sessions/session-3/lobby", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lobbyBody(state, "joiner")) }));
  await joinerContext.route(/\/api\/join\/ab3d9z$/i, (route) => {
    state.joins.push(route.request().postDataJSON().displayName);
    state.members.push({ displayName: "Ben", ready: false, isHost: false });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sessionId: "session-3" }) });
  });
  await joinerContext.route("**/api/sessions/session-3/submit", (route) => {
    state.submissions.push(route.request().postDataJSON());
    state.members[1].ready = true;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ready: true }) });
  });

  const hostPage = await hostContext.newPage();
  await hostPage.goto("/sessions/session-3/lobby");
  await expect(hostPage.getByText("1 of 2 ready")).toBeVisible();
  // The Host already shared: the code survives a reload.
  await expect(hostPage.getByTestId("join-code")).toHaveText("AB3D9Z");

  const joinerPage = await joinerContext.newPage();
  await joinerPage.goto("/join/ab3d9z");
  await joinerPage.getByLabel("Pangalan mo").fill("Ben");
  await joinerPage.getByRole("button", { name: "Tuloy" }).click();
  await joinerPage.getByText("Tipid Mode", { exact: true }).click();
  await joinerPage.getByRole("button", { name: "Korean" }).first().click();
  await joinerPage.getByRole("button", { name: "Ready na ako" }).click();

  await expect(joinerPage).toHaveURL(/\/sessions\/session-3\/lobby$/);
  await expect(joinerPage.getByText("2 of 2 ready")).toBeVisible();
  await expect(joinerPage.getByRole("button", { name: "I-share ang Session" })).toHaveCount(0);
  await expect(joinerPage.getByRole("button", { name: "Baguhin ang sagot ko" })).toBeVisible();
  expect(state.joins).toEqual(["Ben"]);
  expect(state.submissions).toEqual([{ mood: "tipid", cuisines: ["korean"], avoid: [] }]);

  // The Host's lobby is stale until they come back to the tab.
  await expect(hostPage.getByText("1 of 2 ready")).toBeVisible();
  await hostPage.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(hostPage.getByText("2 of 2 ready")).toBeVisible();
  await expect(hostPage.getByText("Ben", { exact: true })).toBeVisible();
  await expect(hostPage.getByText("Nag-iisip pa")).toHaveCount(0);

  await hostContext.close();
  await joinerContext.close();
});

test("an unknown code and a full Session reach their own dead ends", async ({ page }) => {
  await mockIdentity(page.context(), "person-x", "Cy");
  await page.route("**/api/join/ZZZZZZ", (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "unknown-code", message: "Walang Session sa code na ito." } }) }));
  await page.route("**/api/join/FULL00", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "session-full", message: "Puno na ang Session na ito." } }) }));

  await page.goto("/join/ZZZZZZ");
  await expect(page.getByText("Walang Session sa code na ito.")).toBeVisible();
  await expect(page.getByLabel("Join Code")).toBeVisible();

  await page.goto("/join/FULL00");
  await expect(page.getByText("Puno na", { exact: false }).first()).toBeVisible();
});

test("an expired link offers a new Session in the same area, pre-selected", async ({ page }) => {
  await mockIdentity(page.context(), "person-x", "Cy");
  await page.route("**/api/join/OLD000", (route) => route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ error: { code: "session-expired", message: "Tapos na ang session na 'to." } }) }));
  await page.route("**/api/join/OLD000/late", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ outcome: "expired", area: "poblacion" }) }));

  await page.goto("/join/OLD000");
  await expect(page.getByRole("heading", { name: "Tapos na ang session na 'to" })).toBeVisible();
  await page.getByRole("link", { name: "Magsimula ng bagong Session" }).click();
  await expect(page).toHaveURL(/\/kain\?area=poblacion$/);
  await expect(page.getByRole("button", { name: "Poblacion" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Tuloy" })).toBeEnabled();
});

test("a late arrival sees the Pick read-only with a note, and no enrichment call", async ({ page }) => {
  await mockIdentity(page.context(), "person-x", "Cy");
  let enrichmentCalls = 0;
  await page.route("**/api/sessions/**/enrichment", (route) => { enrichmentCalls += 1; return route.abort(); });
  await page.route("**/api/join/PICKED", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "session-picked", message: "Napili na ang Kainan." } }) }));
  await page.route("**/api/join/PICKED/late", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    outcome: "picked",
    pick: { rank: 0, alreadyTriedCount: 0, canReroll: false, place: { id: "p1", name: "Aling Nena's", distanceM: 420, lat: 14.5465, lng: 121.0455, googlePlaceId: null, cuisines: ["filipino"] } },
  }) }));

  await page.goto("/join/PICKED");
  await expect(page.getByRole("heading", { name: "Dito na tayo!" })).toBeVisible();
  await expect(page.getByText("Aling Nena's")).toBeVisible();
  await expect(page.getByText("Nahuli ka sa usapan")).toBeVisible();
  await expect(page.getByRole("button", { name: /Re-roll/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Open in Maps/ })).toBeVisible();
  expect(enrichmentCalls).toBe(0);
});

const PICK = { sessionId: "session-5", rank: 0, alreadyTriedCount: 0, canReroll: true, place: { id: "p1", name: "Aling Nena's", distanceM: 420, lat: 14.5465, lng: 121.0455, googlePlaceId: null, cuisines: ["filipino"] } };

test("the Host picks with a confirm while someone is deciding; the Joiner reaches the same Pick with Re-roll locked", async ({ browser }) => {
  let picked = false;
  let pickCalls = 0;
  const enrichmentCalls: string[] = [];
  const members = [{ displayName: "Ana", ready: true, isHost: true }, { displayName: "Ben", ready: true, isHost: false }, { displayName: "Cy", ready: false, isHost: false }];
  const lobby = (viewer: "host" | "joiner") => ({
    sessionId: "session-5", expectedSize: 3, status: picked ? "picked" : "open", readyCount: members.filter((member) => member.ready).length,
    viewerIsHost: viewer === "host", joinCode: viewer === "host" ? "AB3D9Z" : null,
    me: { displayName: viewer === "host" ? "Ana" : "Ben", ready: true, mood: "tipid", cuisines: [], avoid: [] }, participants: members,
  });
  const hostContext = await browser.newContext();
  const joinerContext = await browser.newContext();
  await mockIdentity(hostContext, "person-host", "Ana");
  await mockIdentity(joinerContext, "person-joiner", "Ben");
  for (const [context, viewer] of [[hostContext, "host"], [joinerContext, "joiner"]] as const) {
    await context.route("**/api/sessions/session-5/lobby", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lobby(viewer)) }));
    await context.route("**/api/sessions/session-5/pick", (route) => {
      if (route.request().method() === "POST") { pickCalls += 1; picked = true; }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...PICK, viewerIsHost: viewer === "host" }) });
    });
    await context.route("**/api/sessions/session-5/enrichment", (route) => { enrichmentCalls.push(viewer); return route.abort(); });
  }

  const joinerPage = await joinerContext.newPage();
  await joinerPage.goto("/sessions/session-5/lobby");
  await expect(joinerPage.getByText("2 of 3 ready")).toBeVisible();
  await expect(joinerPage.getByRole("button", { name: /^Pick/ })).toHaveCount(0);

  const hostPage = await hostContext.newPage();
  await hostPage.goto("/sessions/session-5/lobby");
  await hostPage.getByRole("button", { name: "Pick" }).click();
  await expect(hostPage.getByText("1 pa ang nag-iisip. Pick na?")).toBeVisible();
  expect(pickCalls).toBe(0);
  await hostPage.getByRole("button", { name: "Pick na" }).click();
  await expect(hostPage).toHaveURL(/\/sessions\/session-5\/reveal$/);
  await expect(hostPage.getByRole("heading", { name: "Dito na tayo!" })).toBeVisible();
  expect(pickCalls).toBe(1);

  await joinerPage.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(joinerPage).toHaveURL(/\/sessions\/session-5\/reveal$/);
  await expect(joinerPage.getByRole("heading", { name: "Aling Nena's" })).toBeVisible();
  await expect(joinerPage.getByRole("button", { name: /Re-roll/ })).toBeDisabled();
  await expect(joinerPage.getByText("Host lang ang puwedeng mag-Re-roll").locator("visible=true")).toBeVisible();
  expect(enrichmentCalls).not.toContain("joiner");

  await hostContext.close();
  await joinerContext.close();
});

test("when everyone is Ready the Host's Pick happens immediately", async ({ page }) => {
  await mockIdentity(page.context(), "person-host", "Ana");
  await page.route("**/api/sessions/session-6/lobby", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
    sessionId: "session-6", expectedSize: 2, status: "open", readyCount: 2, viewerIsHost: true, joinCode: null,
    me: { displayName: "Ana", ready: true, mood: "tipid", cuisines: [], avoid: [] },
    participants: [{ displayName: "Ana", ready: true, isHost: true }, { displayName: "Ben", ready: true, isHost: false }],
  }) }));
  await page.route("**/api/sessions/session-6/pick", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...PICK, sessionId: "session-6", viewerIsHost: true }) }));
  await page.route("**/api/sessions/session-6/enrichment", (route) => route.abort());
  await page.goto("/sessions/session-6/lobby");
  await page.getByRole("button", { name: "Pick" }).click();
  await expect(page).toHaveURL(/\/sessions\/session-6\/reveal$/);
  await expect(page.getByText("pa ang nag-iisip")).toHaveCount(0);
});
