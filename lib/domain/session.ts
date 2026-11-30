import {
  CUISINES,
  MOODS,
  type Mood,
  type Reach,
  REACH,
  SUPPORTED_AREAS,
  type Coordinates,
  type Cuisine,
  type SessionInput,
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

export function areaForLabel(label: string | null | undefined): SupportedArea | null {
  return SUPPORTED_AREAS.find((area) => SUPPORTED_AREA_DETAILS[area].label === label) ?? null;
}

export function reachForRadius(radiusM: number): Reach | null {
  return (Object.keys(REACH) as Reach[]).find((reach) => REACH[reach] === radiusM) ?? null;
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

export const MIN_PARTY_SIZE = 1;
export const MAX_PARTY_SIZE = 10;
/** The cap on Participants in one Session. Separate from the declared Party; may exceed it. */
export const MAX_PARTICIPANTS = 10;
export const MAX_DISPLAY_NAME_LENGTH = 40;

/** What a Person is told when a Session needs a name they have not given yet. */
export const SESSION_EXPIRED_MESSAGE = "Tapos na ang Session na 'to.";
export const SESSION_FULL_MESSAGE = "Puno na ang Session na ito.";
export const DISPLAY_NAME_REQUIRED_MESSAGE = "Ano ang pangalan mo? Para makilala ka ng mga kasama mo sa Session.";

/** One Mood from the six, Cuisines and Avoids from the eight, no repeats, and nothing in both. */
function hasValidPreferences(mood: unknown, cuisines: unknown, avoid: unknown): boolean {
  return typeof mood === "string"
    && MOODS.includes(mood as Mood)
    && Array.isArray(cuisines)
    && Array.isArray(avoid)
    && cuisines.every((item) => CUISINES.includes(item as never))
    && avoid.every((item) => CUISINES.includes(item as never))
    && new Set(cuisines).size === cuisines.length
    && new Set(avoid).size === avoid.length
    && !cuisines.some((item) => avoid.includes(item));
}

export type SessionValidation =
  | { success: true; data: SessionInput }
  | { success: false; code: "invalid-preferences" | "unsupported-area"; message: string };

export function validateSessionInput(value: unknown): SessionValidation {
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
  if (
    !SUPPORTED_AREAS.includes(input.area as SupportedArea)
    || typeof input.reach !== "string"
    || !(input.reach in REACH)
    || !hasValidPreferences(input.mood, input.cuisines, input.avoid)
  ) {
    return { success: false, code: "invalid-preferences", message: "Ayusin muna natin ang Mood at food choices mo." };
  }
  const partySize = input.partySize === undefined ? 1 : input.partySize;
  if (typeof partySize !== "number" || !Number.isInteger(partySize) || partySize < MIN_PARTY_SIZE || partySize > MAX_PARTY_SIZE) {
    return { success: false, code: "invalid-preferences", message: "Ilan kayo? Isa hanggang sampu lang muna." };
  }
  const name = parseDisplayName(input.displayName);
  if (!name.success) return { success: false, code: "invalid-preferences", message: name.message };
  const displayName = name.displayName;
  return {
    success: true,
    data: { ...(input as unknown as SessionInput), partySize, displayName },
  };
}

export interface SubmissionInput {
  mood: Mood;
  cuisines: Cuisine[];
  avoid: Cuisine[];
  displayName?: string;
}

export type SubmissionValidation =
  | { success: true; data: SubmissionInput }
  | { success: false; code: "invalid-preferences"; message: string };

/** A Joiner's (or anyone's) Mood, Cuisines and Avoids for the Session they are in. */
export function validateSubmissionInput(value: unknown): SubmissionValidation {
  const invalid = (message: string): SubmissionValidation => ({ success: false, code: "invalid-preferences", message });
  if (!value || typeof value !== "object") return invalid("Kumpletuhin muna natin ang choices mo.");
  const input = value as Record<string, unknown>;
  const cuisines = input.cuisines === undefined ? [] : input.cuisines;
  const avoid = input.avoid === undefined ? [] : input.avoid;
  if (!hasValidPreferences(input.mood, cuisines, avoid)) return invalid("Ayusin muna natin ang Mood at food choices mo.");
  const name = parseDisplayName(input.displayName);
  if (!name.success) return invalid(name.message);
  const displayName = name.displayName;
  return { success: true, data: { mood: input.mood as Mood, cuisines: cuisines as Cuisine[], avoid: avoid as Cuisine[], displayName } };
}

/** An optional display name: trimmed, blank means absent, too long or not a string is invalid. */
export function parseDisplayName(value: unknown):
  | { success: true; displayName: string | undefined }
  | { success: false; message: string } {
  if (value === undefined || value === null) return { success: true, displayName: undefined };
  if (typeof value !== "string" || value.trim().length > MAX_DISPLAY_NAME_LENGTH) {
    return { success: false, message: "Masyadong mahaba ang pangalan." };
  }
  return { success: true, displayName: value.trim() || undefined };
}
