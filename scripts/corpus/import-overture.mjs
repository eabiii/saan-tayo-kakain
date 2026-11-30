import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { normaliseCorpusName } from "../../lib/domain/corpus/normalise.mjs";

const LEGACY_EATING_CATEGORY = /(?:^|_)(?:restaurant|eatery|food|cafe|coffee|bakery|dessert|ice_cream|bar|pub|canteen|diner|pizza|burger|noodle|tea)(?:_|$)/u;

function values(value) {
  return Array.isArray(value) ? value : value == null ? [] : [value];
}

export function isEatingPlace(properties, normalised) {
  const taxonomy = properties.taxonomy ?? {};
  const categories = properties.categories ?? {};
  const providerLabels = [
    properties.basic_category,
    taxonomy.primary,
    ...values(taxonomy.alternate),
    ...values(taxonomy.hierarchy),
    categories.primary,
    ...values(categories.alternate),
  ].filter((value) => typeof value === "string");

  return providerLabels.includes("food_and_drink")
    || providerLabels.some((label) => LEGACY_EATING_CATEGORY.test(label))
    // Preserve name-recognisable local Kainan even when Overture files them
    // under unrelated categories (the exact failure found in the spike).
    || normalised.cuisines.length > 0;
}

function primaryName(properties) {
  return properties.names?.primary ?? properties.name ?? null;
}

function address(properties) {
  const first = properties.addresses?.[0];
  const value = first?.freeform ?? first?.free_form;
  return typeof value === "string" ? value : null;
}

export function featureToPlace(feature, area) {
  const properties = feature.properties ?? {};
  const name = primaryName(properties);
  const coordinates = feature.geometry?.coordinates;
  const sourceId = feature.id ?? properties.id;
  if (typeof sourceId !== "string" || typeof name !== "string"
    || feature.geometry?.type !== "Point"
    || !Array.isArray(coordinates) || coordinates.length < 2) return null;

  const normalised = normaliseCorpusName(name);
  if (!isEatingPlace(properties, normalised)) return null;

  const [lng, lat] = coordinates;
  if (typeof lat !== "number" || typeof lng !== "number"
    || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    source: "overture",
    source_id: sourceId,
    name,
    geog: `POINT(${lng} ${lat})`,
    address: address(properties),
    cuisines: normalised.cuisines,
    is_full_meal: normalised.isFullMeal,
    is_quick_service: normalised.isQuickService,
    dietary_conflicts: normalised.dietaryConflicts,
    corpus_area: area,
    normalisation_version: 1,
  };
}

function parseGeoJson(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.type === "FeatureCollection") return parsed.features ?? [];
      if (parsed.type === "Feature") return [parsed];
    } catch {
      // Overture can also be exported as newline-delimited GeoJSON below.
    }
  }
  return trimmed.split(/\r?\n/u).filter(Boolean).map((line) => JSON.parse(line));
}

function argument(name) {
  const position = process.argv.indexOf(name);
  return position === -1 ? null : process.argv[position + 1] ?? null;
}

async function upsert(rows) {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !secret) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required with --apply");
  }
  for (let offset = 0; offset < rows.length; offset += 500) {
    const response = await fetch(
      `${baseUrl}/rest/v1/places?on_conflict=source,source_id`,
      {
        method: "POST",
        headers: {
          apikey: secret,
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(rows.slice(offset, offset + 500)),
      },
    );
    if (!response.ok) throw new Error(`Corpus upsert failed (${response.status}): ${await response.text()}`);
  }
}

async function main() {
  const input = argument("--input");
  const area = argument("--area");
  if (!input || !area) {
    throw new Error("usage: npm run corpus:import -- --input <geojson> --area <area> [--apply]");
  }
  const features = parseGeoJson(await readFile(input, "utf8"));
  const rows = features.map((feature) => featureToPlace(feature, area)).filter(Boolean);
  if (process.argv.includes("--apply")) await upsert(rows);
  process.stdout.write(`${JSON.stringify({ area, read: features.length, accepted: rows.length, applied: process.argv.includes("--apply") })}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
