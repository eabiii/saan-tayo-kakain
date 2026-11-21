---
status: accepted
date: 2026-08-26
---

# The lobby is realtime over WebSocket

Participants and Session status are subscribed to over a realtime WebSocket channel, so joiners and their submissions appear live in the lobby without polling.

## Why

This was chosen **against** the recommendation made during design review, and the reasoning for the alternative should be recorded so it isn't re-litigated from scratch.

The case against: nearly all of the architectural cost of this product is group mode, and within that, realtime specifically buys an avatar animating into a list. An async lobby — the same shareable link, but refetch on focus and visibility change instead of a subscription — delivers the same product with no socket lifecycle, no reconnection handling, and no exposure to backgrounded-Safari socket death. Nothing in the product breaks if a submission appears three seconds late.

The case for, which won: the lobby is a shared anticipatory moment, and liveness is most of what makes it feel like the group is doing something together rather than filling in a form. Re-roll strengthened this after the fact — the Host re-rolls and four other screens change underneath people, which is a second load-bearing use of the channel beyond decoration.

## Consequences

- **The lobby has three states, not two**: connected, reconnecting, and stale. No design mock draws this, and without it "Bea — Deciding…" renders identically whether Bea is still choosing or the socket died four minutes ago. A frozen lobby that looks live is indistinguishable from an empty one, and the Host simply waits.
- On reconnect, **refetch state; never replay accumulated events** — you cannot know what you missed.
- Refetch on `visibilitychange`, which is precisely the backgrounded-iOS-Safari case.
- `REALTIME_ENABLED=false` exists as a kill switch, falling back to refetch-on-focus. The rejected async design is therefore also the incident plan.
- Requires an access token in JavaScript, which shapes ADR-0004: the access token is held in memory while the refresh token stays in an HttpOnly cookie.
- **2026-11-21 note:** Realtime no longer subscribes to Participants or Session status directly. It subscribes to a name-free `session_signals` table that only says something changed, and the client refetches through the API. This keeps names and Moods out of Realtime payloads; the decision above stands.
