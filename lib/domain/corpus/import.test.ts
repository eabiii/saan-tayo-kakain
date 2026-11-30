import { describe, expect, it } from "vitest";
import { featureToPlace } from "../../../scripts/corpus/import-overture.mjs";

describe("bounded Overture import", () => {
  it("rescues a name-keyed Kainan from an unrelated provider category", () => {
    const row = featureToPlace({
      id: "overture-id",
      geometry: { type: "Point", coordinates: [121.03, 14.56] },
      properties: {
        names: { primary: "EA's Silog Factory" },
        basic_category: "supplier_or_distributor",
      },
    }, "kapitolyo");

    expect(row).toMatchObject({
      source: "overture",
      cuisines: ["filipino"],
      corpus_area: "kapitolyo",
      normalisation_version: 1,
    });
  });

  it("accepts the new Overture taxonomy without using it as a Cuisine", () => {
    const row = featureToPlace({
      id: "new-schema-id",
      geometry: { type: "Point", coordinates: [121.04, 14.57] },
      properties: {
        names: { primary: "Arbitrary Name" },
        taxonomy: { hierarchy: ["food_and_drink", "restaurant"] },
      },
    }, "poblacion");

    expect(row?.cuisines).toEqual([]);
  });

  it("rejects unrelated points", () => {
    expect(featureToPlace({
      id: "shop-id",
      geometry: { type: "Point", coordinates: [121.04, 14.57] },
      properties: { names: { primary: "Generic Hardware" }, basic_category: "hardware_store" },
    }, "bgc")).toBeNull();
  });
});
