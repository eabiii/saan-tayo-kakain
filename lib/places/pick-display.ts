import type { PickView } from "@/lib/domain/types";

export function formatDistance(distanceM: number) {
  return distanceM < 1000 ? `${Math.round(distanceM)}m` : `${(distanceM / 1000).toFixed(1)}km`;
}

export function corpusMapsUrl(pick: Pick<PickView, "place">) {
  const query = encodeURIComponent(pick.place.name);
  if (pick.place.googlePlaceId) return `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${encodeURIComponent(pick.place.googlePlaceId)}`;
  return `https://www.google.com/maps/search/?api=1&query=${pick.place.lat}%2C${pick.place.lng}`;
}
