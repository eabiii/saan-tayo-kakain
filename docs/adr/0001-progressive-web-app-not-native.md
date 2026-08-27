---
status: accepted
date: 2026-07-30
recorded: 2026-08-26 (retrospectively, from Technical PRD v0.1)
---

# Ship a PWA, not a native app

The product is a mobile-first progressive web app — installable to the home screen, but fully usable without installing anything.

> **Recorded after the fact.** This decision predates the ADR log and is reconstructed from the rationale stated inline in Technical PRD v0.1 (§1, §3, §10). The reasoning below is recoverable from that document; the *alternatives weighed* are inferred from its framing rather than from a record of the discussion. Correct this file if the actual deliberation differed.

## Why

The stated product constraint is that the group flow must work **without install or signup**. That is not a preference — it is the mechanism by which the product spreads. Someone shares a link into a Messenger thread and four friends tap it; every one of those taps that hits an App Store page instead of a working screen is a lost participant, and the whole session degrades from five people to one.

A native app inverts the funnel: install first, participate second. For a decision that has to happen in the next few minutes, on a street corner, that ordering is fatal. The web's cold-open-from-a-link is the single capability this product cannot do without.

## Consequences

- **iOS is the constraint, not Android.** Every platform limitation this decision carries is a WebKit limitation.
- **Storage is not durable by default.** WebKit deletes script-writable storage after 7 days without interaction, which is why identity had to move to a server-set cookie — see ADR-0004. A native app would have had durable storage for free; this is the largest single cost of the decision.
- **Home-screen installation is the documented escape from that deletion, and we deliberately do not rely on it** — iOS offers no install prompt, and an installed web app gets a *separate* storage container that does not inherit the identity built up in the Safari tab.
- **No reliable push on iOS**, which is part of why sentiment is prompted on next app open rather than via notification, and why the bell icon in three design mocks is aspirational.
- **Realtime over a WebSocket is fragile on a backgrounded Safari tab** — see ADR-0007's connection-state requirements.
- **Messenger's in-app browser is an unknown**: it may or may not share Safari's cookie jar, and it is the primary distribution channel. Flagged as a pre-Phase-5 risk in `PLAN.md`.
