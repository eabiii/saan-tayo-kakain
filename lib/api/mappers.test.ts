import { describe, expect, it } from "vitest";
import { databasePlaceToDomain, persistedPickToView } from "./mappers";

describe("database-to-domain mapping", () => {
  it("normalises nullable and numeric Corpus fields", () => {
    expect(databasePlaceToDomain({
      id: "p", google_place_id: null, name: "Kainan", lat: "14.5", lng: "121.0",
      distance_m: "125.5", cuisines: ["filipino"], price_band: 1,
      rating: "4.2", rating_count: 12, is_full_meal: true,
      is_quick_service: false, dietary_conflicts: [],
    })).toMatchObject({ id: "p", status: "live", distanceM: 125.5, rating: 4.2 });
  });

  it("restores persisted distance and Already Tried count", () => {
    expect(persistedPickToView("s", 1, {
      places: { id: "p", name: "Kainan", lat: 14.5, lng: 121, cuisines: [], is_full_meal: true, is_quick_service: false, dietary_conflicts: [] },
      score_breakdown: { lat: 14.5, lng: 121, distanceM: 250, alreadyTriedCount: 1 },
    }, 3, true)).toMatchObject({ rank: 1, alreadyTriedCount: 1, canReroll: true, viewerIsHost: true, place: { distanceM: 250 } });
  });
});
