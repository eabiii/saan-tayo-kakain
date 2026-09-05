import "server-only";

import type { GoogleRequestMetric } from "./types";

/** Structured now; PostHog/Sentry can consume the same event in their phase. */
export function observeGoogleRequest(metric: GoogleRequestMetric) {
  console.info(JSON.stringify({ event: "google_places_request", ...metric }));
}
