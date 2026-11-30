/** A Participant is Ready once they have a Mood and have submitted it. */
export function isReady(row: { mood: unknown; submitted_at: unknown }): boolean {
  return row.mood !== null && row.submitted_at !== null;
}
