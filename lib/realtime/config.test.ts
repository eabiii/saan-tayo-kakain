import { describe, expect, it } from "vitest";
import { realtimeEnabled } from "./config";

describe("REALTIME_ENABLED kill switch", () => {
  it("is on unless explicitly set to false", () => {
    expect(realtimeEnabled({})).toBe(true);
    expect(realtimeEnabled({ REALTIME_ENABLED: "true" })).toBe(true);
    expect(realtimeEnabled({ REALTIME_ENABLED: "" })).toBe(true);
  });
  it("is off for false in any case", () => {
    expect(realtimeEnabled({ REALTIME_ENABLED: "false" })).toBe(false);
    expect(realtimeEnabled({ REALTIME_ENABLED: " FALSE " })).toBe(false);
  });
});
