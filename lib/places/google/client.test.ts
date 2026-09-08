import { describe, expect, it, vi } from "vitest";
import type { Place } from "@/lib/domain/types";
import { enrichPickWithGoogle } from "./client";

vi.mock("server-only", () => ({}));

const PICK: Place = {
  id: "corpus-id",
  googlePlaceId: null,
  status: "live",
  submittedBy: null,
  name: "Tita Nena's Carinderia",
  lat: 14.566,
  lng: 121.03,
  distanceM: 100,
  cuisines: ["filipino"],
  priceBand: 1,
  rating: null,
  ratingCount: null,
  isFullMeal: true,
  isQuickService: false,
  dietaryConflicts: [],
};

function response(places: unknown) {
  return Promise.resolve(new Response(JSON.stringify(places), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  }));
}

describe("Pick-only Google enrichment", () => {
  it("allows a provider branch suffix while still validating the name", async () => {
    const fetch = vi.fn(() => response({ places: [{
      id: "branch-id",
      displayName: { text: "Tita Nena Carinderia - BGC" },
      location: { latitude: 14.5661, longitude: 121.0301 },
    }] }));

    await expect(enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
    })).resolves.toMatchObject({ kind: "google" });
  });

  it("accepts a nearby branch when its name replaces Corpus descriptors", async () => {
    const fetch = vi.fn(() => response({ places: [{
      id: "nearby-branch-id",
      displayName: { text: "Luntian - Central Park" },
      location: { latitude: 14.56615, longitude: 121.03008 },
    }] }));

    await expect(enrichPickWithGoogle({
      ...PICK,
      name: "Luntian Comfort Filipino",
    }, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
    })).resolves.toMatchObject({ kind: "google" });
  });

  it("does not treat a generic nearby descriptor as a brand match", async () => {
    const fetch = vi.fn(() => response({ places: [{
      id: "different-cafe-id",
      displayName: { text: "Cafe Central" },
      location: { latitude: PICK.lat, longitude: PICK.lng },
    }] }));

    await expect(enrichPickWithGoogle({
      ...PICK,
      name: "Cafe Manila",
    }, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
    })).resolves.toMatchObject({ kind: "corpus-only", reason: "no-match" });
  });

  it("resolves an unknown Pick, remembers only its Google ID, and reports cost", async () => {
    const rememberGooglePlaceId = vi.fn();
    const observe = vi.fn();
    const fetch = vi.fn(() => response({ places: [{
      id: "google-id",
      displayName: { text: "Tita Nena's Carinderia" },
      location: { latitude: 14.5661, longitude: 121.0301 },
      rating: 4.4,
    }] }));

    const enrichedPick = await enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
      rememberGooglePlaceId,
      observe,
    });

    expect(enrichedPick.kind).toBe("google");
    expect(rememberGooglePlaceId).toHaveBeenCalledWith("corpus-id", "google-id");
    expect(rememberGooglePlaceId).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({
      requestKind: "text-search",
      sku: "text-search-enterprise",
      estimatedUsd: 0.035,
      outcome: "enriched",
      persistence: "remembered",
    }));
  });

  it("uses Details when the permitted Google ID is already known", async () => {
    const fetch = vi.fn(() => response({
      id: "known-id",
      displayName: { text: PICK.name },
    }));
    const observe = vi.fn();

    await enrichPickWithGoogle({ ...PICK, googlePlaceId: "known-id" }, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
      observe,
    });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/places/known-id"),
      expect.any(Object),
    );
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({
      requestKind: "place-details",
      estimatedUsd: 0.02,
    }));
  });

  it("maps the current Google Maps place link and opening status", async () => {
    const fetch = vi.fn(() => response({
      id: "known-id",
      displayName: { text: PICK.name },
      currentOpeningHours: { openNow: true },
      googleMapsLinks: { placeUri: "https://maps.google.com/example" },
    }));

    const enriched = await enrichPickWithGoogle({ ...PICK, googlePlaceId: "known-id" }, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
    });

    expect(enriched).toMatchObject({
      kind: "google",
      google: { currentOpeningHours: { openNow: true }, googleMapsUri: "https://maps.google.com/example" },
    });
  });

  it("falls back to a Corpus-only Reveal for an ambiguous match", async () => {
    const rememberGooglePlaceId = vi.fn();
    const fetch = vi.fn(() => response({ places: [
      {
        id: "branch-a",
        displayName: { text: PICK.name },
        location: { latitude: 14.56605, longitude: 121.03005 },
      },
      {
        id: "branch-b",
        displayName: { text: PICK.name },
        location: { latitude: 14.56606, longitude: 121.03006 },
      },
    ] }));

    const enrichedPick = await enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
      rememberGooglePlaceId,
    });

    expect(enrichedPick).toMatchObject({ kind: "corpus-only", reason: "ambiguous" });
    expect(rememberGooglePlaceId).not.toHaveBeenCalled();
  });

  it("does not lose a valid Reveal when remembering the Google ID fails", async () => {
    const observe = vi.fn();
    const fetch = vi.fn(() => response({ places: [{
      id: "google-id",
      displayName: { text: PICK.name },
      location: { latitude: PICK.lat, longitude: PICK.lng },
    }] }));

    const enrichedPick = await enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
      rememberGooglePlaceId: vi.fn().mockRejectedValue(new Error("database unavailable")),
      observe,
    });

    expect(enrichedPick.kind).toBe("google");
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({
      outcome: "enriched",
      persistence: "failed",
    }));
  });

  it("falls back when name or distance validation finds no match", async () => {
    const fetch = vi.fn(() => response({ places: [{
      id: "wrong-id",
      displayName: { text: "Unrelated Hardware" },
      location: { latitude: PICK.lat + 0.1, longitude: PICK.lng },
    }] }));

    await expect(enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      fetch,
    })).resolves.toMatchObject({ kind: "corpus-only", reason: "no-match" });
  });

  it("does not call Google when the kill switch is off", async () => {
    const fetch = vi.fn();
    const enrichedPick = await enrichPickWithGoogle(PICK, {
      apiKey: "secret",
      sessionId: "session-id",
      enabled: false,
      fetch,
    });

    expect(enrichedPick).toMatchObject({ kind: "corpus-only", reason: "disabled" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
