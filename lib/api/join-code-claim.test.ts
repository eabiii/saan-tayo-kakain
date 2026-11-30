import { describe, expect, it } from "vitest";
import { claimJoinCode, type ClaimAttempt } from "./join-code-claim";

function scripted(outcomes: ClaimAttempt[]) {
  const tried: string[] = [];
  const codes = ["AAAAAA", "BBBBBB", "CCCCCC", "DDDDDD", "EEEEEE", "FFFFFF"];
  let next = 0;
  return {
    tried,
    generate: () => codes[next++],
    attempt: async (code: string) => {
      tried.push(code);
      return outcomes[tried.length - 1] ?? "collision";
    },
  };
}

describe("claimJoinCode", () => {
  it("retries after a collision and returns the code that was claimed", async () => {
    const run = scripted(["collision", "collision", "claimed"]);
    const result = await claimJoinCode(run.generate, run.attempt, 5);
    expect(result).toEqual({ kind: "claimed", code: "CCCCCC" });
    expect(run.tried).toEqual(["AAAAAA", "BBBBBB", "CCCCCC"]);
  });

  it("gives up after the attempt limit when every code collides", async () => {
    const run = scripted([]);
    const result = await claimJoinCode(run.generate, run.attempt, 5);
    expect(result).toEqual({ kind: "exhausted" });
    expect(run.tried).toHaveLength(5);
  });

  it("stops at once when another Share already set the code", async () => {
    const run = scripted(["taken"]);
    expect(await claimJoinCode(run.generate, run.attempt, 5)).toEqual({ kind: "taken" });
    expect(run.tried).toHaveLength(1);
  });

  it("stops at once on a database error", async () => {
    const run = scripted(["collision", "error"]);
    expect(await claimJoinCode(run.generate, run.attempt, 5)).toEqual({ kind: "error" });
    expect(run.tried).toHaveLength(2);
  });
});
