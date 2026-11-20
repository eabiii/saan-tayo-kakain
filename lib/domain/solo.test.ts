import { describe, expect, it } from "vitest";
import { areaForLabel, coordinatesForArea, detectSupportedArea, makeSelectionsDisjoint, validateSoloSessionInput, validateSubmissionInput } from "./solo";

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

  const base = {
    coordinates: coordinatesForArea("bgc"), area: "bgc", reach: "malapit",
    mood: "tipid", cuisines: [], avoid: [],
  };

  it("takes a Party size of 1 to 10 and defaults to a Party of 1", () => {
    expect(validateSoloSessionInput(base)).toMatchObject({ success: true, data: { partySize: 1 } });
    expect(validateSoloSessionInput({ ...base, partySize: 10, displayName: "Ana" }))
      .toMatchObject({ success: true, data: { partySize: 10, displayName: "Ana" } });
  });

  it("rejects a Party size outside 1 to 10 or not a whole number", () => {
    for (const partySize of [0, 11, -1, 2.5, "3", null]) {
      expect(validateSoloSessionInput({ ...base, partySize })).toMatchObject({ success: false, code: "invalid-preferences" });
    }
  });

  it("trims the display name and treats a blank one as absent", () => {
    expect(validateSoloSessionInput({ ...base, displayName: "  Ana  " }))
      .toMatchObject({ success: true, data: { displayName: "Ana" } });
    const blank = validateSoloSessionInput({ ...base, displayName: "   " });
    expect(blank).toMatchObject({ success: true });
    expect(blank.success && blank.data.displayName).toBeUndefined();
    expect(validateSoloSessionInput({ ...base, displayName: "x".repeat(41) })).toMatchObject({ success: false });
  });
});

describe("Participant submission input", () => {
  it("accepts one Mood with optional Cuisines and Avoids", () => {
    expect(validateSubmissionInput({ mood: "tipid", cuisines: ["korean"], avoid: ["cafe"], displayName: "  Ben " }))
      .toEqual({ success: true, data: { mood: "tipid", cuisines: ["korean"], avoid: ["cafe"], displayName: "Ben" } });
    expect(validateSubmissionInput({ mood: "tipid" }))
      .toMatchObject({ success: true, data: { cuisines: [], avoid: [] } });
  });

  it("rejects a missing Mood, several Moods, unknown Cuisines and overlap", () => {
    for (const bad of [{}, { mood: ["tipid", "masarap-lang"] }, { mood: "tipid", cuisines: ["thai"] }, { mood: "tipid", cuisines: ["cafe"], avoid: ["cafe"] }]) {
      expect(validateSubmissionInput(bad)).toMatchObject({ success: false, code: "invalid-preferences" });
    }
  });
});

describe("areaForLabel", () => {
  it("maps a stored area label back to its supported area", () => {
    expect(areaForLabel("Poblacion")).toBe("poblacion");
    expect(areaForLabel("Nowhere")).toBeNull();
    expect(areaForLabel(null)).toBeNull();
  });
});
