import { expect, test, type Page } from "@playwright/test";

const base = {
  sessionId: "session-1",
  status: "open",
  expired: false,
  area: "bgc",
  reach: "malapit",
  expectedSize: 3,
  readyCount: 1,
  participants: [{ key: "p1", displayName: "Ana", ready: true, isHost: true, avatar: { initials: "A", colour: 0 } }],
};

const hostNoCode = { ...base, viewerIsHost: true, joinCode: null, me: { displayName: "Ana", ready: true, mood: "masarap-lang", cuisines: [], avoid: [] } };
const hostWithCode = { ...hostNoCode, joinCode: "ABC234" };
const joiner = { ...base, viewerIsHost: false, joinCode: null, me: { displayName: "Ben", ready: true, mood: "masarap-lang", cuisines: [], avoid: [] } };

async function openLobby(page: Page, lobby: unknown) {
  await page.route("**/api/auth/session", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ accessToken: "memory-only", expiresAt: Math.floor(Date.now() / 1000) + 3600, personId: "person-1" }),
    headers: { "set-cookie": "stk-refresh-token=opaque; HttpOnly; SameSite=Lax; Path=/" },
  }));
  await page.route("**/api/sessions/session-1/lobby", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lobby) }));
  await page.goto("/sessions/session-1/lobby");
}

async function expectThumbZoneOrRightAligned(page: Page, name: string | RegExp, desktop: boolean) {
  const button = page.getByRole("button", { name, exact: typeof name === "string" }).locator("visible=true");
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  if (desktop) {
    // Right-aligned, and no fixed ancestor pinned to the bottom.
    expect(box!.x + box!.width).toBeGreaterThan(viewport.width * 0.6);
    const fixed = await button.evaluate((element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        if (getComputedStyle(node).position === "fixed") return true;
      }
      return false;
    });
    expect(fixed).toBe(false);
  } else {
    expect(box!.y).toBeGreaterThan(viewport.height * (2 / 3));
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  }
}

test("Host without a code: Share sits in the thumb zone on phone, right-aligned on desktop", async ({ page }, testInfo) => {
  await openLobby(page, hostNoCode);
  await expectThumbZoneOrRightAligned(page, "I-share ang Session", testInfo.project.name === "desktop-chromium");
});

test("Host with a code: Pick sits in the thumb zone with the code and link still readable", async ({ page }, testInfo) => {
  await openLobby(page, hostWithCode);
  await expect(page.getByTestId("join-code")).toHaveText("ABC234");
  await expect(page.getByTestId("join-link")).toBeVisible();
  await expectThumbZoneOrRightAligned(page, "Pick", testInfo.project.name === "desktop-chromium");
});

test("Joiner: Baguhin ang sagot ko sits in the thumb zone", async ({ page }, testInfo) => {
  await openLobby(page, joiner);
  await expectThumbZoneOrRightAligned(page, "Baguhin ang sagot ko", testInfo.project.name === "desktop-chromium");
});
