import { describe, expect, it } from "vitest";
import { createJoinCode, normaliseJoinCode } from "./join-code";

describe("Join Code", () => {
  it("creates 6 uppercase Crockford base32 characters", () => {
    for (let i = 0; i < 200; i++) expect(createJoinCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{6}$/);
  });

  it("normalises case and whitespace", () => {
    expect(normaliseJoinCode(" ab3d9z ")).toBe("AB3D9Z");
  });

  it("maps Crockford aliases O to 0 and I or L to 1", () => {
    expect(normaliseJoinCode("oOiIlL")).toBe("001111");
  });

  it("rejects wrong length and characters outside the alphabet", () => {
    expect(normaliseJoinCode("ABCDE")).toBeNull();
    expect(normaliseJoinCode("ABCDEFG")).toBeNull();
    expect(normaliseJoinCode("ABCDU2")).toBeNull();
    expect(normaliseJoinCode("ABC-D2")).toBeNull();
    expect(normaliseJoinCode("")).toBeNull();
  });
});
