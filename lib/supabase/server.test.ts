import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthUnknownError } from "@supabase/supabase-js";
import { authRejected, supabaseServerUrl } from "@/lib/supabase/server";

const PUBLIC_URL = "http://public.supabase.test";
const PROXY_URL = "http://127.0.0.1:3102";

describe("supabaseServerUrl", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PUBLIC_URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the public URL when no proxy is set", () => {
    vi.stubEnv("SUPABASE_PROXY_URL", undefined);
    expect(supabaseServerUrl()).toBe(PUBLIC_URL);
  });

  it("treats an empty proxy URL as unset", () => {
    vi.stubEnv("SUPABASE_PROXY_URL", "  ");
    expect(supabaseServerUrl()).toBe(PUBLIC_URL);
  });

  it("uses the proxy outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SUPABASE_PROXY_URL", PROXY_URL);
    expect(supabaseServerUrl()).toBe(PROXY_URL);
  });

  it("refuses the proxy in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_PROXY_URL", PROXY_URL);
    expect(() => supabaseServerUrl()).toThrow(/test-only/);
  });
});

describe("authRejected", () => {
  it.each([
    ["an invalid refresh token", new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found")],
    ["a bad access token", new AuthApiError("invalid JWT", 403, "bad_jwt")],
    ["a session Auth no longer has", new AuthSessionMissingError()],
  ])("treats %s as a refusal", (_, error) => {
    expect(authRejected(error)).toBe(true);
  });

  it.each([
    ["a gateway error", new AuthRetryableFetchError("Bad Gateway", 502)],
    ["a network failure", new AuthRetryableFetchError("fetch failed", 0)],
    ["rate limiting", new AuthApiError("Too many requests", 429, "over_request_rate_limit")],
    ["an unparseable reply", new AuthUnknownError("Unexpected end of JSON input", null)],
    ["a plain error", new Error("boom")],
  ])("treats %s as transient", (_, error) => {
    expect(authRejected(error)).toBe(false);
  });
});
