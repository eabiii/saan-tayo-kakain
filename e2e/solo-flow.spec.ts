import { expect, test, type Page } from "@playwright/test";

const places = Array.from({ length: 5 }, (_, rank) => ({
  sessionId: "session-1",
  rank,
  alreadyTriedCount: rank === 0 ? 1 : 0,
  canReroll: rank < 4,
  viewerIsHost: true,
  place: {
    id: `place-${rank}`,
    googlePlaceId: null,
    status: "live",
    submittedBy: null,
    name: `Kainan ${rank + 1}`,
    lat: 14.5465,
    lng: 121.0455,
    distanceM: 250 + rank * 50,
    cuisines: ["filipino"],
    priceBand: 1,
    rating: null,
    ratingCount: null,
    isFullMeal: true,
    isQuickService: false,
    dietaryConflicts: [],
  },
}));

async function mockApi(page: Page) {
  let rank = 0;
  let enrichmentCalls = 0;
  await page.route("**/api/auth/session", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ accessToken: "memory-only", expiresAt: Math.floor(Date.now() / 1000) + 3600, personId: "person-1" }),
    headers: { "set-cookie": "stk-refresh-token=opaque; HttpOnly; SameSite=Lax; Path=/" },
  }));
  await page.route("**/api/sessions", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ sessionId: "session-1" }) }));
  await page.route("**/api/sessions/session-1/pick", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(places[rank]) }));
  await page.route("**/api/sessions/session-1/enrichment", (route) => {
    enrichmentCalls += 1;
    return route.fulfill({
      status: enrichmentCalls === 1 ? 200 : 409,
      contentType: "application/json",
      body: JSON.stringify(enrichmentCalls === 1
        ? { pick: places[rank], enrichment: null, replacedClosedPick: false }
        : { error: { code: "enrichment-already-attempted", message: "attempted" } }),
    });
  });
  await page.route("**/api/sessions/session-1/reroll", (route) => {
    if (rank >= 4) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "no-more-picks", message: "Iyon na ang huling Pick." } }) });
    rank += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(places[rank]) });
  });
  return { enrichmentCalls: () => enrichmentCalls };
}

test("geolocation, single Mood, preferences, Reveal, reload, and Re-roll exhaustion", async ({ page, context }) => {
  const api = await mockApi(page);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 14.5467, longitude: 121.0457 });
  await page.goto("/kain");
  await page.getByRole("button", { name: "Gamitin ang location ko" }).click();
  await expect(page.getByText("Nahanap ka namin sa BGC.")).toBeVisible();
  await page.getByRole("button", { name: "Tuloy" }).click();

  await page.getByText("Tipid Mode", { exact: true }).click();
  await page.getByText("Masarap Lang", { exact: true }).click();
  await expect(page.locator('input[name="mood"]:checked')).toHaveValue("masarap-lang");
  await page.getByRole("button", { name: "Korean" }).first().click();
  await page.getByRole("button", { name: "Korean" }).last().click();
  await expect(page.getByRole("button", { name: "Korean" }).first()).toHaveAttribute("aria-pressed", "false");

  const decide = page.getByRole("button", { name: "Piliin na!" });
  await expect(decide).toBeDisabled();
  await page.getByLabel("Pangalan mo").fill("Ana");
  await decide.click();
  await expect(page.getByRole("heading", { name: "Dito na tayo!" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Kainan 1", exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });

  await page.reload();
  await expect(page.getByRole("heading", { name: "Kainan 1", exact: true })).toBeVisible();
  expect(api.enrichmentCalls()).toBe(2);
  for (let pick = 2; pick <= 5; pick += 1) {
    await page.getByRole("button", { name: "Re-roll", exact: true }).click();
    await expect(page.getByRole("heading", { name: `Kainan ${pick}`, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Wala nang Re-roll" })).toBeDisabled();
  expect(api.enrichmentCalls()).toBe(2);
});

test("a pick without the Host flag fails closed: no enrichment, no Re-roll", async ({ page }) => {
  const api = await mockApi(page);
  await page.route("**/api/sessions/session-1/pick", (route) => {
    const withoutFlag: Record<string, unknown> = { ...places[0] };
    delete withoutFlag.viewerIsHost;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(withoutFlag) });
  });
  await page.goto("/sessions/session-1/reveal");
  await expect(page.getByRole("heading", { name: "Kainan 1", exact: true })).toBeVisible();
  await expect(page.getByText("Host lang ang puwedeng mag-Re-roll.").locator("visible=true")).toBeVisible();
  await expect(page.getByRole("button", { name: "Re-roll", exact: true }).locator("visible=true")).toBeDisabled();
  expect(api.enrichmentCalls()).toBe(0);
});

test("permission denial keeps manual areas usable", async ({ page }) => {
  await mockApi(page);
  await page.goto("/kain");
  await page.getByRole("button", { name: "Gamitin ang location ko" }).click();
  await expect(page.getByText("Okay lang—pili ka lang ng area sa ibaba.")).toBeVisible();
  await page.getByRole("button", { name: "Kapitolyo" }).click();
  await expect(page.getByRole("button", { name: "Tuloy" })).toBeEnabled();
});

test("location priority, navigation, and decision actions respond by viewport", async ({ page }, testInfo) => {
  await mockApi(page);
  await page.goto("/kain");

  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link")).toHaveText(["Kain", "History", "Profile"]);
  await expect(page.getByRole("link", { name: "Kain", exact: true })).toHaveAttribute("aria-current", "page");

  const locateBox = await page.getByRole("button", { name: "Gamitin ang location ko" }).boundingBox();
  const areaBox = await page.getByRole("button", { name: "BGC" }).boundingBox();
  expect(locateBox).not.toBeNull();
  expect(areaBox).not.toBeNull();
  if (testInfo.project.name === "desktop-chromium") {
    expect(areaBox!.y).toBeLessThan(locateBox!.y);
  } else {
    expect(locateBox!.y).toBeLessThan(areaBox!.y);
  }

  await page.getByRole("button", { name: "BGC" }).click();
  const actionBar = page.getByRole("button", { name: "Tuloy" }).locator("..");
  await expect(actionBar).toHaveCSS("position", testInfo.project.name === "desktop-chromium" ? "static" : "fixed");
});

test("reduced motion lands directly on the Reveal", async ({ page }) => {
  await mockApi(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/sessions/session-1/reveal");
  await expect(page.getByRole("heading", { name: "Dito na tayo!" })).toBeVisible();
  await expect(page.locator("[aria-hidden].pointer-events-none")).toHaveCount(0);
});

test("a Person who already has a name is not asked again, even alone", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/auth/session", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ accessToken: "memory-only", expiresAt: Math.floor(Date.now() / 1000) + 3600, personId: "person-1", displayName: "Ana" }),
    headers: { "set-cookie": "stk-refresh-token=opaque; HttpOnly; SameSite=Lax; Path=/" },
  }));
  await page.goto("/kain");
  await page.getByRole("button", { name: "BGC" }).click();
  await page.getByRole("button", { name: "Tuloy" }).click();
  await page.getByText("Masarap Lang", { exact: true }).click();
  await expect(page.getByLabel("Pangalan mo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Piliin na!" })).toBeEnabled();
});

test("a Party of 3 asks for a name, then lands on a lobby showing 1 of 3 ready", async ({ page }) => {
  await mockApi(page);
  let created: Record<string, unknown> | null = null;
  await page.route("**/api/sessions", (route) => {
    created = route.request().postDataJSON();
    return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ sessionId: "session-2" }) });
  });
  await page.route("**/api/sessions/session-2/lobby", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sessionId: "session-2", expectedSize: 3, readyCount: 1, viewerIsHost: true, joinCode: null,
      me: { displayName: "Ana", ready: true, mood: "masarap-lang", cuisines: [], avoid: [] },
      participants: [{ key: "k1", displayName: "Ana", ready: true, isHost: true, avatar: { initials: "A", colour: 0 } }],
    }),
  }));

  await page.goto("/kain");
  await page.getByRole("button", { name: "BGC" }).click();
  await expect(page.getByTestId("party-size")).toHaveText("1");
  await page.getByRole("button", { name: "Dagdagan ang Party" }).click();
  await page.getByRole("button", { name: "Dagdagan ang Party" }).click();
  await expect(page.getByTestId("party-size")).toHaveText("3");
  await page.getByRole("button", { name: "Tuloy" }).click();

  await page.getByText("Masarap Lang", { exact: true }).click();
  const open = page.getByRole("button", { name: "Buksan ang lobby" });
  await expect(open).toBeDisabled();
  await page.getByLabel("Pangalan mo").fill("Ana");
  await expect(open).toBeEnabled();
  await open.click();

  await expect(page).toHaveURL(/\/sessions\/session-2\/lobby$/);
  await expect(page.getByText("1 of 3 ready")).toBeVisible();
  await expect(page.getByText("Ana", { exact: true })).toBeVisible();
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  expect(created).toMatchObject({ partySize: 3, displayName: "Ana", mood: "masarap-lang" });
});

test("the Host taps Share once and sees the Join Code with a copyable link", async ({ page, context }) => {
  await mockApi(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let shareCalls = 0;
  await page.route("**/api/sessions/session-2/lobby", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sessionId: "session-2", expectedSize: 3, readyCount: 1, viewerIsHost: true, joinCode: null,
      me: { displayName: "Ana", ready: true, mood: "masarap-lang", cuisines: [], avoid: [] },
      participants: [{ key: "k1", displayName: "Ana", ready: true, isHost: true, avatar: { initials: "A", colour: 0 } }],
    }),
  }));
  await page.route("**/api/sessions/session-2/share", (route) => {
    shareCalls += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: "AB3D9Z", path: "/join/AB3D9Z" }) });
  });

  await page.goto("/sessions/session-2/lobby");
  const share = page.getByRole("button", { name: "I-share ang Session" });
  await expect(share).toBeVisible();
  expect((await share.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await share.click();

  await expect(page.getByText("Join Code", { exact: true })).toBeVisible();
  await expect(page.getByTestId("join-code")).toHaveText("AB3D9Z");
  await expect(page.getByTestId("join-link")).toHaveText(/\/join\/AB3D9Z$/);
  expect(shareCalls).toBe(1);

  const copy = page.getByRole("button", { name: "Kopyahin ang link" });
  expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await copy.click();
  await expect(page.getByRole("button", { name: "Nakopya na" })).toBeVisible();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  expect(clipboard).toMatch(/\/join\/AB3D9Z$/);
});
