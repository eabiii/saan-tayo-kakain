import { describe, expect, it } from "vitest";
import { normaliseCorpusName } from "./normalise.mjs";

describe("name-keyed Corpus normalisation", () => {
  it("finds local Kainan without consulting provider categories", () => {
    expect(normaliseCorpusName("EA's Silog Factory")).toMatchObject({
      cuisines: ["filipino"],
      isFullMeal: true,
    });
    expect(normaliseCorpusName("Frankie's New York Buffalo Wings").cuisines)
      .toContain("western");
  });

  it("emits only the closed Cuisine taxonomy", () => {
    const normalised = normaliseCorpusName("Korean BBQ, Coffee & Gelato");

    expect(normalised.cuisines).toEqual(["korean", "cafe", "desserts"]);
  });

  it("derives only explicit Dietary conflicts and makes no safety claim", () => {
    expect(normaliseCorpusName("Pork, Crab & Cheese House").dietaryConflicts)
      .toEqual(["no-pork", "no-shellfish", "no-dairy"]);
    expect(normaliseCorpusName("Vegetarian Kitchen").dietaryConflicts).toEqual([]);
  });
});
