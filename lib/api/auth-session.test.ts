import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  createAuthClient: vi.fn(),
  createAuthenticatedClient: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("@/lib/supabase/server", () => ({
  createAuthClient: mocks.createAuthClient,
  createAuthenticatedClient: mocks.createAuthenticatedClient,
}));

import { POST } from "@/app/api/auth/session/route";

describe("identity session route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookies.mockResolvedValue({ get: () => ({ value: "old-refresh-token" }) });
    mocks.createAuthClient.mockReturnValue({
      auth: {
        refreshSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: "access-token",
              refresh_token: "rotated-refresh-token",
              expires_at: 2_000_000_000,
              expires_in: 3600,
            },
            user: { id: "10000000-0000-0000-0000-000000000001" },
          },
          error: null,
        }),
        signInAnonymously: vi.fn(),
      },
    });
  });

  it("persists a rotated refresh token when Profile setup fails", async () => {
    mocks.createAuthenticatedClient.mockReturnValue({
      from: () => ({
        upsert: vi.fn().mockResolvedValue({ error: { message: "profile unavailable" } }),
      }),
    });

    const response = await POST();

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toContain("stk-refresh-token=rotated-refresh-token");
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    await expect(response.json()).resolves.toEqual({
      error: { code: "internal-error", message: "Hindi maihanda ang Profile ngayon." },
    });
  });
});
