---
status: accepted
date: 2026-07-30
recorded: 2026-08-26 (retrospectively, from Technical PRD v0.1)
---

# Server-side work lives in Next.js route handlers, not a separate backend service

There is one repository and one deployment. Anything requiring a server — secret custody, the pick, third-party enrichment, Open Graph rendering — runs as a Next.js route handler on Vercel. There is no separate API service.

> **Recorded after the fact.** Reconstructed from the rationale stated inline in Technical PRD v0.1 (§2, §3, §6, §11). As with ADR-0001, the reasoning is recoverable but the record of alternatives weighed is not; the options below are inferred from the PRD's framing.

## Why

Three needs each independently require a server, and all three are cheapest inside the framework already rendering the app:

1. **Secret custody.** The third-party Places key can never reach the client.
2. **Server-rendered Open Graph tags and a dynamic OG image** for `/join/:code`. Messenger's crawler does not execute JavaScript, and the share card is what makes a link worth tapping. This one genuinely wants the framework — it is a page and an image route, not an API.
3. **Server-side logic** — the pick, and the enrichment call.

A separate service would have meant a second deployment, a second set of environment variables, cross-origin handling, and duplicated types, in exchange for a separation nothing yet demands. Reads of session state bypass the server entirely and go client-to-Postgres under row-level security, so the route-handler surface stays small by design.

## Mitigation, which is load-bearing

**`lib/domain/` imports no framework code**, enforced by an ESLint rule. The selection algorithm in particular is pure input-to-output. If this decision is ever reversed, the part worth extracting lifts out without modification. That boundary is the entire reason this ADR is comfortable being wrong later — treat the rule as part of the decision, not as a style preference.

## Consequences

- **ADR-0005 introduced a workload this decision does not cover.** The Places corpus import is a monthly, long-running, large-file batch job — not a request-scoped serverless function, and not something Vercel's execution limits accommodate. It needs its own runner (a scheduled job or a one-off container against the database). The route-handler decision governs the *request path*; it should not be stretched to cover the import, and stretching it is the most likely way this ADR gets quietly violated.
- Vercel's execution limits also bound anything else long-running. The pick is budgeted at 400ms server-side and fits comfortably; nothing else in the request path should approach the ceiling.
- Region is pinned to `sin1` (Singapore) as the lowest-latency common region to the Philippines.
