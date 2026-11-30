// A Participant's avatar: initials from the display name, a colour from a hash
// of the Session id and the person id, so the same person looks different in each
// Session. No upload. Deterministic, and derived server-side: only the result is sent.
export const AVATAR_COLOUR_COUNT = 6;

export interface Avatar { initials: string; colour: number }

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstGrapheme(word: string): string {
  for (const { segment } of segmenter.segment(word)) return segment.toUpperCase();
  return "";
}

export function initialsOf(displayName: string | null): string {
  const words = (displayName ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return firstGrapheme(words[0]);
  return firstGrapheme(words[0]) + firstGrapheme(words[words.length - 1]);
}

// FNV-1a over UTF-16 code units.
function hash(input: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    value ^= input.charCodeAt(i);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value;
}

export function avatarFor(sessionId: string, id: string, displayName: string | null): Avatar {
  return { initials: initialsOf(displayName), colour: hash(`${sessionId}:${id}:colour`) % AVATAR_COLOUR_COUNT };
}

/** A stable React key for one Participant in one Session. A hash, so the person id never reaches the client. */
export function participantKey(sessionId: string, id: string): string {
  return hash(`${sessionId}:${id}`).toString(16);
}
