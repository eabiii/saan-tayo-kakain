import { afterEach, describe, expect, it, vi } from "vitest";
import { apiError, databaseFailure } from "./responses";

describe("API error mapping", () => {
  it.each([
    ["unauthorized", 401], ["forbidden", 403], ["not-found", 404],
    ["no-more-picks", 409], ["nobody-ready", 409], ["unsupported-area", 422], ["no-candidates", 422],
    ["service-unavailable", 503],
  ] as const)("maps %s to %s", (code, status) => {
    expect(apiError(code, "message").status).toBe(status);
  });
});

describe("database failure mapping", () => {
  afterEach(() => vi.restoreAllMocks());

  it("answers a code-less upstream error (a gateway 502 after a reset) with a retryable 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = databaseFailure("join insert", { code: "", message: "<html>502 Bad Gateway</html>" }, "Hindi ka maisama sa Session ngayon.");
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("service-unavailable");
  });

  it("answers an error with no code field at all, as a thrown fetch failure has, with 503", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(databaseFailure("x", { message: "fetch failed" }, "m").status).toBe(503);
  });

  it("keeps a real Postgres error a 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = databaseFailure("x", { code: "42501", message: "permission denied" }, "m");
    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("internal-error");
  });

  it("logs the label, code and message, and nothing else", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    databaseFailure("join insert", { code: "42501", message: "permission denied", details: "secret row" } as never, "m");
    expect(log).toHaveBeenCalledWith("join insert failed", { code: "42501", message: "permission denied" });
  });
});
