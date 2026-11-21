import { describe, expect, it } from "vitest";
import { AVATAR_COLOUR_COUNT, avatarFor, initialsOf, participantKey } from "./avatar";

describe("initialsOf", () => {
  it("uses the first letter of a one-word name", () => {
    expect(initialsOf("ana")).toBe("A");
  });
  it("uses the first and last word of a multi-word name", () => {
    expect(initialsOf("  Maria  Clara de los Santos ")).toBe("MS");
  });
  it("keeps an emoji whole instead of splitting it", () => {
    expect(initialsOf("🍜 Ben")).toBe("🍜B");
  });
  it("falls back for a missing or blank name", () => {
    expect(initialsOf(null)).toBe("?");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("avatarFor", () => {
  it("is deterministic for the same id and name", () => {
    expect(avatarFor("s-1", "id-1", "Ana")).toEqual(avatarFor("s-1", "id-1", "Ana"));
  });
  it("keeps the colour index inside the palette and stable for a known id", () => {
    const { colour } = avatarFor("s-1", "00000000-0000-0000-0000-000000000001", "Ana");
    expect(colour).toBe(avatarFor("s-1", "00000000-0000-0000-0000-000000000001", "Someone Else").colour);
    expect(Number.isInteger(colour) && colour >= 0 && colour < AVATAR_COLOUR_COUNT).toBe(true);
  });
  it("spreads different ids over more than one colour", () => {
    const colours = new Set(Array.from({ length: 40 }, (_, i) => avatarFor("s-1", `person-${i}`, "X").colour));
    expect(colours.size).toBeGreaterThan(1);
  });
  it("gives the same person a different colour in different Sessions", () => {
    const id = "00000000-0000-0000-0000-000000000001";
    const colours = new Set(Array.from({ length: 12 }, (_, i) => avatarFor(`session-${i}`, id, "Ana").colour));
    expect(colours.size).toBeGreaterThan(1);
  });
  it("never carries the id itself", () => {
    expect(Object.values(avatarFor("s-1", "secret-id", "Ana")).join("|")).not.toContain("secret-id");
  });
});

describe("participantKey", () => {
  it("is stable for one Participant, differs between Participants, and does not contain the id", () => {
    const id = "6f1c2d3e-aaaa-bbbb-cccc-1234567890ab";
    expect(participantKey("session-1", id)).toBe(participantKey("session-1", id));
    expect(participantKey("session-1", id)).not.toBe(participantKey("session-1", "another-person"));
    expect(participantKey("session-1", id)).not.toContain(id);
  });
});
