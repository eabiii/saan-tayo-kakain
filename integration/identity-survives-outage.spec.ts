import { expect, request as playwrightRequest, test, type APIRequestContext } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// A Person's anonymous identity carries their Visits and Dietary (ADR-0004). A transient Auth
// failure must never replace it: only a refresh token Auth actually rejects earns a new one.
const FAULT_ENDPOINT = `${process.env.FAULT_PROXY_URL ?? "http://127.0.0.1:3102"}/__fault`;
const REFRESH_COOKIE = "stk-refresh-token";

let service: SupabaseClient;
const personIds = new Set<string>();

async function arm(path: string, method: string, status: number) {
  const control = await playwrightRequest.newContext();
  try {
    const response = await control.post(FAULT_ENDPOINT, { data: { path, method, status } });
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

test.beforeAll(() => {
  service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
});

test.afterEach(async () => {
  await disarm();
});

test.afterAll(async () => {
  await disarm();
  for (const personId of personIds) await service.auth.admin.deleteUser(personId);
});

async function bootstrap(context: APIRequestContext) {
  const response = await context.post("/api/auth/session");
  expect(response.status()).toBe(200);
  const identity = await response.json() as { personId: string; accessToken: string };
  personIds.add(identity.personId);
  return identity;
}

async function refreshCookie(context: APIRequestContext) {
  const { cookies } = await context.storageState();
  return cookies.find((cookie) => cookie.name === REFRESH_COOKIE)?.value;
}

for (const status of [502, 500, 429]) {
  test(`a ${status} from Auth on refresh answers 503 and keeps the same identity`, async ({ baseURL }) => {
    // auth-js retries a retryable refresh failure for about 30 s before giving up.
    test.setTimeout(90_000);
    const context = await playwrightRequest.newContext({ baseURL });
    try {
      const first = await bootstrap(context);
      const cookieBefore = await refreshCookie(context);
      expect(cookieBefore).toBeTruthy();

      await arm("/auth/v1/token", "POST", status);
      const during = await context.post("/api/auth/session");
      expect(during.status()).toBe(503);
      expect((await during.json()).error.code).toBe("service-unavailable");
      expect(during.headers()["set-cookie"] ?? "").not.toContain(REFRESH_COOKIE);
      expect(await refreshCookie(context)).toBe(cookieBefore);

      await disarm();
      const after = await bootstrap(context);
      expect(after.personId).toBe(first.personId);
    } finally {
      await context.dispose();
    }
  });
}

test("a refresh token Auth rejects still starts a new identity", async ({ baseURL }) => {
  const context = await playwrightRequest.newContext({
    baseURL,
    storageState: { cookies: [{ name: REFRESH_COOKIE, value: "not-a-real-refresh-token", domain: "localhost", path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] },
  });
  try {
    const identity = await bootstrap(context);
    expect(identity.personId).toBeTruthy();
    expect(await refreshCookie(context)).not.toBe("not-a-real-refresh-token");
  } finally {
    await context.dispose();
  }
});

test("an Auth outage while reading the caller answers 503, not 401", async ({ baseURL }) => {
  const context = await playwrightRequest.newContext({ baseURL });
  try {
    const { accessToken } = await bootstrap(context);
    await arm("/auth/v1/user", "GET", 502);
    const response = await context.post("/api/sessions", {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {},
    });
    expect(response.status()).toBe(503);
    expect((await response.json()).error.code).toBe("service-unavailable");
  } finally {
    await context.dispose();
  }
});

test("an access token Auth rejects still answers 401", async ({ baseURL }) => {
  const context = await playwrightRequest.newContext({ baseURL });
  try {
    const response = await context.post("/api/sessions", {
      headers: { Authorization: "Bearer not-a-real-access-token" },
      data: {},
    });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe("unauthorized");
  } finally {
    await context.dispose();
  }
});
