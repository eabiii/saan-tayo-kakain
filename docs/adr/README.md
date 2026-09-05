# Architecture Decision Records

One file per decision, sequentially numbered. See `~/.claude/skills/domain-modeling/ADR-FORMAT.md` for the format.

| ADR | Decision |
|---|---|
| [0001](./0001-progressive-web-app-not-native.md) | Ship a PWA, not a native app |
| [0002](./0002-nextjs-route-handlers-not-a-separate-backend.md) | Server work lives in Next.js route handlers |
| [0003](./0003-personal-food-memory-not-crews.md) | Food memory is personal; group memory is derived |
| [0004](./0004-identity-in-a-server-set-cookie.md) | Identity persists in a server-set HttpOnly cookie |
| [0005](./0005-owned-place-corpus-with-live-enrichment.md) | Own the Place corpus; call Google only for the winner · **updated 2026-09-02** |
| [0006](./0006-deterministic-scoring-moods-as-rules.md) | Deterministic scoring; moods are rules, not weights |
| [0007](./0007-realtime-lobby.md) | The lobby is realtime over WebSocket |
| [0008](./0008-user-submitted-places.md) | Users add missing Places; a Submission is Session-scoped until promoted |

**0001 and 0002 were recorded retrospectively on 2026-08-26.** They predate this log and are reconstructed from the rationale stated inline in Technical PRD v0.1. Their reasoning is recoverable from that document; their *considered alternatives* are inferred from its framing rather than from a record of the original discussion. Amend them if the actual deliberation differed.
