import { describe, expect, it } from "vitest";
import type { Participant, Place } from "../types";
import { rankPlaces } from "./score";

function place(overrides: Partial<Place> = {}): Place {
  return {
    id: "place-a",
    googlePlaceId: null,
    status: "live",
    submittedBy: null,
    name: "Kainan",
    lat: 14.56,
    lng: 121.03,
    distanceM: 200,
    cuisines: ["filipino"],
    priceBand: 2,
    rating: 4,
    ratingCount: 100,
    isFullMeal: true,
    isQuickService: true,
    dietaryConflicts: [],
    ...overrides,
  };
}

function participant(overrides: Partial<Participant> = {}): Participant {
  return {
    person: { id: "person-a", displayName: null, dietary: [] },
    mood: "masarap-lang",
    cuisines: [],
    avoid: [],
    visitedPlaceIds: new Set(),
    lovedPlaceIds: new Set(),
    ...overrides,
  };
}

describe("deterministic selection", () => {
  it("uses argmax and stable tie breakers", () => {
    const ranked = rankPlaces([
      place({ id: "far", distanceM: 900 }),
      place({ id: "near-b", distanceM: 100 }),
      place({ id: "near-a", distanceM: 100 }),
    ], [participant()]);

    expect(ranked.map(({ place: rankedPlace }) => rankedPlace.id))
      .toEqual(["near-a", "near-b", "far"]);
  });

  it("evaluates Dietary before summed Participant scores", () => {
    const excluded = place({ id: "excluded", rating: 5, dietaryConflicts: ["no-pork"] });
    const allowed = place({ id: "allowed", rating: 1 });
    const party = [
      participant({ person: { id: "restricted", displayName: null, dietary: ["no-pork"] } }),
      ...Array.from({ length: 4 }, (_, index) => participant({
        person: { id: `person-${index}`, displayName: null, dietary: [] },
        cuisines: ["filipino"],
      })),
    ];

    expect(rankPlaces([excluded, allowed], party).map(({ place }) => place.id))
      .toEqual(["allowed"]);
  });

  it("keeps Avoid soft and scores once per Participant", () => {
    const ranked = rankPlaces([place()], [
      participant({ person: { id: "avoids", displayName: null, dietary: [] }, avoid: ["filipino"] }),
      participant({ person: { id: "likes", displayName: null, dietary: [] }, cuisines: ["filipino"] }),
    ]);

    expect(ranked).toHaveLength(1);
    expect(ranked[0].participantScores).toHaveLength(2);
    expect(ranked[0].participantScores[0].avoid).toBeLessThan(0);
  });

  it.each([
    ["tipid", place({ priceBand: 4 })],
    ["gutom-na-gutom", place({ isFullMeal: false })],
    ["masarap-lang", place({ rating: 5 })],
    ["something-new", place()],
    ["mabilis-lang", place({ isQuickService: false, distanceM: 800 })],
    ["comfort-food", place({ id: "loved" })],
  ] as const)("applies the %s Mood inside one contribution", (mood, candidate) => {
    const scored = rankPlaces([candidate], [participant({
      mood,
      lovedPlaceIds: new Set(["loved"]),
    })])[0].participantScores[0];

    expect(scored.mood).not.toBeNaN();
    if (mood === "tipid" || mood === "gutom-na-gutom" || mood === "mabilis-lang") {
      expect(scored.mood).toBeLessThan(0);
    } else {
      expect(scored.mood).toBeGreaterThan(0);
    }
  });

  it("can rank substantially more than 20 Sakay candidates before persisting five", () => {
    const candidates = Array.from({ length: 75 }, (_, index) => place({
      id: `place-${index.toString().padStart(2, "0")}`,
      distanceM: 50 + index * 60,
    }));

    expect(candidates.filter(({ distanceM }) => distanceM <= 5000).length)
      .toBeGreaterThan(20);
    expect(rankPlaces(candidates, [participant()])).toHaveLength(5);
  });

  it("keeps a usable pool after realistic Avoid and Dietary reductions", () => {
    const candidates = Array.from({ length: 60 }, (_, index) => place({
      id: `candidate-${index}`,
      cuisines: [index % 3 === 0 ? "korean" : "filipino"],
      dietaryConflicts: index % 5 === 0 ? ["no-pork"] : [],
      distanceM: index * 70,
    }));
    const party = [
      participant({
        person: { id: "dietary", displayName: null, dietary: ["no-pork"] },
        avoid: ["korean"],
      }),
      participant({
        person: { id: "friend", displayName: null, dietary: [] },
        cuisines: ["filipino"],
      }),
    ];

    expect(rankPlaces(candidates, party, 60).length).toBeGreaterThan(20);
  });
});
