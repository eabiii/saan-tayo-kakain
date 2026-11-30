# Saan Tayo Kakain — Implementation Plan

**Version:** 1.0
**Date:** 2026-08-26
**Status:** signed off · in build — see §12 Progress log
**Supersedes:** Technical PRD v0.1 (2026-07-30) where the two conflict
**Companion documents:** `CONTEXT.md` (glossary), `docs/adr/0003`–`0007`, `design/DESIGN.md`

---

## 1. What this is

The output of a grilling session over Technical PRD v0.1 and the 21 design mocks in `design/`. Twenty-four decisions were settled; five of them change the architecture materially. This plan is the working copy — amend it here, and re-sync the archive at merge-request time.

Almost nothing was wrong with the PRD's *mechanism*. The schema, the access-control sketch, the `lib/domain` boundary and the cache-key design were sound. What broke were **claims**: a cache the terms of service forbid, an explanation for what was actually a random draw, a memory feature built on storage that gets deleted weekly, a swipe mechanic present in no screen, and a 60-second budget for a process containing four other people.

### What's new / what's replaced

| Replaced | With | Where |
|---|---|---|
| `places_cache` + `search_cache` fronting Google | Owned Postgres Corpus; Google called once, on the Pick | ADR-0005 |
| Session in `localStorage` | Refresh token in a server-set HttpOnly cookie; access token in memory | ADR-0004 |
| Softmax sampling over top N, persisted seed | Argmax over a deterministic score | ADR-0006 |
| Six mood weight presets (30 coefficients) | Six named mood rules over one universal weight vector | ADR-0006 |
| "Borda-style" group reconciliation (unspecified) | Score once per Participant, sum; hard constraints never summed | ADR-0006 |
| `vetoes text[]` (distaste + allergies) | `participants.avoid[]` soft + `profiles.dietary[]` hard | §4 |
| Open question: per-user or per-group memory | Personal Visits; group view is a derived count | ADR-0003 |
| `sessions.output_mode` | Cut | §4 |
| "No PostGIS" | PostGIS required | ADR-0005 |
| Mobile-first only | Fully responsive | §5 |
| "< 60s session start to pick" as an engineering budget | App-attributable time as the budget; wall-clock as a product metric | §7 |

---

## 2. Architecture

```
┌──────────────────────────────────────────────┐
│  Browser (PWA · mobile and desktop)          │
│  Next.js App Router · React · Tailwind       │
│                                              │
│  ├─ Supabase client (RLS reads + Realtime)   │
│  │    access token: IN MEMORY ONLY           │
│  └─ fetch() ──────────────────────────────┐  │
└───────────────────────────────────────┬───┼──┘
       refresh token: HttpOnly cookie   │   │
              ┌─────────────────────────▼───▼────┐
              │  Next.js route handlers (sin1)   │
              │  · session token exchange        │
              │  · Session CRUD · Pick · Re-roll │
              │  · Google enrichment (Pick)      │
              │  · OG image + meta for /join     │
              └──────┬──────────────────┬────────┘
                     │                  │
     ┌───────────────▼──────┐   ┌───────▼──────────────────┐
     │ Google Places (New)  │   │ Supabase Postgres        │
     │ ONE Details call for │   │ + PostGIS                │
     │ a resolved Pick,     │   │ · owned places corpus    │
     │ or Text Search to    │   │                          │
     │ resolve the Pick.    │   │                          │
     │ Displayed, never     │   │ · sessions/participants  │
     │ stored.              │   │ · picks · visits         │
     └──────────────────────┘   │ · Auth · Realtime · RLS  │
                                └──────────────────────────┘
                                          ▲
                            monthly ──────┘
                            corpus import (Overture) + Submissions
```

**The dependency arrow inverted.** The PRD treated Google as the source of truth with Postgres as a cache in front of it. Postgres is now the source of truth and Google is a live enrichment call on exactly one record. If that record has no retained Google Place ID, Text Search near its Corpus coordinates resolves it; only a unique name-and-distance match is enriched and only its Google Place ID is retained. The terms-of-service problem, the cost problem and the cuisine-taxonomy problem all dissolve in that flip.

---

## 3. Selection algorithm

Lives in `lib/domain/selection/` with zero framework imports, enforced by an ESLint import rule.

```
for each candidate place:
    total = 0
    for each participant p:
        if any(p.person.dietary) conflicts with place:  return -Infinity   # global, never relaxed
        s  = base(place)                    # one universal weight vector
        s  = applyMoodRule(s, p.mood, place)
        s -= avoidPenalty(place, p.avoid)
        s += cuisineBonus(place, p.cuisines)
        total += s
    place.score = total

pick = argmax(scores)                       # deterministic. No sampling, no seed.
persist top 5 as picks rank 0..4            # re-roll walks this list
```

### The six mood rules

| Mood | Rule (applied inside that Participant's own contribution) |
|---|---|
| Tipid Mode | Heavy penalty above price band 2 |
| Gutom na Gutom | Penalty for non-full-meal venues; distance weight ×0.5 |
| Masarap Lang | Quality weight ×2 |
| Something New | Novelty weight ×3 |
| Mabilis Lang | Penalty for non-quick-service; heavy penalty beyond 500m |
| Comfort Food | Boost places any present Participant previously marked `loved` |

**Novelty** = the share of the present Party with no Visit to that Place. After argmax this is the only source of variation in the system.

**Only `profiles.dietary` eliminates.** Mood rules and Avoids are penalties inside one person's contribution, which makes an empty candidate set structurally impossible.

---

## 4. Data model changes from PRD v0.1

```sql
profiles
  + dietary       text[] default '{}'   -- persistent, HARD exclusion
  -- avatar is generated from initials + hash(id); no avatar_url column

sessions
  ~ join_code     text unique NULL      -- was NOT NULL; minted lazily on first Share
  + expected_size int not null          -- the declared Party; drives "3 of 5 ready"
  - mode                                -- derivable from expected_size
  - output_mode                         -- cut
  ~ expires_at    = created_at + 12h    -- was 3h; expiry is a status, never a delete
  ~ radius_m      ∈ {500, 1500, 5000}   -- Lakad / Malapit / Sakay

participants
  ~ vetoes → avoid text[]               -- session-scoped, SOFT
  ~ mood          text not null         -- single-select, enforced

picks
  - seed                                -- argmax; nothing to reproduce
  ~ rank          0..4 persisted        -- re-roll descends this

visits
  + confirmed_at  timestamptz not null  -- Arrival. Created here.
  ~ sentiment     text null             -- may never be given
  + rated_at      timestamptz null
  ~ session_id    ... on delete set null -- history outlives everything

places                                   -- replaces places_cache
  owned corpus, PostGIS geography column, monthly refresh
  cuisines[] normalised by the LLM enrichment job onto the closed set of 8

  -- search_cache: deleted. We query our own data.
```

**Closed cuisine taxonomy (8):** Filipino · Japanese · Korean · Chinese · Western · Fast Food · Cafe · Desserts. No `+ More` — an open taxonomy means corpus rows the interface cannot filter on.

**Access control.** `confirm_arrival(session_id)` is `SECURITY DEFINER` and writes a Visit for every Participant who submitted. It must take **only** the session id and derive everything else — accepting a list of user ids or place ids from the client would make it an arbitrary-write primitive with a friendly name. Group "already tried" is served by a definer function returning **counts, never rows**.

---

## 5. Design changes required

The mocks and the PRD were written against different products. What follows is the **consequence** of the decisions above, not a design dictate: the decisions are settled, but how a screen expresses one is design's call. Where an item below says "remove X", the binding part is *the decision that made X false* — solve it a better way and the item is satisfied. Screens remain subject to change.

**Copy that promises something the app does not do**
- Delete all swipe/vote/match copy from both desktop homes: `"Start Swiping"`, `"swipe on cravings"`, `"start voting"`, `"You and 2 others voted for this"`.
- Rename the `"Match!"` badge on `the_big_reveal_2` — with no vote behind it, it asserts something untrue.
- `"Carlo, Bea, and 3 others from your group have eaten here"` → `"4 of you have eaten here"`. Same for `"Group Total: Tried 5 times"` and the `"Decided with:"` rosters.
- `"remember your … dietary restrictions"` must match whatever actually ships.

**Consistency conflicts to resolve**
- Mood labels: three label sets across four mocks → **Tipid Mode · Gutom na Gutom · Masarap Lang · Something New · Mabilis Lang · Comfort Food**.
- Mood selection: two mocks allow multi-select → single-select everywhere.
- Cuisine chips: four different lists → the closed 8.
- Sentiment: capture is `loved`/`ok`/`bad`; history displays "Loved"/"Liked"/"Ok" → three values, one label set.
- Join code: `MANILA99` / `KAIN-123` → 6-char Crockford base32, e.g. `K7M2QX`.
- Radius: discrete `1/3/5km` vs continuous `0.5–5` → **Lakad 500m · Malapit 1.5km · Sakay 5km**.
- Nav: three different shells → **Kain / History / Profile**, identical on both platforms.

**Screens that must change**
- Un-disable `PICK FOR US!` (gating is advisory; disabled only at zero submissions).
- Add lock treatment to `Re-roll` for joiners — host-only, like the initial Pick.
- Remove the `"Add to favorites"` toggle from `busog_na_ba` (a favorite is `sentiment='loved'`).
- Remove the notification bell from all three mocks — no push in v1.
- Remove the driving/traffic half of the bento bar on `kainan_details_mobile`.
- Remove the draggable radius circle from `set_your_location_desktop`.

**Screens that do not exist yet and must be designed**
- Expired-link dead end ("Tapos na ang session na 'to" → start a new one, same area).
- Profile screen — display name and persistent Dietary restrictions.
- Avoid chips on the mood screen.
- Lobby connection state: live / reconnecting / stale-with-timestamp.
- Remove-a-visit affordance on History.
- Desktop layouts for the Reveal, kainan details, host lobby and post-meal confirm (currently `md:hidden`). **The Reveal needs its own choreography, not a reflow.**

**Design system**

`design/DESIGN.md` is the token source of truth, in two layers:

- **Layer 1 — MD3 roles, verbatim from DESIGN.md.** All 47 colour tokens, the Lexend/Be Vietnam Pro type scale, `rounded`, and `spacing`. The PRD's §4.5 token proposal is superseded; do not reintroduce `--color-ink` / `--color-accent`.
- **Layer 2 — product states, aliasing layer 1.** `--color-tried`, `--color-open`, `--color-sulit`. MD3 names describe *roles*; `bg-tertiary-container` does not tell a reader it means "already tried".

Conflicts found between DESIGN.md and PRD v0.1, resolved in DESIGN.md's favour:

| Item | PRD v0.1 | DESIGN.md | Resolution |
|---|---|---|---|
| Minimum touch target | 44px | `touch-target-min: 48px` | **48px** |
| Token vocabulary | §4.5 custom semantic names | MD3 roles | **MD3 + alias layer** |

Gaps DESIGN.md must close before Phase 0:

- **No green exists in the palette**, yet the prose specifies "Success (Pandan)" for "Open Now" and confirmation states, and Pandan chips on restaurant cards. Needs adding.
- **No token for the already-tried indicator**, the product's most distinctive state.
- **Contrast sits at the AA floor on two pairs**, against DESIGN.md's own stated sunlight-legibility requirement: `secondary-container`/`on-secondary-container` (the Mango chip) at **4.57:1**, and `primary-container`/`on-primary-container` at **4.54:1**. The rest of the palette is strong — `on-surface-variant` is 8.92:1, `primary` 11.09:1 — so these two are outliers worth darkening.
- **Light mode only.** Correct for the sunlight brief, but record it as a decision rather than an omission, and set `color-scheme: light` so the browser doesn't auto-invert form controls.

Other notes:

- **Two font families** (Lexend + Be Vietnam Pro) are unbudgeted against §7. Subset to Latin, `font-display: swap`, self-host or preconnect, and measure before Phase 8.
- The thumb-zone rule and `safe-area-bottom: 80px` are *phone* rules. On desktop a fixed full-width bottom bar reads as a cookie banner; the desktop mocks already use right-aligned `md:w-auto` buttons.
- On desktop, geolocation is Wi-Fi/IP-derived and often wrong by kilometres. Invert the location screen's ordering: search box primary, detection a hint.
- Google-attributed surfaces need a code-level boundary (a wrapper component), not a convention — Google content must never render beside a non-Google map.

---

## 6. Feature flags

**No flag system in v1.** This is greenfield with no users, and progressive rollout is what a flag platform is *for*; without users, a flag is a deploy with extra steps and cleanup debt from day one.

**Two environment kill switches**, which are a different thing — they exist for the incident, not the rollout:

| Switch | Off behaviour | Why it exists |
|---|---|---|
| `ENRICH_WITH_GOOGLE=false` | Reveal falls back to Corpus-only data; no live hours or rating | Caps a runaway bill or a terms dispute without a deploy |
| `REALTIME_ENABLED=false` | Lobby falls back to refetch-on-focus | The async lobby rejected in ADR-0007 is the incident plan |

Both degrade the product; neither breaks it. That is the bar for a kill switch.

---

## 7. Performance budget

The 60-second figure measures **app-attributable time only** — cold load, interactions, pick render. Group mode's critical path contains four other people opening Messenger, which is not yours to optimise; a budget nobody can move gets ignored and then deleted.

| Metric | Target | Scope |
|---|---|---|
| LCP on 4G | < 2.0s | mobile |
| LCP | < 1.5s | desktop |
| Initial JS, gzip | < 150KB | mobile |
| Initial JS, gzip | < 220KB | desktop |
| Joiner: link tap → mood submitted | < 15s | **the number that decides whether group mode works** |
| Pick response | < 400ms | server |
| Reveal animation | ≤ 2.0s | both |

Wall-clock time from session creation to Pick is tracked in PostHog, segmented solo/group — **watched, not budgeted**.

---

## 8. Build order

| Phase | Deliverable | Status |
|---|---|---|
| 0 | Repo, Tailwind + shadcn + token layer from `design/DESIGN.md`, Supabase project, schema, RLS, `lib/domain` ESLint boundary | **Done** — live project and migrations verified 2026-09-02 (§12) |
| 0.5 | **Corpus spike** — FSQ OS vs Overture vs Google over three real barangays. Gates Phase 1 | **Done** — Overture chosen; 80% against Google in Kapitolyo (§12, ADR-0005 §Update) |
| 1 | Corpus import + PostGIS radius query + cuisine normalisation onto the closed 8, **keyed off names, not provider categories** | **POC done and live-verified** — bounded BGC, Poblacion and Kapitolyo imported; broad ingestion and monthly refresh deferred |
| 2 | Solo flow end to end: location → Mood → Pick → Reveal, incl. Google enrichment on the Pick and the attribution boundary | **Done** — production-shaped BGC/Poblacion/Kapitolyo flow, persisted top-five Picks, one-shot enrichment and Re-roll (§12) |
| 3 | Selection algorithm: six mood rules, per-Participant summing, dietary gate. Unit tests throughout | **POC done** — deterministic top-five ranking and unit coverage |
| 4 | Identity: anonymous auth on the cookie mechanism, verified on a real iOS device **and inside Messenger's in-app browser** | **Partially complete** — cookie bootstrap and in-memory refresh landed and passed local integration; real-device validation remains mandatory |
| 5 | Group sessions: create, share, join, lobby, Realtime, connection states, advisory gating, host-only pick and re-roll | Not started |
| 6 | Memory: arrival, visits, already-tried counts, history, sentiment prompt on next open | Not started |
| 6.5 | **Submissions** — `places.status`, dedup check, `submit_place`, promotion inside `confirm_arrival`, the dietary fail-closed gate, and the *"Wala dito? Idagdag."* flow | Not started · ADR-0008 |
| 7 | Desktop layouts for the four missing screens; responsive pass | Not started |
| 8 | Share polish: OG image, PWA manifest, offline shell | Not started |
| 9 | Analytics, Sentry, performance pass against §7 | Not started |

Phases 2–3 before group is deliberate and unchanged from the PRD's reasoning: solo exercises the whole pick pipeline without coordination complexity, and under the single-session model it genuinely is the same pipeline.

Identity (4) moved **before** group mode, because the cookie mechanism is load-bearing for joiners and the Messenger in-app browser is the highest-uncertainty item in the build.

Submissions (6.5) cannot come earlier: attribution needs identity (4), the Session-scoped visibility rule needs group Sessions (5), and promotion is a change to `confirm_arrival`, which lands in 6. It sits inside v1 and ahead of the polish phases because the ~20% long-tail gap is the product's problem, not a nice-to-have.

---

## 9. Testing

- **Unit (Vitest):** each of the six mood rules, per-Participant summing, the dietary gate, avoid penalties, novelty, re-roll list descent, join-code generation and normalisation. All plain input/output assertions — argmax removed every statistical test and every seed.
- **Integration:** route handlers against a local Supabase; RLS verified from an unprivileged client; `confirm_arrival` verified to reject forged session ids and to write exactly the expected Visit rows.
- **E2E (Playwright):** joiner cold-open; multi-participant lobby with concurrent submissions; **socket drop and recovery, asserting the stale-state UI actually appears**; expired-link dead end.
- **Manual, on real devices, early:** iOS Safari 7-day storage behaviour, Messenger in-app browser identity persistence, add-to-home-screen. These cannot be automated and are where the identity model actually lives or dies.

### POC Places acceptance

- `scripts/corpus/verify-poc.sql` fails any representative area with 20 or fewer Sakay candidates and any Corpus row outside the closed Cuisine or Dietary taxonomies.
- **Passed against a disposable Supabase project on 2026-09-05:** all three representative areas had more than 20 Sakay candidates and the query returned no taxonomy failures.
- Domain tests rank 75 Sakay candidates, exercise realistic Avoid and Dietary reductions, cover every Mood rule, and persist only the deterministic top five.
- Provider tests require name-and-distance validation, reject ambiguous resolution to a Corpus-only Reveal, and prove the only persistence callback carries a Corpus Place ID and Google Place ID.
- Every Google call emits its Session, request kind, SKU, resolution and persistence outcome, and list-price estimate. Phase 9 will route the structured event to PostHog and add the spend alert.

---

## 10. Risks and open items — clear before merge

- [x] **Corpus coverage for Metro Manila is unverified.** Discharged by the Phase 0.5 spike. Overture: 66,326 Metro Manila eateries against OSM's 12,179, and 16/20 (80%) against a Google-derived name list in Kapitolyo, clearing the pre-registered 70% threshold.
- [ ] **The carinderia tier is a classification problem, not a coverage problem** — the earlier framing was wrong. Overture has no carinderia category, so 67 local-tier Places across the three barangays scatter into seven generic buckets, two of which a category filter would discard (`event_or_party_service`, `supplier_or_distributor`). **Phase 1 normalisation must key off names.** Verify on a name-keyed sample before the closed-8 mapping is locked.
- [ ] **The 80% is a ceiling, not a floor.** Ground truth was Google Maps, so it measures overlap and not reality; the sample failed to stratify (the intended local-tier half returned coffee shops and a bar) and only four genuinely carinderia-tier names were tested. Re-run against a `carinderia`/`silog` term search in a residential barangay before treating the tier as measured.
- [ ] **Submission dedup quality is unproven.** 150m + `jaro_winkler ≥ 0.85`. The spike's own false positive (`1C Coffee` ↔ `Pickup Coffee`, 0.835) sits just under it — thin margin. A missed duplicate splits a Place's Visit history permanently.
- [ ] **The promotion threshold of 3 Arrivals is a guess.** Nothing measured it. Instrument how many Submissions reach it and how long they take.
- [ ] **Submissions have no moderation surface.** `'rejected'` is a status nothing sets. Acceptable at launch scale; revisit if abuse volume appears.
- [ ] **The dietary fail-closed gate costs real users access.** A Person with any Dietary restriction never sees a pending Submission. Correct direction to fail (see ADR-0008) but confirm the product agrees before Phase 6.5 ships.
- [ ] **Messenger's in-app browser may defeat the cookie identity.** Test on a real device before Phase 5. If it uses an ephemeral jar, joiners are new anonymous people every time and the memory feature silently fails for the primary channel.
- [ ] **Identity-linking id stability is undocumented** by Supabase. Verify empirically before anything depends on it — if the id changes on link, every Visit is orphaned.
- [ ] **Never run the vendor's suggested cleanup of anonymous users older than 30 days.** Add a comment where it would plausibly be added.
- [ ] **Google attribution and the non-Google-map co-location rule** now have a code-level boundary component. Integrate it into the Phase 2 Reveal and check that the terms are still current at launch (ToS last modified 2026-06-23; service terms 2026-06-10).
- [ ] **Corpus staleness** — closed establishments. `businessStatus` on the Pick catches the worst; decide the refresh cadence and whether users can report a closure.
- [ ] **Mood rules will be wrong at first.** Instrument re-roll rate per mood; the trigger to revisit is a rate concentrated in one specific mood.
- [ ] **iOS PWA quirks** — Realtime on a backgrounded Safari tab, add-to-home-screen. Test in Phase 5, not at the end.
- [x] **`lib/domain` purity** — `no-restricted-imports` boundary in `eslint.config.mjs`, verified against a deliberate `next/server` probe before there was anything real to violate it.
- [ ] **DESIGN.md has no green**, though its prose specifies Pandan for "Open Now" and confirmation. A **provisional** ramp is in `globals.css` marked `PROVISIONAL`; get the real values from design before Phase 2 ships a chip.
- [ ] **DESIGN.md has no already-tried token.** Provisionally aliased to `tertiary-fixed`; same deadline.
- [ ] **Two colour pairs sit at the AA floor** (4.57:1 and 4.54:1) against a stated sunlight-legibility requirement. Ask design to darken the `on-*-container` values.
- [ ] **Two font families are unbudgeted.** Measure Lexend + Be Vietnam Pro against §7 before committing to both.
- [x] **shadcn defaults shipping as-is.** Token layer landed in `app/globals.css` before any screen. `shadcn init` is deliberately never run (it rewrites the CSS); `components.json` is hand-written and `components/ui/README.md` carries the retokenising table.
- [ ] **ADR-0001 and ADR-0002 were reconstructed retrospectively** from PRD v0.1's inline rationale. Their *considered alternatives* are inferred, not recorded — confirm with whoever made the calls, or accept them as-is and drop this item.
- [ ] **Two-person sessions leak by arithmetic** — "1 of you has eaten here" identifies the other person. Accepted; confirm the product agrees.
- [ ] **Cost monitoring from day one.** The provider adapter emits request kind, SKU, resolution outcome and list-price estimate. Connect that event to PostHog and alert on spend per Session in Phase 9; the free cap is 1,000 Enterprise events/month, not 10,000, and it does not pool across SKUs.

---

## 11. Out of scope

Carried into the Code-Review hand-off comment so reviewers and PO see the boundary.

- **Swiping, voting, matching.** Rejected — it hands the decision back to the group, which is the problem the product exists to solve.
- **Persistent crews / named barkadas.** No crew entity. Group memory is a derived count. Additive migration later if a retention thesis justifies it.
- **Account linking, email or OAuth.** Anonymous only in v1; a new phone means starting over.
- **Push notifications.** No infrastructure; the bell icon in three mocks is aspirational. Sentiment is prompted on next app open.
- **Interactive/pannable maps.** Static images only.
- **Live driving time and traffic.** `Open in Maps` does this properly and free.
- **Avatar uploads.** Generated from initials and a hashed palette colour.
- **List output mode.** Cut.
- **A feature-flag platform.** Two env kill switches instead.
- **Countdown timers.** Expiry is silent; a ticking clock adds pressure the product does not need.
- **Marketing landing page content beyond a rewrite** of what the two desktop homes already contain.
- **Bulk or manual corpus curation.** Surveying barangays, cleaning imported rows by hand, running a moderation queue. **User Submissions are in v1** (Phase 6.5, ADR-0008) — this line covers everything *around* them that a maintainer would have to do by hand.
- **Google as a live discovery fallback** when a candidate set comes back thin. Display-only and arguably inside §14.3, but it reintroduces per-session Search cost and a terms question the owned corpus was built to avoid.

---

## 12. Progress log

Append-only. One entry per working session: what landed, what it changed in this
plan, and anything that deviated from it.

### 2026-08-27 — Phase 0

**Landed**

| Area | What |
|---|---|
| Repo | Next.js App Router, TypeScript `strict`, Tailwind v4, ESLint. `npm run lint` / `typecheck` / `test` / `test:e2e` |
| Token layer | `app/globals.css` — layer 1 is DESIGN.md's 47 MD3 roles, type scale, `rounded`, `spacing`, elevation and motion verbatim; layer 2 is `--color-tried` / `--color-open` / `--color-sulit`. `color-scheme: light`. `prefers-reduced-motion` handled globally |
| Type | Lexend + Be Vietnam Pro via `next/font/google` — self-hosted, Latin-subset, `display: swap`. Addresses part of the §7 font risk; still unmeasured |
| shadcn | `components.json` hand-written; `shadcn init` deliberately never run. `components/ui/README.md` carries the shadcn→MD3 retokenising table |
| Domain boundary | `no-restricted-imports` over `lib/domain/**` blocking `next`, `react`, `@supabase/*`, `@/components/*`, `@/lib/supabase/*`. Verified with a deliberate `next/server` probe, which errored, then deleted |
| Domain vocabulary | `lib/domain/types.ts` — Mood (6), Cuisine (8), Reach (3 named), Sentiment (3), Dietary, `Place`, `Person`, `Participant`. Every name traced to `CONTEXT.md` |
| Schema | `supabase/migrations/20260827195401_schema.sql` — PostGIS, `profiles.dietary`, lazy `join_code`, `expected_size`, no `mode` / `output_mode` / `seed`, `radius_m` checked to {500, 1500, 5000}, `participants.avoid`, owned `places` corpus with a GiST index, `visits.session_id on delete set null` |
| Access control | `20260827195402_rls.sql` — `visits` readable by owner only, with **no insert policy**; `20260827195403_functions.sql` — `confirm_arrival`, `already_tried_counts`, `candidates_for_session`, each taking only a session id and deriving the rest |
| Verified | `eslint` clean · `tsc --noEmit` clean · `vitest` 3/3 · `next build` clean |

**Deviations from this plan**

- **Next.js 16, not 15.** `create-next-app@latest` now scaffolds 16.3.3. Satisfies the PRD's "15+"; no decision in this plan depends on a 15-only behaviour. Noted rather than pinned back.
- **Pandan green and the already-tried token are provisional.** Both are marked `PROVISIONAL` in `globals.css` with a pointer to §10. Phase 0 would otherwise have delivered nothing while waiting on design. They must be replaced before Phase 2 renders a chip.

**Not done in Phase 0**

- **The live Supabase project.** Creating it needs the account holder. The three migrations are written and reviewable but **have never been executed**, so nothing in them is verified — the RLS policies and the three definer functions are unrun SQL until someone applies them against a real database.
- Playwright is installed but has no config and no browsers downloaded; it lands with the first E2E in Phase 2.

### 2026-09-02 — Phase 0 closed: the live Supabase project

**Landed**

| Area | What |
|---|---|
| Project | `saan-tayo-kakain`, ref `thctnwffouluecryzcev`, region `ap-southeast-1` (Singapore, matching Vercel `sin1`), Postgres 17.6 |
| Migrations | All three applied. `supabase migration list` shows matching local and remote versions — the SQL described as "unrun" in the 2026-08-27 entry has now been executed |
| PostGIS placement | Moved out of `public` into an `extensions` schema, with `search_path = public, extensions` on all four functions. Confirmed live: `places.geog` is typed `extensions.geography(Point,4326)` |
| Migration filenames | Renamed `0001_…` → `20260827195401_…`. The CLI's documented format; sequential prefixes are not confirmed to work |
| Env vars | `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`, matching current Supabase naming. Free to rename — nothing read them yet |
| Verified | Against a `db dump` of the live schema, not the push's exit code: 6 tables, RLS on all 6, 14 policies, 4 `SECURITY DEFINER` functions, GiST index on `places.geog`, `radius_m` checked to {500, 1500, 5000}, and **no INSERT policy on `visits`** |

**Deviations from this plan**

- **`supabase link` and `db push` never needed the database password.** The CLI provisions a temporary login role through the management API from the access token. The password is still required for direct `psql` connections.
- **The setup was done by hand, not by the `scripts/setup-supabase.sh` wizard.** The wizard was written first but the interactive `supabase login` needs a real TTY, so the manual path is what actually ran and what this entry records.

**Not done**

- `GOOGLE_PLACES_API_KEY` is still empty in `.env.local`. Not needed until Phase 2.
- A stray auto-created project (`sioezvolnkhzdlvywrge`) is still active and occupies the second of two free-tier project slots.
- Playwright still has no config and no browsers; unchanged from 2026-08-27.

### 2026-09-02 — Phase 0.5: the corpus spike, and ADR-0005 revisited

**Landed**

| Area | What |
|---|---|
| Corpus decision | **Overture Maps** (CDLA-Permissive). Foursquare OS Places is gated behind an account on every channel — the anonymous bucket holds only `LICENSE.txt` and `NOTICE.txt` — so the alternative ADR-0005 left open no longer exists |
| Coverage | Overture: **66,326** Metro Manila eateries against OSM's 12,179; **145** named carinderias in Metro Manila alone against OSM's 142 nationwide |
| Hand-check | 20 Google-Maps names in Kapitolyo, matched with `jaro_winkler` (≥0.90 hit): **16/20 (80%)**, clearing the pre-registered 70% threshold. Two genuinely absent, two brands with a missing branch |
| The real finding | **The carinderia tier is a classification problem, not a coverage problem.** No carinderia category exists in Overture; 67 local-tier Places scatter into seven generic buckets, including `Frankie's HQ` as `event_or_party_service` and `EA's Silog Factory` as `supplier_or_distributor`. Phase 1 normalisation keys off **names** |
| ADR-0005 | Dated update appended. Original body kept — the reasoning for the flip is unchanged; the OSM figures and the "no provider solves it" consequence are corrected |
| ADR-0008 | **New.** User Submissions: Session-scoped on write, promoted to global after 3 Arrivals. Answers the ~20% long-tail gap with first-party data |
| Vocabulary | `CONTEXT.md` gains **Submission**, **Promotion** and the Taglish **Idagdag**; `lib/domain/types.ts` gains `PlaceStatus` and `Place.submittedBy` |
| Plan | §8 gains Phase 6.5; §10's two corpus risks rewritten (one discharged, one reframed) plus four Submission risks; §11 narrowed — first-party collection is no longer out of scope |

**Deviations from this plan**

- **The spike's A/B stratification failed.** Sample A was meant to be the local tier and returned coffee shops and a bar; only four genuinely carinderia-tier names were tested (all four matched). Both samples scored 80%, which is what identical tiers look like. **The tier is not formally measured** — recorded as an open item rather than claimed as a pass.
- **"Purely Google" was re-opened and rejected a second time.** Pricing re-verified (unchanged), but the decisive new objection is the **20-result cap** on Nearby Search: a decider subtracting Already Tried, Avoid and Dietary from 20 candidates can empty the pool. Google-only would surface *fewer* discoverable Places per Session than Overture despite indexing more of them. ADR-0005's original rejection rested on terms and cost alone and did not make this argument.
- **A comment in an already-applied migration was edited** (`places.source`, dropping the dead `'fsq'`). Comment-only, so the live schema is untouched and the version is unchanged — but noted, because editing applied migrations is otherwise a smell.

**Not done**

- **No schema, functions or interface for Submissions.** All of it is Phase 6.5 work and sits behind four unbuilt phases; writing the migration now would contradict the phase table on the same page. The design is specified — `places.status` / `submitted_by`, the replaced `places_read` policy, `nearby_duplicates`, `submit_place`, promotion inside `confirm_arrival`, and the dietary fail-closed predicate in `candidates_for_session`.
- **The corpus import itself.** Phase 1 — unblocked by this entry, not started.
- Spike artefacts (DuckDB binary, `spike.db`, the truth list) were throwaway and are not in the repo. The Google-derived names stay out deliberately: ADR-0005 permits retaining `place_id` and lat/lng, not names.

### 2026-09-05 — POC Places path

**Landed:** the bounded Overture download/import pipeline for BGC, Poblacion and Kapitolyo; name-keyed normalisation onto the closed eight Cuisines; database constraints and a Sakay count check; deterministic per-Participant scoring; Pick-only Google resolution/enrichment; a Google-attributed rendering boundary; and structured request/cost observations.

**Cost correction:** full Google is about $315 at 10,000 Enterprise Search requests when the Search response feeds the Reveal directly, not necessarily $495. The hybrid path is about $180 when every Pick has a retained Google Place ID and up to $315 when every Pick needs Text Search. The POC records the actual mix.

**Live verification:** the current public Overture extracts accepted 1,533 records for BGC, 2,066 for Poblacion, and 1,479 for Kapitolyo. All three were applied to a disposable Supabase project. `scripts/corpus/verify-poc.sql` returned no failures, confirming more than 20 Sakay candidates around every representative centre and no values outside the owned Cuisine or Dietary taxonomies.

**Still deferred:** broad Metro Manila ingestion, monthly refresh automation, the Phase 2 Reveal integration, and PostHog alerting.

### 2026-09-06 — Phase 2: Solo Pick and Reveal

**Landed:** the cookie-backed anonymous Person bootstrap; in-memory access-token provider; supported-area and preference validation; solo Session creation; deterministic, idempotent top-five Pick persistence; active-rank restore; atomic Re-roll; one-shot Google enrichment with timeout and closed-Place fallback; responsive Location, Mood and Reveal screens; public Terms and Privacy drafts; and mobile/desktop Playwright coverage. `confirm_arrival` now resolves the Place at the active rank. Direct Participant insertion into an unshared Session was tightened after the integration pass exposed that a known Session UUID could otherwise manufacture membership.

**Verified:** ESLint and strict TypeScript clean; 40 unit tests; six pgTAP database assertions against local Supabase; six Chromium E2E scenarios across mobile and desktop; and a production webpack build. A local route pass proved durable Person identity with refresh-token rotation, the exact three-field auth response, HttpOnly/SameSite/Path/max-age cookie flags, idempotent Pick retries, Corpus-only reload, enrichment `200 → 409`, forged Session `404`, non-Host Re-roll `403`, concurrent Re-roll ranks `1,2`, and exhaustion at rank 4. The seeded local Pick recorded `Server-Timing: pick;dur=279.8`, below the 400 ms target without making CI depend on wall-clock timing.

**Still required:** production anonymous sign-in must be enabled; the Phase 4 iOS Safari and Messenger real-device checks remain open; and the Terms/Privacy drafts require product and legal review before public deployment. The provisional-color risk remains: opening state is neutral text inside the attributed surface, so Phase 2 ships no green status chip. Broad Metro Manila ingestion and monthly refresh remain deferred.

**Environment note:** Next's default Turbopack build panicked in this container because its CSS worker was forbidden from binding a local port. The same production build passed under webpack. Chromium also needed its Linux shared libraries supplied from temporary packages because non-interactive sudo is unavailable; all six browser cases then passed.

### 2026-09-06 — Phase 2 worktree review follow-up

**Addressed:** refresh-token rotation now survives a failed Profile upsert; Pick, enrichment, and Re-roll share one Participant/Host authorization boundary; desktop Location prioritises manual area selection; phone decision actions stay in the thumb zone; the app shell carries Kain / History / Profile navigation; and Reveal now uses separate phone and desktop choreography. History and Profile routes expose honest placeholder states without claiming their later phases are complete.

**Coverage added:** a regression test fixes the identity failure path, and `npm run test:integration` exercises the real route handlers against local Supabase while asserting unprivileged RLS, forged Session rejection, idempotent Pick, Host-only Re-roll, and Visit privacy. The integration pass remains pending in a Docker-enabled environment; this WSL instance cannot inspect the local Supabase containers. Eight mobile/desktop Chromium scenarios passed after supplying browser libraries from temporary, non-root packages.
