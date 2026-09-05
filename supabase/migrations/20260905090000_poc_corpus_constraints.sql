-- POC Corpus provenance and closed taxonomies. The import remains bounded to
-- representative areas; broad Metro Manila refresh automation is deferred.
alter table places
  add column corpus_area text,
  add column normalisation_version int not null default 1;

alter table places add constraint places_cuisines_closed check (
  cuisines <@ array[
    'filipino', 'japanese', 'korean', 'chinese',
    'western', 'fast-food', 'cafe', 'desserts'
  ]::text[]
);

alter table places add constraint places_dietary_conflicts_closed check (
  dietary_conflicts <@ array[
    'halal', 'vegetarian', 'vegan', 'no-pork',
    'no-beef', 'no-shellfish', 'no-nuts', 'no-dairy'
  ]::text[]
);

create index places_corpus_area_idx on places (corpus_area)
  where corpus_area is not null;
