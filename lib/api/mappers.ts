import type { Cuisine, Dietary, PickView, Place, PlaceStatus } from "@/lib/domain/types";

type DatabasePlace = Record<string, unknown>;

export function databasePlaceToDomain(row: DatabasePlace): Place {
  return {
    id: String(row.id),
    googlePlaceId: typeof row.google_place_id === "string" ? row.google_place_id : null,
    status: (row.status ?? "live") as PlaceStatus,
    submittedBy: typeof row.submitted_by === "string" ? row.submitted_by : null,
    name: String(row.name),
    lat: Number(row.lat),
    lng: Number(row.lng),
    distanceM: Number(row.distance_m ?? 0),
    cuisines: (row.cuisines ?? []) as Cuisine[],
    priceBand: row.price_band === null || row.price_band === undefined ? null : Number(row.price_band),
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    ratingCount: row.rating_count === null || row.rating_count === undefined ? null : Number(row.rating_count),
    isFullMeal: Boolean(row.is_full_meal),
    isQuickService: Boolean(row.is_quick_service),
    dietaryConflicts: (row.dietary_conflicts ?? []) as Dietary[],
  };
}

export function persistedPickToView(
  sessionId: string,
  rank: number,
  row: Record<string, unknown>,
  totalRanks: number,
  viewerIsHost: boolean,
): PickView {
  const placeRow = row.places as Record<string, unknown>;
  const breakdown = row.score_breakdown && typeof row.score_breakdown === "object"
    ? row.score_breakdown as Record<string, unknown>
    : {};
  return {
    sessionId,
    rank,
    place: databasePlaceToDomain({
      ...placeRow,
      lat: breakdown.lat,
      lng: breakdown.lng,
      distance_m: breakdown.distanceM,
    }),
    alreadyTriedCount: Number(
      breakdown.alreadyTriedCount ?? 0,
    ),
    canReroll: rank < totalRanks - 1,
    viewerIsHost,
  };
}
