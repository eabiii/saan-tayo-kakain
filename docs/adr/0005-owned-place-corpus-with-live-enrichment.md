---
status: accepted
date: 2026-08-26
---

# Own the Place corpus; call Google only for the chosen Place

Candidate search and scoring run entirely against **our own Postgres corpus**, imported from Overture Places (CDLA-Permissive) and refreshed monthly. Google Places is called **once per Session, on the Pick**, for live rating and opening hours — displayed and never stored. A Pick with a retained Google Place ID uses Place Details; an unresolved Pick uses Text Search near the Corpus coordinates and retains only a uniquely validated Google Place ID.

## Why

The PRD's design — a `places_cache` of names, ratings, price bands, hours and categories with a 7-day TTL — is **not permitted by Google's terms**. Service Specific Terms §14.3 grants caching for *latitude and longitude only, up to 30 consecutive days*; core ToS §3.2.3(b) forbids caching anything else "except as expressly permitted", and §3.2.3(a)(iii) names the failure directly: "copy and save business names, addresses, or user reviews". Of eleven planned columns, exactly two were contractually cacheable. §3.2.3(d)(iii) separately names "a listings or directory service" as prohibited use, independent of caching.

That also removed the cost model. Ratings, rating counts, price levels and opening hours are all **Enterprise**-tier fields, and a request bills at the ceiling of its field mask — $35/1k for Search and $20/1k for Place Details, against a per-SKU free cap of 1,000/month (the pooled $200 credit ended 2025-02-28). A lean Google-only path can render a Pick directly from one Enterprise Search response: about $315/month at 10,000 Sessions after the free allowance. Search plus Details would cost about $495, but is not the floor.

Inverting the dependency solves all three problems at once. Candidate search becomes free and local, the offline cuisine-normalisation job becomes legal (it operates on data we own), and the Google bill is limited to one Pick request, independent of search radius or Party size. At 10,000 Sessions that is about $180/month when every Pick already has a Google Place ID, and up to about $315 when every Pick still needs Text Search resolution; the actual POC cost is the observed mix.

## Considered and rejected

- **Google only, terms-compliant** — caching just Place IDs and coordinates, re-fetching everything per Session. Simplest, and about $315/month at 10,000 Sessions if the Search response is rendered without a redundant Details call, but it forfeits cuisine normalisation entirely, leaving the dominant scoring term fed by provider categories the PRD itself calls "near-useless for small local places".
- **Owned corpus with no Google at all** — free and unencumbered, but forfeits live opening hours and ratings, which removes the "Open Now" chip from five screens and leaves the quality scoring term with no input.

## Consequences

- **PostGIS is required after all.** The PRD's "No PostGIS" was correct for an ephemeral cache and is wrong for a corpus queried geospatially.
- `places_cache` and `search_cache` are replaced by an owned `places` table; the geohash cache-key design largely disappears with them.
- New recurring work: a corpus import and monthly refresh, plus a staleness story for closed establishments (Google's `businessStatus` catches the worst at display time).
- The Reveal must carry Google attribution, and Google-sourced content **must not be rendered on or beside a non-Google map** (§3.2.3(e), §14.2). This is worth enforcing with a boundary in the code rather than a convention.
- **No provider solves the carinderia tier.** OSM has 142 explicitly-named carinderia/turo-turo POIs nationwide and 13.7% opening-hours completeness across Metro Manila's 12,179 eateries; Foursquare and Overture publish no PH figures at all. Which corpus is actually best for Metro Manila is unverified and unpublished — a one-day spike over three real barangays should settle it before Phase 1 locks in.

## Update — 2026-09-02

The Phase 0.5 spike ran (BGC, Poblacion, Kapitolyo). **The decision above stands unchanged**; three things underneath it do not.

### The corpus is Overture, and the choice was made for us

Foursquare OS Places is **no longer obtainable**. Every distribution channel now requires an account and a token; the anonymous S3 bucket holds `LICENSE.txt` and `NOTICE.txt` and nothing else. The Apache-2.0 licence is intact but irrelevant if the data cannot be fetched without agreeing to terms nobody has read. **Overture Maps (CDLA-Permissive)** is the corpus.

### The last consequence above was wrong in kind, not in degree

It claimed no provider solves the carinderia tier, on OSM's figures. Overture's are not comparable:

| | Metro Manila eateries | Named carinderias |
|---|---|---|
| OSM (the figure cited above) | 12,179 | 142 *nationwide* |
| Overture | **66,326** | **145 in Metro Manila alone** |

Against 20 Google-Maps-derived names in Kapitolyo, Overture matched **16 (80%)**, clearing the spike's pre-registered 70% acceptance threshold. Two names are genuinely absent; two exist as brands with a missing branch.

**The carinderia problem is a classification problem, not a coverage problem.** The rows are there. Overture's taxonomy has no carinderia concept at all, so 67 local-tier places across the three barangays scatter into seven generic buckets — including two that a category filter would discard outright: `Frankie's HQ` (a wings restaurant) filed as `event_or_party_service`, and `EA's Silog Factory` as `supplier_or_distributor`.

**Consequence for Phase 1: cuisine normalisation must key off names, not provider categories.** The offline job was always going to run on our own data; this makes its input specific.

Read the 80% as a ceiling rather than a floor. Ground truth came from Google Maps, so it measures Overture-vs-Google overlap and not reality; the sample also failed to stratify — the intended "local tier" half returned coffee shops and a bar, and only four genuinely carinderia-tier names were tested (all four matched). The tier is *not* formally measured.

### "Purely Google" was re-examined and rejected again, on a new ground

Prompted by the observation that Google Maps carries more restaurants than OSM — true, but the comparison that matters is now Google vs *Overture*, not Google vs OSM.

Pricing re-verified 2026-09-02: the pooled $200 credit ended 2025-02-28 and the replacement free tier is **per-SKU and non-pooling** — 10k Essentials, 5k Pro, **1k Enterprise**. `rating`, `userRatingCount`, `priceLevel` and `regularOpeningHours` are all Enterprise; `displayName` is Pro; only `location` and `types` are Essentials. Since a request bills at the **ceiling of its field mask**, every call that feeds the Reveal lands in the 1,000/month bucket. Nearby and Text Search Enterprise are $35/1k; Place Details Enterprise is $20/1k. At 10,000 Sessions after the allowance, pure Google is about $315 if it renders the Search response directly, while this design ranges from about $180 for already-resolved Picks to $315 for unresolved Picks. The free tier covers roughly **1,000 Sessions/month**, either way.

The terms position is also unchanged: §14.3 still permits `place_id` indefinitely and lat/lng ≤30 days and nothing else, so a Google-only build has no corpus, and with no corpus the cuisine normalisation that fixes the classification problem above becomes illegal rather than merely unbuilt.

**The new objection, which this ADR did not make and should have:** Nearby Search returns **at most 20 places**; Text Search reaches 60 across three separately-billed pages. The Sakay preset is a 5km radius over thousands of Metro Manila eateries. A decider that subtracts Already Tried, Avoid and Dietary from a 20-place pool can empty it, and an empty pool is the worst outcome this product has. **Google-only would surface fewer discoverable Places per Session than Overture despite indexing more of them.** This is an architectural objection, and it does not go away if the price does.

### What remains unsolved

The ~20% long-tail gap is real, and it is exactly the tier the product exists to serve. It is answered by first-party Submissions rather than by another provider — see **ADR-0008**.

## Update — 2026-09-05

The POC keeps the production provider boundary but limits the Overture import to BGC, Poblacion, and Kapitolyo. Broad Metro Manila ingestion and automated monthly refresh remain deferred.

An Overture Place normally has no Google Place ID. For such a Pick, one Text Search is biased to a 200m circle around the Corpus coordinates. A response is accepted only when name similarity and distance both pass, and is rejected as ambiguous when the two best matches are too close. A missing, ambiguous, disabled, or failed resolution produces a Corpus-only Reveal. Only the accepted Google Place ID crosses the persistence boundary; all other Google fields remain ephemeral inside the attributed surface.

Google observability records request kind, SKU, resolution outcome, success, and list-price estimate per request. This makes the unresolved-Search versus retained-ID-Details cost mix measurable rather than assumed.

The bounded import was exercised against a disposable Supabase project on 2026-09-05. The BGC, Poblacion, and Kapitolyo extracts accepted 1,533, 2,066, and 1,479 candidate records respectively. The live PostGIS acceptance query returned no failures: every representative centre retained more than 20 Places within Sakay, and every imported Cuisine and Dietary-conflict value stayed inside the owned taxonomies. This validates the POC shape, not broad Metro Manila coverage or the deferred monthly-refresh operation.
