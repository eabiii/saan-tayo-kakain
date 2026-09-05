import type { Cuisine, Dietary } from "../types";

export interface NormalisedCorpusName {
  cuisines: Cuisine[];
  dietaryConflicts: Dietary[];
  isFullMeal: boolean;
  isQuickService: boolean;
}

export function normaliseCorpusName(name: string): NormalisedCorpusName;
