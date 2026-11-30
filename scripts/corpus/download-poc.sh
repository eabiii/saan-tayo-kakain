#!/usr/bin/env sh
set -eu

# Overture's CLI discovers the current release through its STAC catalog. Keep
# the downloaded GeoJSON under data/corpus/; that directory is intentionally
# ignored because the monthly release artefacts do not belong in git.
mkdir -p data/corpus

overturemaps download --bbox=121.035,14.535,121.056,14.558 \
  -f geojson --type=place -o data/corpus/bgc.geojson
overturemaps download --bbox=121.019,14.558,121.037,14.577 \
  -f geojson --type=place -o data/corpus/poblacion.geojson
overturemaps download --bbox=121.052,14.566,121.071,14.584 \
  -f geojson --type=place -o data/corpus/kapitolyo.geojson
