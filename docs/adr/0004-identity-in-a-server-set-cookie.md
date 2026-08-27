---
status: accepted
date: 2026-08-26
---

# Anonymous identity persists in a server-set HttpOnly cookie, not localStorage

Everyone is an anonymous user with no signup. The **refresh token lives in a `Secure; HttpOnly; SameSite=Lax` cookie set by the server**; the client holds only a short-lived access token **in memory**, fetched on load. Session persistence in the auth client is disabled. Account linking is deliberately deferred out of v1.

## Why

The obvious implementation — the auth client's default localStorage — does not survive the platform this product is built for. WebKit's tracking-prevention policy deletes *all* script-writable storage (localStorage, IndexedDB, Cache API, service worker registrations) after **7 days without user interaction**, on first-party sites included. Since Visits drive the only source of variation in the algorithm, an identity that evaporates weekly makes the product worse the longer someone uses it.

Two documented escapes exist. `navigator.storage.persist()` is **not** one of them — Safari grants it and deletes the data regardless (WebKit bug 209563, open). Home-screen installation genuinely is exempt, but iOS offers no install prompt and the installed app gets a *separate storage container*, so installing discards the very history that motivated it. Server-set `HttpOnly` cookies are the remaining mechanism, and are explicitly not subject to the 7-day cap on JS-set cookies.

Holding the access token in memory rather than a readable cookie keeps the long-lived secret out of JavaScript's reach while still supplying the token that realtime subscriptions and direct row-level-security reads require.

## Consequences

- **Never run the vendor's suggested cleanup of anonymous users older than 30 days.** It would delete precisely the histories this product depends on.
- Identity is per-browser. A new phone means starting over — accepted for v1, and the trigger to revisit is measurable (users appearing with empty histories on apparently-new devices).
- Messenger's in-app browser may use its own ephemeral cookie jar, in which case a joiner is a fresh anonymous person every time. Since Messenger is the primary distribution channel, this needs real-device testing early rather than at the end.
- Whether linking an identity preserves the same user id is **not documented** by the vendor. Verify empirically before any feature depends on it; if the id changes, every Visit is orphaned.
