# POC Corpus import

The POC covers BGC (dense commercial), Poblacion (mixed use), and Kapitolyo
(residential dining). These are bounded extracts, not the monthly Metro Manila
refresh operation.

1. Install the official `overturemaps` Python client.
2. Run `scripts/corpus/download-poc.sh`. The client discovers the current
   release from Overture's STAC catalog and writes ignored GeoJSON under
   `data/corpus/`.
3. Dry-run each file before writing it:

   ```sh
   npm run corpus:import -- --input data/corpus/bgc.geojson --area bgc
   ```

4. With `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` set, append
   `--apply` to upsert the accepted rows into `places`.
5. Run `scripts/corpus/verify-poc.sql` against the target database. Each Sakay
   centre must see more than 20 Corpus Places and every imported scoring value
   must satisfy the closed database taxonomies.

The disposable-project run on 2026-09-05 passed these checks. The three dry
runs accepted 1,533 BGC records, 2,066 Poblacion records, and 1,479 Kapitolyo
records; after applying them, `verify-poc.sql` returned no failures. These
figures validate the bounded POC only, not broad Metro Manila coverage.

Cuisine, quick-service, full-meal, and explicit Dietary-conflict fields are
ours. The POC's versioned rules classify recognisable names and leave uncertain
Cuisine values empty; they never invent a category. Normalisation reads the
Place name, never Overture's categories.
The importer understands both the outgoing `categories` shape and its
`basic_category`/`taxonomy` replacement, but uses those fields only to decide
whether a feature is plausibly a Kainan.

Sources: [Overture Places guide](https://docs.overturemaps.org/guides/places/)
and [getting data](https://docs.overturemaps.org/getting-data/).
