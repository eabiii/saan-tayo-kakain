import { describe, expect, it } from "vitest";
import { waitForReady } from "./wait-for-ready";

const noSleep = async () => {};

describe("waitForReady", () => {
  it("keeps probing a service that is still starting until it answers", async () => {
    let calls = 0;
    await waitForReady([{ name: "PostgREST", probe: async () => ++calls >= 3 }], { timeoutMs: 1000, intervalMs: 1, sleep: noSleep });
    expect(calls).toBe(3);
  });

  it("treats a probe that throws as not ready yet", async () => {
    let calls = 0;
    await waitForReady([{ name: "Realtime", probe: async () => { if (++calls < 2) throw new Error("ECONNREFUSED"); return true; } }], { timeoutMs: 1000, intervalMs: 1, sleep: noSleep });
    expect(calls).toBe(2);
  });

  it("names the services that never became ready", async () => {
    let now = 0;
    await expect(waitForReady(
      [{ name: "PostgREST", probe: async () => true }, { name: "Realtime", probe: async () => false }],
      { timeoutMs: 50, intervalMs: 10, sleep: async (ms) => { now += ms; }, now: () => now },
    )).rejects.toThrow("Realtime");
  });
});
