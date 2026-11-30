import type { Cuisine, Participant, Place } from "../types";

const QUALITY_NEUTRAL = 0.5;
const AVOID_PENALTY = 3;
const CUISINE_BONUS = 2;
const MOOD_PENALTY = 4;
const COMFORT_BOOST = 4;

export interface ParticipantScore {
  participantId: string;
  base: number;
  mood: number;
  avoid: number;
  cuisine: number;
  total: number;
}

export interface RankedPlace {
  place: Place;
  rank: number;
  score: number;
  participantScores: ParticipantScore[];
  alreadyTriedCount: number;
}

function overlapCount(left: readonly Cuisine[], right: readonly Cuisine[]) {
  const rightSet = new Set(right);
  return left.filter((value) => rightSet.has(value)).length;
}

function quality(place: Place) {
  if (place.rating === null) return QUALITY_NEUTRAL;
  const confidence = place.ratingCount === null
    ? 0.5
    : Math.min(1, Math.log10(place.ratingCount + 1) / 3);
  return (place.rating / 5) * confidence + QUALITY_NEUTRAL * (1 - confidence);
}

function distance(place: Place) {
  return Math.max(0, 1 - place.distanceM / 5000);
}

function novelty(place: Place, participant: Participant) {
  return participant.visitedPlaceIds.has(place.id) ? 0 : 1;
}

function moodAdjustment(
  place: Place,
  participant: Participant,
  scores: { quality: number; distance: number; novelty: number },
  lovedByParty: ReadonlySet<string>,
) {
  switch (participant.mood) {
    case "tipid":
      return place.priceBand !== null && place.priceBand > 2 ? -MOOD_PENALTY : 0;
    case "gutom-na-gutom":
      return (place.isFullMeal ? 0 : -MOOD_PENALTY) - scores.distance * 0.5;
    case "masarap-lang":
      return scores.quality;
    case "something-new":
      return scores.novelty * 2;
    case "mabilis-lang":
      return (place.isQuickService ? 0 : -MOOD_PENALTY)
        + (place.distanceM > 500 ? -MOOD_PENALTY : 0);
    case "comfort-food":
      return lovedByParty.has(place.id) ? COMFORT_BOOST : 0;
  }
}

function hasDietaryConflict(place: Place, participant: Participant) {
  const conflicts = new Set(place.dietaryConflicts);
  return participant.person.dietary.some((dietary) => conflicts.has(dietary));
}

/**
 * Produces the deterministic Re-roll list. A Dietary conflict removes a Place
 * before any Participant contributions are summed; no other rule can do so.
 */
export function rankPlaces(
  places: readonly Place[],
  participants: readonly Participant[],
  limit = 5,
): RankedPlace[] {
  if (participants.length === 0) return [];

  const lovedByParty = new Set(
    participants.flatMap((participant) => [...participant.lovedPlaceIds]),
  );

  return places
    .filter((place) => !participants.some((participant) =>
      hasDietaryConflict(place, participant)))
    .map((place) => {
      const participantScores = participants.map((participant) => {
        const terms = {
          quality: quality(place),
          distance: distance(place),
          novelty: novelty(place, participant),
        };
        const base = terms.quality + terms.distance + terms.novelty;
        const mood = moodAdjustment(place, participant, terms, lovedByParty);
        const avoid = -AVOID_PENALTY
          * overlapCount(place.cuisines, participant.avoid);
        const cuisine = CUISINE_BONUS
          * overlapCount(place.cuisines, participant.cuisines);

        return {
          participantId: participant.person.id,
          base,
          mood,
          avoid,
          cuisine,
          total: base + mood + avoid + cuisine,
        };
      });

      return {
        place,
        score: participantScores.reduce((sum, score) => sum + score.total, 0),
        participantScores,
        alreadyTriedCount: participants.filter((participant) =>
          participant.visitedPlaceIds.has(place.id)).length,
      };
    })
    .sort((left, right) =>
      right.score - left.score
      || left.place.distanceM - right.place.distanceM
      || left.place.id.localeCompare(right.place.id))
    .slice(0, Math.max(0, limit))
    .map((scored, rank) => ({ ...scored, rank }));
}
