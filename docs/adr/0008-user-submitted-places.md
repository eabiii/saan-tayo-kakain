---
status: accepted
date: 2026-09-02
---

# Users add missing Places; a Submission is Session-scoped until it earns promotion

A Person may add a Place the Corpus does not have. It becomes a candidate **immediately, for Sessions that Person is in** — solo or group — and invisible to everyone else. After **3 distinct Arrivals** it is promoted and becomes a candidate for anyone. Submissions carry `source = 'manual'` in the same `places` table as imported rows; there is no separate submissions table and no promotion copy step.

## Why

ADR-0005's update measures Overture at 80% against Google in one Metro Manila barangay. The missing fifth is not random: it is the newest, smallest, least-mapped establishments — the carinderia tier the product exists to serve. No provider fixes this, and the one with the best coverage cannot legally be copied into a corpus.

First-party collection is the only remaining source. It is also the best one: the data is owned outright with no licence or terms attached, and it arrives from people standing in front of the Place.

**Session-scoped-first is what makes it safe without a moderator.** `places_read` is `using (true)` and `picks.place_id` is `ON DELETE RESTRICT`, so a row written straight into `places` is instantly a candidate for every nearby Session and cannot be deleted once it has been Picked. Scoping a Submission to its submitter's Sessions closes that: the submitter gets the payoff at the moment they are most invested, and a bad row reaches nobody but the barkada of the person who wrote it — who are sitting next to them.

Promotion keys off **Arrival rather than approval** because Arrival is evidence the Place exists and someone ate there. It is the same event that already feeds Novelty, so `confirm_arrival` can do the promotion transactionally and no new scheduled job is needed.

## Considered and rejected

- **Live globally on submit.** Fills the Corpus fastest and is the least code. Rejected: it hands any signed-in account a write primitive into the candidate set of strangers' Sessions, and `ON DELETE RESTRICT` means the cleanup path for an abused row does not exist.
- **A review queue — nothing live until a maintainer approves.** Best data quality. Rejected: the submitter sees nothing happen at the one moment they care, which is how you lose the contributor and the Place; and it puts a human in the critical path of a product with one maintainer.
- **Keep accepting the gap for v1** and build Submissions once usage shows which barangays return thin candidate sets. Defensible, and it was the position in `PLAN.md` §11. Rejected because the gap is not incidental to the product — a decider that cannot see the tiny place around the corner is a worse version of the thing it replaces.
- **Scrape or seed from Google to fill the gap.** Not available at any price: Service Specific Terms §14.3 permits `place_id` and lat/lng only, and core ToS §3.2.3(a)(iii) names saving business names directly.

## Consequences

- **A Submission is excluded from any Session where a Participant has a non-empty `profiles.dietary`, until it is promoted.** This is the safety-critical consequence and it fails closed deliberately. A stranger's `dietary_conflicts` tag is harmless when *present and wrong* — over-excluding costs a Place. It is dangerous when **absent**: an untagged lechon Place would never be excluded for a halal-observant Participant. `CLAUDE.md` forbids claiming "safe for your shellfish allergy"; serving an unreviewed, untagged Place into a Session with a live Dietary constraint makes that claim silently. The cost is that Persons with Dietary restrictions do not see pending Submissions. That is the correct direction to fail.
- **Deduplication is now an obligation, not a nicety.** A duplicate row splits a Place's Visit history permanently and can be Picked twice in one History. Submission is gated behind a proximity-and-name check (`ST_DWithin` 150m, `jaro_winkler_similarity ≥ 0.85` — the matcher validated in the Phase 0.5 spike, loosened from the spike's 0.90 because a false "did you mean?" costs a tap and a missed duplicate is unrecoverable).
- **No Google enrichment on a Submission.** `google_place_id` is null, so no live hours and no rating on the Reveal. This is the existing `ENRICH_WITH_GOOGLE=false` fallback path rather than a second degraded layout — and **no Google attribution renders**, because no Google content is present.
- **The promotion threshold of 3 is a guess.** Nothing measured it. Instrument how many Submissions reach it and how long they take.
- **`'rejected'` exists as a status with nothing that sets it.** There is no moderation surface in v1. Acceptable at launch scale, recorded here rather than papered over; the column is there so the eventual surface is additive.
- **Cuisine on a Submission comes from the closed set of eight.** No free text: an open taxonomy produces rows the interface cannot filter on.
- `places.source` is now `'overture' | 'manual'`. `'fsq'` is dead — see ADR-0005's update.
