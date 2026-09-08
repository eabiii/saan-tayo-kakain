import type { Place } from "@/lib/domain/types";

export type GoogleRequestKind = "text-search" | "place-details";
export type GoogleSku = "text-search-enterprise" | "place-details-enterprise";
export type GoogleOutcome =
  | "enriched"
  | "disabled"
  | "no-match"
  | "ambiguous"
  | "provider-error";

export interface GoogleRequestMetric {
  provider: "google-places";
  sessionId: string;
  requestKind: GoogleRequestKind;
  sku: GoogleSku;
  /** List price before the per-SKU free allowance. */
  estimatedUsd: number;
  outcome: GoogleOutcome;
  resolution: "cached-id" | "new-id" | "none";
  persistence: "already-known" | "remembered" | "failed" | "not-applicable";
}

export interface GoogleEnrichment {
  googlePlaceId: string;
  displayName: string;
  formattedAddress: string | null;
  rating: number | null;
  ratingCount: number | null;
  priceLevel: string | null;
  regularOpeningHours: { weekdayDescriptions?: string[] } | null;
  currentOpeningHours: { openNow?: boolean; weekdayDescriptions?: string[] } | null;
  googleMapsUri: string | null;
  businessStatus: string | null;
  attributions: Array<{ provider?: string; providerUri?: string }>;
}

export type EnrichedPick =
  | { kind: "google"; place: Place; google: GoogleEnrichment }
  | { kind: "corpus-only"; place: Place; reason: Exclude<GoogleOutcome, "enriched"> };
