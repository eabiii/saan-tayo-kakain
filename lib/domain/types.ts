/**
 * Domain vocabulary. Every name here is defined in CONTEXT.md — if you need a
 * word that isn't, add it there first.
 *
 * No framework imports in this directory (enforced by eslint.config.mjs).
 */

/** Mood: the single thing a Participant is feeling. Fixed set of six. */
export const MOODS = [
  "tipid",
  "gutom-na-gutom",
  "masarap-lang",
  "something-new",
  "mabilis-lang",
  "comfort-food",
] as const;
export type Mood = (typeof MOODS)[number];

/** Cuisine: closed set of eight. Additive — never excludes. */
export const CUISINES = [
  "filipino",
  "japanese",
  "korean",
  "chinese",
  "western",
  "fast-food",
  "cafe",
  "desserts",
] as const;
export type Cuisine = (typeof CUISINES)[number];

/** Reach: three named distances, not a number. */
export const REACH = {
  lakad: 500,
  malapit: 1500,
  sakay: 5000,
} as const;
export type Reach = keyof typeof REACH;
export type ReachMetres = (typeof REACH)[Reach];

/** The deliberately bounded areas covered by the initial Corpus. */
export const SUPPORTED_AREAS = ["bgc", "poblacion", "kapitolyo"] as const;
export type SupportedArea = (typeof SUPPORTED_AREAS)[number];

export interface Coordinates {
  lat: number;
  lng: number;
}

/** Everything needed to start a Session as its Host, Party size included. */
export interface SessionInput {
  coordinates: Coordinates;
  area: SupportedArea;
  reach: Reach;
  mood: Mood;
  cuisines: Cuisine[];
  avoid: Cuisine[];
  /** The Party the Host declares, 1 to 10. */
  partySize: number;
  /** Trimmed; absent when the Host left it blank. */
  displayName?: string;
}

/** Sentiment: optional, frequently absent. Nothing load-bearing depends on it. */
export const SENTIMENTS = ["loved", "ok", "bad"] as const;
export type Sentiment = (typeof SENTIMENTS)[number];

/**
 * Dietary: belongs to a Person, not an occasion. Absolute — the only thing
 * that can eliminate a Place outright.
 *
 * This is a taxonomy of categories, not verified ingredients. The interface
 * may say "we hid seafood places". It may never say "safe for your allergy".
 */
export const DIETARY = [
  "halal",
  "vegetarian",
  "vegan",
  "no-pork",
  "no-beef",
  "no-shellfish",
  "no-nuts",
  "no-dairy",
] as const;
export type Dietary = (typeof DIETARY)[number];

/**
 * Whether a Place is a candidate for everyone, or only within the Sessions of
 * the Person who submitted it. `pending` is a Submission awaiting Promotion —
 * three Arrivals, never an approval. See ADR-0008.
 *
 * Nothing in this file gates on it: a pending Place that reaches the domain is
 * scored exactly like a live one. The gate lives in `candidates_for_session`,
 * in SQL, so that no caller can forget it.
 */
export const PLACE_STATUSES = ["live", "pending", "rejected"] as const;
export type PlaceStatus = (typeof PLACE_STATUSES)[number];

/** A Place. Every attribute except identity may be missing. */
export interface Place {
  id: string;
  /** Google's place id — the one field we may retain indefinitely (ADR-0005). */
  googlePlaceId: string | null;
  status: PlaceStatus;
  /** The Person who submitted it, when `source` is manual. Null for imports. */
  submittedBy: string | null;
  name: string;
  lat: number;
  lng: number;
  /** Metres from the Session centre. Computed by the corpus query. */
  distanceM: number;
  cuisines: Cuisine[];
  /** 1–4, or null. Sparse in the carinderia tier. */
  priceBand: number | null;
  rating: number | null;
  ratingCount: number | null;
  /** Corpus-derived flags the mood rules read. */
  isFullMeal: boolean;
  isQuickService: boolean;
  /** Dietary categories this Place is known to conflict with. */
  dietaryConflicts: Dietary[];
}

/** A Person: durable, identified by their device, carries Dietary forever. */
export interface Person {
  id: string;
  displayName: string | null;
  dietary: Dietary[];
}

/** A Participant: a Person's role in one Session. */
export interface Participant {
  person: Person;
  mood: Mood;
  cuisines: Cuisine[];
  /** Session-scoped and soft. Never enough on its own to eliminate a Place. */
  avoid: Cuisine[];
  /** Place ids this Participant has a Visit to. Feeds Novelty. */
  visitedPlaceIds: ReadonlySet<string>;
  /** Place ids this Participant marked `loved`. Feeds the Comfort Food rule. */
  lovedPlaceIds: ReadonlySet<string>;
}

export const SESSION_STATUSES = ["open", "picked", "confirmed", "expired"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** The Corpus-only shape returned by Pick, reload, and Re-roll routes. */
export interface PickView {
  sessionId: string;
  rank: number;
  place: Place;
  alreadyTriedCount: number;
  canReroll: boolean;
  /** Whether the caller is the Host. Joiners get the Reveal read-only; a client that cannot tell treats it as false. */
  viewerIsHost: boolean;
}

export const API_ERROR_CODES = [
  "unauthorized",
  "forbidden",
  "not-found",
  "invalid-preferences",
  "display-name-required",
  "unsupported-area",
  "no-candidates",
  "nobody-ready",
  "no-more-picks",
  "enrichment-already-attempted",
  "unknown-code",
  "session-full",
  "session-picked",
  "session-open",
  "session-expired",
  "service-unavailable",
  "internal-error",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}
