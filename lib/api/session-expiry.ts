/**
 * A Session is expired once its status says so or `expires_at` has passed. Expiry is
 * computed, never stored by a job: the row and its history survive.
 */
export function hasExpired(session: { status: string; expires_at: string }, now: number = Date.now()): boolean {
  return session.status === "expired" || new Date(session.expires_at).getTime() <= now;
}
