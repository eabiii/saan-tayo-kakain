import "server-only";

import type { Place } from "@/lib/domain/types";
import type {
  EnrichedPick,
  GoogleEnrichment,
  GoogleOutcome,
  GoogleRequestKind,
  GoogleRequestMetric,
  GoogleSku,
} from "./types";

const GOOGLE_API = "https://places.googleapis.com/v1";
const DETAILS_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "businessStatus",
  "rating",
  "userRatingCount",
  "priceLevel",
  "regularOpeningHours",
  "currentOpeningHours",
  "googleMapsLinks",
  "attributions",
].join(",");
const SEARCH_FIELDS = DETAILS_FIELDS.split(",").map((field) => `places.${field}`).join(",");
const GENERIC_PLACE_NAME_WORDS = new Set([
  "bar",
  "bakery",
  "cafe",
  "coffee",
  "comfort",
  "cuisine",
  "dining",
  "eatery",
  "filipino",
  "food",
  "foods",
  "grill",
  "house",
  "kitchen",
  "restaurant",
  "the",
]);

interface GooglePlaceResponse {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  businessStatus?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
  googleMapsUri?: string;
  googleMapsLinks?: { placeUri?: string };
  attributions?: Array<{ provider?: string; providerUri?: string }>;
}

interface GooglePlacesDependencies {
  apiKey: string;
  sessionId: string;
  enabled?: boolean;
  fetch?: typeof globalThis.fetch;
  /** Called only for a uniquely validated match, and only with its Google ID. */
  rememberGooglePlaceId?: (placeId: string, googlePlaceId: string) => Promise<void>;
  observe?: (metric: GoogleRequestMetric) => void | Promise<void>;
  timeoutMs?: number;
}

function normalisedWords(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLocaleLowerCase("en-PH")
    .replace(/[’']s\b/gu, "")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
}

export function nameSimilarity(left: string, right: string) {
  const a = new Set(normalisedWords(left));
  const b = new Set(normalisedWords(right));
  if (a.size === 0 || b.size === 0) return 0;
  const intersection = [...a].filter((word) => b.has(word)).length;
  const dice = (2 * intersection) / (a.size + b.size);
  const containment = intersection / Math.min(a.size, b.size);
  return Math.max(dice, containment * 0.9);
}

function brandAnchor(value: string) {
  return normalisedWords(value).find((word) => (
    word.length >= 4 && !GENERIC_PLACE_NAME_WORDS.has(word)
  ));
}

function hasCloseBrandAnchor(left: string, right: string, distanceM: number) {
  if (distanceM > 50) return false;
  const leftAnchor = brandAnchor(left);
  const rightAnchor = brandAnchor(right);
  return Boolean(leftAnchor && rightAnchor && leftAnchor === rightAnchor);
}

export function distanceMetres(
  left: { lat: number; lng: number },
  right: { lat: number; lng: number },
) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const earthRadiusM = 6_371_000;
  const deltaLat = radians(right.lat - left.lat);
  const deltaLng = radians(right.lng - left.lng);
  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(radians(left.lat)) * Math.cos(radians(right.lat))
    * Math.sin(deltaLng / 2) ** 2;
  return earthRadiusM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function asEnrichment(response: GooglePlaceResponse): GoogleEnrichment | null {
  if (!response.id || !response.displayName?.text) return null;
  return {
    googlePlaceId: response.id,
    displayName: response.displayName.text,
    formattedAddress: response.formattedAddress ?? null,
    rating: response.rating ?? null,
    ratingCount: response.userRatingCount ?? null,
    priceLevel: response.priceLevel ?? null,
    regularOpeningHours: response.regularOpeningHours ?? null,
    currentOpeningHours: response.currentOpeningHours ?? null,
    // Google renamed this response field in 2026. Keep the stable domain name
    // while accepting the legacy field during the provider transition.
    googleMapsUri: response.googleMapsLinks?.placeUri ?? response.googleMapsUri ?? null,
    businessStatus: response.businessStatus ?? null,
    attributions: response.attributions ?? [],
  };
}

async function observe(
  dependencies: GooglePlacesDependencies,
  requestKind: GoogleRequestKind,
  outcome: GoogleOutcome,
  resolution: GoogleRequestMetric["resolution"],
  persistence: GoogleRequestMetric["persistence"],
) {
  const sku: GoogleSku = requestKind === "text-search"
    ? "text-search-enterprise"
    : "place-details-enterprise";
  try {
    await dependencies.observe?.({
      provider: "google-places",
      sessionId: dependencies.sessionId,
      requestKind,
      sku,
      estimatedUsd: requestKind === "text-search" ? 0.035 : 0.02,
      outcome,
      resolution,
      persistence,
    });
  } catch {
    // Telemetry must never turn a usable Reveal into a provider failure.
  }
}

async function googleFetch<T>(
  url: string,
  fields: string,
  dependencies: GooglePlacesDependencies,
  init?: RequestInit,
) {
  const response = await (dependencies.fetch ?? globalThis.fetch)(url, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": dependencies.apiKey,
      "X-Goog-FieldMask": fields,
    },
    signal: AbortSignal.timeout(dependencies.timeoutMs ?? 3_500),
  });
  if (!response.ok) throw new Error(`Google Places returned ${response.status}`);
  return response.json() as Promise<T>;
}

async function enrichKnownPlace(
  place: Place,
  dependencies: GooglePlacesDependencies,
): Promise<EnrichedPick> {
  try {
    const response = await googleFetch<GooglePlaceResponse>(
      `${GOOGLE_API}/places/${encodeURIComponent(place.googlePlaceId!)}`,
      DETAILS_FIELDS,
      dependencies,
    );
    const enrichment = asEnrichment(response);
    const outcome = enrichment ? "enriched" : "no-match";
    await observe(dependencies, "place-details", outcome, "cached-id", "already-known");
    return enrichment
      ? { kind: "google", place, google: enrichment }
      : { kind: "corpus-only", place, reason: "no-match" };
  } catch {
    await observe(dependencies, "place-details", "provider-error", "cached-id", "already-known");
    return { kind: "corpus-only", place, reason: "provider-error" };
  }
}

function validatedMatches(place: Place, responses: GooglePlaceResponse[]) {
  return responses
    .flatMap((response) => {
      const name = response.displayName?.text;
      const latitude = response.location?.latitude;
      const longitude = response.location?.longitude;
      if (!name || latitude === undefined || longitude === undefined) return [];
      const similarity = nameSimilarity(place.name, name);
      const distanceM = distanceMetres(
        { lat: place.lat, lng: place.lng },
        { lat: latitude, lng: longitude },
      );
      const nameMatches = similarity >= 0.72
        || hasCloseBrandAnchor(place.name, name, distanceM);
      if (!nameMatches || distanceM > 200) return [];
      return [{ response, matchScore: similarity - distanceM / 1000 }];
    })
    .sort((left, right) => right.matchScore - left.matchScore);
}

async function resolveAndEnrichPlace(
  place: Place,
  dependencies: GooglePlacesDependencies,
): Promise<EnrichedPick> {
  try {
    const response = await googleFetch<{ places?: GooglePlaceResponse[] }>(
      `${GOOGLE_API}/places:searchText`,
      SEARCH_FIELDS,
      dependencies,
      {
        method: "POST",
        body: JSON.stringify({
          textQuery: place.name,
          pageSize: 5,
          locationBias: {
            circle: {
              center: { latitude: place.lat, longitude: place.lng },
              radius: 200,
            },
          },
        }),
      },
    );
    const matches = validatedMatches(place, response.places ?? []);
    if (matches.length === 0) {
      await observe(dependencies, "text-search", "no-match", "none", "not-applicable");
      return { kind: "corpus-only", place, reason: "no-match" };
    }
    if (matches[1] && matches[0].matchScore - matches[1].matchScore < 0.08) {
      await observe(dependencies, "text-search", "ambiguous", "none", "not-applicable");
      return { kind: "corpus-only", place, reason: "ambiguous" };
    }

    const enrichment = asEnrichment(matches[0].response);
    if (!enrichment) {
      await observe(dependencies, "text-search", "no-match", "none", "not-applicable");
      return { kind: "corpus-only", place, reason: "no-match" };
    }
    let persistence: GoogleRequestMetric["persistence"] = "not-applicable";
    if (dependencies.rememberGooglePlaceId) {
      try {
        await dependencies.rememberGooglePlaceId(place.id, enrichment.googlePlaceId);
        persistence = "remembered";
      } catch {
        persistence = "failed";
      }
    }
    await observe(dependencies, "text-search", "enriched", "new-id", persistence);
    return { kind: "google", place, google: enrichment };
  } catch {
    await observe(dependencies, "text-search", "provider-error", "none", "not-applicable");
    return { kind: "corpus-only", place, reason: "provider-error" };
  }
}

/**
 * Calls Google for one trusted Pick only. The caller may retain the returned
 * Google ID through the narrow callback; the remaining response is ephemeral.
 */
export async function enrichPickWithGoogle(
  place: Place,
  dependencies: GooglePlacesDependencies,
): Promise<EnrichedPick> {
  if (dependencies.enabled === false || !dependencies.apiKey) {
    return { kind: "corpus-only", place, reason: "disabled" };
  }
  return place.googlePlaceId
    ? enrichKnownPlace(place, dependencies)
    : resolveAndEnrichPlace(place, dependencies);
}
