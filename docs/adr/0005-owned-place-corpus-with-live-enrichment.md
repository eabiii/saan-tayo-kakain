---
status: accepted
date: 2026-08-26
---

# Own the Place corpus; call Google only for the chosen Place

Candidate search and scoring run entirely against **our own Postgres corpus**, imported from a permissively-licensed dataset (Foursquare OS Places, Apache 2.0, or Overture Places, CDLA-Permissive) and refreshed monthly. Google Places is called **once per Session, on the single winning Place**, for live rating and opening hours — displayed and never stored.

## Why

The PRD's design — a `places_cache` of names, ratings, price bands, hours and categories with a 7-day TTL — is **not permitted by Google's terms**. Service Specific Terms §14.3 grants caching for *latitude and longitude only, up to 30 consecutive days*; core ToS §3.2.3(b) forbids caching anything else "except as expressly permitted", and §3.2.3(a)(iii) names the failure directly: "copy and save business names, addresses, or user reviews". Of eleven planned columns, exactly two were contractually cacheable. §3.2.3(d)(iii) separately names "a listings or directory service" as prohibited use, independent of caching.

That also removed the cost model. Ratings, rating counts, price levels and opening hours are all **Enterprise**-tier fields, and a request bills at the ceiling of its field mask — $35/1k for Nearby Search and $20/1k for Place Details, against a per-SKU free cap of 1,000/month (the pooled $200 credit ended 2025-02-28). Without a permitted cache, the realistic floor was the cold-cache figure of roughly $495/month at 10,000 sessions, not the $55 the 80%-hit model assumed.

Inverting the dependency solves all three problems at once. Candidate search becomes free and local, the LLM cuisine-normalisation job becomes legal (it operates on data we own), and the Google bill drops to one Place Details call — about $180/month at the same volume, and independent of search radius or party size.

## Considered and rejected

- **Google only, terms-compliant** — caching just place ids and coordinates, re-fetching everything per Session. Simplest, but ~$495/month at 10k sessions and it forfeits cuisine normalisation entirely, leaving the dominant scoring term fed by provider categories the PRD itself calls "near-useless for small local places".
- **Owned corpus with no Google at all** — free and unencumbered, but forfeits live opening hours and ratings, which removes the "Open Now" chip from five screens and leaves the quality scoring term with no input.

## Consequences

- **PostGIS is required after all.** The PRD's "No PostGIS" was correct for an ephemeral cache and is wrong for a corpus queried geospatially.
- `places_cache` and `search_cache` are replaced by an owned `places` table; the geohash cache-key design largely disappears with them.
- New recurring work: a corpus import and monthly refresh, plus a staleness story for closed establishments (Google's `businessStatus` catches the worst at display time).
- The result screen must carry Google attribution, and Google-sourced content **must not be rendered on or beside a non-Google map** (§3.2.3(e), §14.2). This is worth enforcing with a boundary in the code rather than a convention.
- **No provider solves the carinderia tier.** OSM has 142 explicitly-named carinderia/turo-turo POIs nationwide and 13.7% opening-hours completeness across Metro Manila's 12,179 eateries; Foursquare and Overture publish no PH figures at all. Which corpus is actually best for Metro Manila is unverified and unpublished — a one-day spike over three real barangays should settle it before Phase 1 locks in.
