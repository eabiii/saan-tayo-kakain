/** Read server-side (in the page) and passed to the client. Never NEXT_PUBLIC_. */
export function realtimeEnabled(env: Record<string, string | undefined> = process.env) {
  return env.REALTIME_ENABLED?.trim().toLowerCase() !== "false";
}
