import { describe, expect, it } from "vitest";
import { apiError } from "./responses";

describe("API error mapping", () => {
  it.each([
    ["unauthorized", 401], ["forbidden", 403], ["not-found", 404],
    ["no-more-picks", 409], ["unsupported-area", 422], ["no-candidates", 422],
  ] as const)("maps %s to %s", (code, status) => {
    expect(apiError(code, "message").status).toBe(status);
  });
});
