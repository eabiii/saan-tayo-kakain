import { describe, expect, it } from "vitest";
import { coordinatesForArea, detectSupportedArea, makeSelectionsDisjoint, validateSoloSessionInput } from "./solo";

describe("solo Session input", () => {
  it("detects each supported area and rejects coordinates outside them", () => {
    expect(detectSupportedArea(coordinatesForArea("bgc"))).toBe("bgc");
    expect(detectSupportedArea(coordinatesForArea("poblacion"))).toBe("poblacion");
    expect(detectSupportedArea(coordinatesForArea("kapitolyo"))).toBe("kapitolyo");
    expect(detectSupportedArea({ lat: 14.5995, lng: 120.9842 })).toBeNull();
  });

  it("keeps exact device coordinates within a supported box", () => {
    const coordinates = { lat: 14.551, lng: 121.051 };
    const result = validateSoloSessionInput({
      coordinates, area: "bgc", reach: "malapit", mood: "tipid", cuisines: [], avoid: [],
    });
    expect(result).toMatchObject({ success: true, data: { coordinates } });
  });

  it("rejects mismatched areas, missing Moods, and overlapping selections", () => {
    expect(validateSoloSessionInput({
      coordinates: coordinatesForArea("bgc"), area: "poblacion", reach: "malapit",
      mood: "tipid", cuisines: [], avoid: [],
    })).toMatchObject({ success: false, code: "unsupported-area" });
    expect(validateSoloSessionInput({
      coordinates: coordinatesForArea("bgc"), area: "bgc", reach: "malapit",
      cuisines: [], avoid: [],
    })).toMatchObject({ success: false, code: "invalid-preferences" });
    expect(validateSoloSessionInput({
      coordinates: coordinatesForArea("bgc"), area: "bgc", reach: "malapit",
      mood: "tipid", cuisines: ["korean"], avoid: ["korean"],
    })).toMatchObject({ success: false, code: "invalid-preferences" });
  });

  it("moves a Cuisine between positive and Avoid selections", () => {
    expect(makeSelectionsDisjoint(["korean"], [], "korean", "avoid"))
      .toEqual({ cuisines: [], avoid: ["korean"] });
    expect(makeSelectionsDisjoint([], ["korean"], "korean", "cuisines"))
      .toEqual({ cuisines: ["korean"], avoid: [] });
  });
});
