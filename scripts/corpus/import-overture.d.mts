interface OvertureProperties {
  id?: string;
  name?: string;
  names?: { primary?: string };
  addresses?: Array<{ freeform?: string; free_form?: string }>;
  basic_category?: string;
  taxonomy?: { primary?: string; alternate?: string[]; hierarchy?: string[] };
  categories?: { primary?: string; alternate?: string[] };
  [key: string]: unknown;
}

interface GeoJsonFeature {
  id?: string;
  geometry?: { type?: string; coordinates?: unknown[] };
  properties?: OvertureProperties;
}

interface ImportedPlace {
  source: "overture";
  source_id: string;
  name: string;
  geog: string;
  address: string | null;
  cuisines: string[];
  is_full_meal: boolean;
  is_quick_service: boolean;
  dietary_conflicts: string[];
  corpus_area: string;
  normalisation_version: number;
}

export function isEatingPlace(
  properties: OvertureProperties,
  normalised: { cuisines: string[] },
): boolean;
export function featureToPlace(
  feature: GeoJsonFeature,
  area: string,
): ImportedPlace | null;
