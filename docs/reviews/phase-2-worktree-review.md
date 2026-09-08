# Phase 2 worktree code review

**Reviewed:** 2026-09-06
**Fixed point:** `HEAD` (`d85f9b0afc600ba719650de63f03cd706db6126c`)
**Scope:** Complete worktree, including tracked and untracked changes
**Spec:** Current working copy of `PLAN.md`

## Standards

1. **High — identity durability violation:** After `refreshSession()` rotates the refresh token, a Profile upsert failure returns before setting the new cookie. The next bootstrap may create a new Person and orphan Visit history, violating ADR-0004. See `app/api/auth/session/route.ts:31`.

2. **Medium — desktop location priority:** Geolocation remains the primary control. `PLAN.md` requires manual search or selection to be primary on desktop, with detection as a hint. See `components/kain/kain-wizard.tsx:107`.

3. **Medium — desktop Reveal is only a reflow:** Desktop changes spacing, typography, and action alignment but retains the mobile structure and animation. The plan explicitly requires distinct desktop choreography. See `components/reveal/reveal.tsx:81`.

4. **Medium — required navigation is absent:** The new Home, Kain, and Reveal surfaces do not provide the settled **Kain / History / Profile** navigation. See `app/page.tsx:5`, `components/kain/kain-wizard.tsx:99`, and `components/reveal/reveal.tsx:81`.

5. **Medium — phone thumb-zone violation:** `Tuloy` and `Piliin na!` remain ordinary flow content after potentially tall controls instead of a bottom-third phone affordance. See `components/kain/kain-wizard.tsx:155`.

6. **Judgement call — duplicated authorization logic:** Identity, Session lookup, not-found handling, and Host authorization repeat across the Pick, enrichment, and Re-roll handlers. A shared helper would prevent status, copy, and security behavior from drifting.

## Spec

1. **Medium — Desktop Location violates the specified interaction priority.** The plan says, “On desktop… Invert the location screen's ordering: search box primary, detection a hint” (`PLAN.md:213`). The desktop view instead leads with an emphasized “Gamitin ang location ko” action, while manual areas remain secondary (`components/kain/kain-wizard.tsx:107`). This conflicts with marking Phase 2’s responsive Location flow done.

2. **Medium — Desktop Reveal lacks the required choreography.** The plan says, “The Reveal needs its own choreography, not a reflow” (`PLAN.md:187`). The implementation shares one structure and entrance animation across phone and desktop; desktop changes only padding, font sizes, and action alignment (`components/reveal/reveal.tsx:81`). Either implement the desktop choreography or leave it explicitly deferred.

3. **Medium — Required route-handler integration coverage is absent.** The test plan requires, “Integration: route handlers against a local Supabase; RLS verified from an unprivileged client” (`PLAN.md:279`). The Playwright suite intercepts every auth, Session, Pick, Re-roll, and enrichment endpoint (`e2e/solo-flow.spec.ts:27`), while the pgTAP test exercises database functions only. The progress note cites an ad-hoc local route pass, but there is no repeatable integration test protecting the route and RLS path.

## Summary

Standards: 6 findings; worst issue is possible loss of durable Person identity after refresh-token rotation. Spec: 3 findings; the missing repeatable route-handler and RLS integration coverage leaves the production-shaped path unprotected.

The repository did not contain `docs/agents/issue-tracker.md` during this review. This did not block the review because `PLAN.md` was explicitly supplied as the spec and the range contained only worktree changes.

## Resolution

Addressed in the worktree on 2026-09-06:

- Rotated refresh tokens are now persisted even when Profile setup fails, with a regression test for the failure path.
- Desktop Location leads with manual area selection and treats geolocation as a secondary hint.
- Reveal has separate phone and desktop layouts and entrance choreography; reduced motion still lands immediately.
- The shared shell now provides Kain / History / Profile navigation, with honest placeholder states for the unfinished History and Profile features.
- Phone `Tuloy` and `Piliin na!` actions are fixed inside the bottom thumb zone and revert to right-aligned flow actions on desktop.
- Participant and Host authorization is centralized for Pick, enrichment, and Re-roll handlers.
- A repeatable local-Supabase route integration suite now covers actual handlers, unprivileged RLS reads and writes, idempotent Pick, forged Session access, Host-only Re-roll, and Visit privacy.

The route integration suite still needs an execution pass in a Docker-enabled environment; this WSL environment cannot start or inspect the local Supabase containers. The ordinary E2E suite passed after Chromium's Linux libraries were supplied from temporary, non-root packages.
