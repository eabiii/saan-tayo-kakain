-- Run after importing all three POC areas. Any returned row is a failed
-- acceptance check; no returned rows means the bounded Corpus is usable.
with areas(id, center) as (
  values
    ('bgc', extensions.st_setsrid(extensions.st_makepoint(121.0455, 14.5465), 4326)::extensions.geography),
    ('poblacion', extensions.st_setsrid(extensions.st_makepoint(121.0280, 14.5675), 4326)::extensions.geography),
    ('kapitolyo', extensions.st_setsrid(extensions.st_makepoint(121.0615, 14.5750), 4326)::extensions.geography)
), candidate_counts as (
  select a.id, count(p.id) as candidate_count
  from areas a
  left join places p on extensions.st_dwithin(p.geog, a.center, 5000)
  group by a.id
)
select 'sakay_candidate_count' as check_name, id as detail
from candidate_counts
where candidate_count <= 20
union all
select 'unknown_cuisine', p.id::text
from places p
where not p.cuisines <@ array[
  'filipino', 'japanese', 'korean', 'chinese',
  'western', 'fast-food', 'cafe', 'desserts'
]::text[]
union all
select 'unknown_dietary_conflict', p.id::text
from places p
where not p.dietary_conflicts <@ array[
  'halal', 'vegetarian', 'vegan', 'no-pork',
  'no-beef', 'no-shellfish', 'no-nuts', 'no-dairy'
]::text[];
