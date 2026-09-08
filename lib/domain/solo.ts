import {
  CUISINES,
  MOODS,
  REACH,
  SUPPORTED_AREAS,
  type Coordinates,
  type Cuisine,
  type SoloSessionInput,
  type SupportedArea,
} from "./types";

export const SUPPORTED_AREA_DETAILS: Record<SupportedArea, {
  label: string;
  center: Coordinates;
  bounds: { north: number; south: number; east: number; west: number };
}> = {
  bgc: {
    label: "BGC",
    center: { lat: 14.5465, lng: 121.0455 },
    bounds: { north: 14.558, south: 14.535, east: 121.056, west: 121.035 },
  },
  poblacion: {
    label: "Poblacion",
    center: { lat: 14.5675, lng: 121.028 },
    bounds: { north: 14.577, south: 14.558, east: 121.037, west: 121.019 },
  },
  kapitolyo: {
    label: "Kapitolyo",
    center: { lat: 14.575, lng: 121.0615 },
    bounds: { north: 14.584, south: 14.566, east: 121.071, west: 121.052 },
  },
};

export function detectSupportedArea(coordinates: Coordinates): SupportedArea | null {
  if (!Number.isFinite(coordinates.lat) || !Number.isFinite(coordinates.lng)) return null;
  for (const area of SUPPORTED_AREAS) {
    const { bounds } = SUPPORTED_AREA_DETAILS[area];
    if (
      coordinates.lat >= bounds.south
      && coordinates.lat <= bounds.north
      && coordinates.lng >= bounds.west
      && coordinates.lng <= bounds.east
    ) return area;
  }
  return null;
}

export function coordinatesForArea(area: SupportedArea): Coordinates {
  return { ...SUPPORTED_AREA_DETAILS[area].center };
}

export function makeSelectionsDisjoint(
  cuisines: readonly Cuisine[],
  avoid: readonly Cuisine[],
  selected: Cuisine,
  target: "cuisines" | "avoid",
) {
  const toggle = (values: readonly Cuisine[]) => values.includes(selected)
    ? values.filter((value) => value !== selected)
    : [...values, selected];
  return target === "cuisines"
    ? { cuisines: toggle(cuisines), avoid: avoid.filter((value) => value !== selected) }
    : { cuisines: cuisines.filter((value) => value !== selected), avoid: toggle(avoid) };
}

export type SoloValidation =
  | { success: true; data: SoloSessionInput }
  | { success: false; code: "invalid-preferences" | "unsupported-area"; message: string };

export function validateSoloSessionInput(value: unknown): SoloValidation {
  if (!value || typeof value !== "object") {
    return { success: false, code: "invalid-preferences", message: "Kumpletuhin muna natin ang choices mo." };
  }
  const input = value as Record<string, unknown>;
  const coordinates = input.coordinates as Record<string, unknown> | undefined;
  if (
    !coordinates
    || typeof coordinates.lat !== "number"
    || typeof coordinates.lng !== "number"
    || !Number.isFinite(coordinates.lat)
    || !Number.isFinite(coordinates.lng)
    || coordinates.lat < -90 || coordinates.lat > 90
    || coordinates.lng < -180 || coordinates.lng > 180
  ) {
    return { success: false, code: "unsupported-area", message: "Pumili ng BGC, Poblacion, o Kapitolyo." };
  }
  const detectedArea = detectSupportedArea({ lat: coordinates.lat, lng: coordinates.lng });
  if (!detectedArea || input.area !== detectedArea) {
    return { success: false, code: "unsupported-area", message: "Sa BGC, Poblacion, at Kapitolyo muna tayo." };
  }
  const cuisines = input.cuisines;
  const avoid = input.avoid;
  if (
    !SUPPORTED_AREAS.includes(input.area as SupportedArea)
    || typeof input.reach !== "string"
    || !(input.reach in REACH)
    || !MOODS.includes(input.mood as never)
    || !Array.isArray(cuisines)
    || !Array.isArray(avoid)
    || !cuisines.every((item) => CUISINES.includes(item as never))
    || !avoid.every((item) => CUISINES.includes(item as never))
    || new Set(cuisines).size !== cuisines.length
    || new Set(avoid).size !== avoid.length
    || cuisines.some((item) => avoid.includes(item))
  ) {
    return { success: false, code: "invalid-preferences", message: "Ayusin muna natin ang Mood at food choices mo." };
  }
  return { success: true, data: input as unknown as SoloSessionInput };
}
