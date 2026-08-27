import { describe, expect, it } from "vitest";
import { CUISINES, MOODS, REACH } from "./types";

describe("domain vocabulary", () => {
  it("has six moods", () => {
    expect(MOODS).toHaveLength(6);
  });

  it("has a closed set of eight cuisines", () => {
    expect(CUISINES).toHaveLength(8);
  });

  it("expresses Reach as three named distances", () => {
    expect(REACH).toEqual({ lakad: 500, malapit: 1500, sakay: 5000 });
  });
});
