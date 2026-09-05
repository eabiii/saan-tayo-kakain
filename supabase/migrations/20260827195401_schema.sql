-- Saan Tayo Kakain — initial schema.
-- Reference: PLAN.md §4, ADR-0003 (personal memory), ADR-0005 (owned corpus).

-- PostGIS goes in `extensions`, not `public`: it installs ~1000 functions,
-- and anything in `public` is exposed through PostgREST. This is Supabase's
-- convention. The consequence is that every SECURITY DEFINER function below
-- must carry `extensions` on its search_path, or geography types and st_*
-- calls will not resolve.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

set search_path = public, extensions;

-- ── Identity ───────────────────────────────────────────────────────────────
-- A Person. Durable, identified by their device. Carries Dietary forever.
-- NEVER add a cron that deletes anonymous auth.users. The vendor's docs
-- suggest one; it would delete exactly the Visit histories this product
-- runs on. See ADR-0004.
create table profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text,
  -- Persistent and absolute. The only thing that eliminates a Place.
  -- Distinct from participants.avoid — see CONTEXT.md.
  dietary      text[] not null default '{}',
  created_at   timestamptz not null default now()
);

-- ── Places · the owned Corpus ──────────────────────────────────────────────
-- Our own data, refreshed on a schedule. Google is called once per Session on
-- the winning Place only, and that response is displayed, never stored:
-- their terms permit retaining place_id (indefinitely) and lat/lng (<= 30d)
-- and nothing else. See ADR-0005.
create table places (
  id              uuid primary key default gen_random_uuid(),
  -- 'overture' (the import job) | 'manual' (a Submission). 'fsq' is dead:
  -- Foursquare OS Places is gated behind an account. See ADR-0005 §Update.
  source          text not null,
  source_id       text not null,
  -- Retained indefinitely under Maps Platform ToS 3.2.3(a)(iii).
  google_place_id text,
  name            text not null,
  geog            geography(point, 4326) not null,
  address         text,
  -- Normalised onto the closed set of 8 by the offline enrichment job.
  cuisines        text[] not null default '{}',
  price_band      int check (price_band between 1 and 4),
  rating          numeric,
  rating_count    int,
  is_full_meal    boolean not null default true,
  is_quick_service boolean not null default false,
  -- Categories this Place conflicts with. A taxonomy, not verified
  -- ingredients: never surface this as an allergy guarantee.
  dietary_conflicts text[] not null default '{}',
  imported_at     timestamptz not null default now(),
  unique (source, source_id)
);

create index places_geog_idx on places using gist (geog);
create index places_cuisines_idx on places using gin (cuisines);

-- ── Sessions ───────────────────────────────────────────────────────────────
create table sessions (
  id            uuid primary key default gen_random_uuid(),
  -- Minted lazily on first Share. A solo Session never gets one.
  join_code     text unique,
  host_id       uuid not null references profiles on delete cascade,
  center        geography(point, 4326) not null,
  area_label    text,
  -- Reach: Lakad / Malapit / Sakay. Not a free number.
  radius_m      int not null check (radius_m in (500, 1500, 5000)),
  -- The Party the Host declared. Drives "3 of 5 ready".
  expected_size int not null default 1 check (expected_size between 1 and 20),
  status        text not null default 'open'
                check (status in ('open', 'picked', 'confirmed', 'expired')),
  created_at    timestamptz not null default now(),
  -- Expiry is a status, never a delete.
  expires_at    timestamptz not null default now() + interval '12 hours'
);

create index sessions_join_code_idx on sessions (join_code) where join_code is not null;

create table participants (
  session_id   uuid not null references sessions on delete cascade,
  user_id      uuid not null references profiles on delete cascade,
  display_name text,
  -- Single-select, enforced. Two mocks allow multi-select; they are wrong.
  mood         text not null
               check (mood in ('tipid', 'gutom-na-gutom', 'masarap-lang',
                               'something-new', 'mabilis-lang', 'comfort-food')),
  cuisines     text[] not null default '{}',
  -- Session-scoped and SOFT. Never merge with profiles.dietary.
  avoid        text[] not null default '{}',
  submitted_at timestamptz,
  primary key (session_id, user_id)
);

-- ── Picks ──────────────────────────────────────────────────────────────────
-- Deterministic argmax. No seed column: there is nothing to reproduce.
-- Ranks 0..4 are persisted so Re-roll walks the list. See ADR-0006.
create table picks (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references sessions on delete cascade,
  place_id        uuid not null references places on delete restrict,
  rank            int not null check (rank between 0 and 4),
  score           numeric not null,
  score_breakdown jsonb,
  created_at      timestamptz not null default now(),
  unique (session_id, rank)
);

-- ── Memory ─────────────────────────────────────────────────────────────────
-- A Visit is created on Arrival, not on rating. Sentiment is optional and
-- usually absent; nothing load-bearing may depend on it. History outlives
-- the Session that produced it.
create table visits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles on delete cascade,
  session_id   uuid references sessions on delete set null,
  place_id     uuid not null references places on delete restrict,
  confirmed_at timestamptz not null default now(),
  sentiment    text check (sentiment in ('loved', 'ok', 'bad')),
  rated_at     timestamptz
);

create index visits_user_idx on visits (user_id, confirmed_at desc);
create index visits_place_idx on visits (place_id);
