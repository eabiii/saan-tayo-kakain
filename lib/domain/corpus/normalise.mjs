// @ts-check

/**
 * Name-keyed Corpus normalisation.
 *
 * Overture categories may decide which rows enter an extract, but never decide
 * a Cuisine. The spike found local Kainan in unrelated provider categories, so
 * the durable scoring fields below are derived only from the owned name.
 */

const CUISINE_RULES = /** @type {const} */ ({
  filipino: [
    /\bcarinderia\b/u,
    /\bkarinderya\b/u,
    /\bsilog\b/u,
    /\btapsi(?:log|han)?\b/u,
    /\bpares\b/u,
    /\binasal\b/u,
    /\blechon\b/u,
    /\bsisig\b/u,
    /\bpancit\b/u,
    /\bpansit\b/u,
    /\blutong\b/u,
    /\bihaw\b/u,
    /\bgoto\b/u,
    /\bbulalo\b/u,
    /\bfilipino\b/u,
  ],
  japanese: [
    /\bjapanese\b/u,
    /\bsushi\b/u,
    /\bramen\b/u,
    /\budon\b/u,
    /\bsoba\b/u,
    /\btempura\b/u,
    /\bizakaya\b/u,
    /\byakiniku\b/u,
    /\btonkatsu\b/u,
    /\btakoyaki\b/u,
  ],
  korean: [
    /\bkorean\b/u,
    /\bsamgyup(?:sal)?\b/u,
    /\bkimchi\b/u,
    /\bbulgogi\b/u,
    /\bbibimbap\b/u,
    /\btteokbokki\b/u,
    /\bk[ -]?bbq\b/u,
  ],
  chinese: [
    /\bchinese\b/u,
    /\bdim ?sum\b/u,
    /\bsiomai\b/u,
    /\bxiao ?long ?bao\b/u,
    /\bhot ?pot\b/u,
    /\bcantonese\b/u,
    /\bsichuan\b/u,
    /\bhainanese\b/u,
  ],
  western: [
    /\bwestern\b/u,
    /\bpizza\b/u,
    /\bburger\b/u,
    /\bsteak\b/u,
    /\bpasta\b/u,
    /\bitalian\b/u,
    /\bamerican\b/u,
    /\bwings?\b/u,
  ],
  "fast-food": [
    /\bfast ?food\b/u,
    /\bquick ?service\b/u,
    /\bjollibee\b/u,
    /\bmcdonald'?s\b/u,
    /\bkfc\b/u,
    /\bchowking\b/u,
    /\bmang inasal\b/u,
    /\bbonchon\b/u,
  ],
  cafe: [
    /\bcaf[eé]\b/u,
    /\bcoffee\b/u,
    /\bespresso\b/u,
    /\btea house\b/u,
    /\btearoom\b/u,
  ],
  desserts: [
    /\bdesserts?\b/u,
    /\bice ?cream\b/u,
    /\bgelato\b/u,
    /\bmilk ?tea\b/u,
    /\bboba\b/u,
    /\bcakes?\b/u,
    /\bdonuts?\b/u,
    /\bdoughnuts?\b/u,
    /\bbakery\b/u,
  ],
});

const DIETARY_CONFLICT_RULES = /** @type {const} */ ({
  "no-pork": [/\bpork\b/u, /\bbacon\b/u, /\blechon\b/u],
  "no-beef": [/\bbeef\b/u, /\bbulalo\b/u, /\bsteak\b/u],
  "no-shellfish": [/\bseafood\b/u, /\bshrimp\b/u, /\bprawn\b/u, /\bcrab\b/u, /\blobster\b/u],
  "no-nuts": [/\bpeanuts?\b/u, /\bnuts?\b/u],
  "no-dairy": [/\bice ?cream\b/u, /\bcheese\b/u, /\bmilk\b/u],
});

const QUICK_SERVICE = /\b(fast ?food|quick ?service|jollibee|mcdonald'?s|kfc|chowking|mang inasal|bonchon|take ?out|to go)\b/u;
const NON_MEAL = /\b(caf[eé]|coffee|espresso|tea house|tearoom|desserts?|ice ?cream|gelato|milk ?tea|boba|cakes?|donuts?|doughnuts?|bakery)\b/u;

/** @param {string} name */
function searchableName(name) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLocaleLowerCase("en-PH")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();
}

/** @param {string} name */
export function normaliseCorpusName(name) {
  const searchable = searchableName(name);
  const cuisines = Object.entries(CUISINE_RULES)
    .filter(([, rules]) => rules.some((rule) => rule.test(searchable)))
    .map(([cuisine]) => cuisine);

  const dietaryConflicts = Object.entries(DIETARY_CONFLICT_RULES)
    .filter(([, rules]) => rules.some((rule) => rule.test(searchable)))
    .map(([dietary]) => dietary);

  const onlySnackOrDrink = cuisines.length > 0 && cuisines.every((cuisine) =>
    cuisine === "cafe" || cuisine === "desserts"
  );

  return {
    cuisines,
    dietaryConflicts,
    isFullMeal: !(onlySnackOrDrink && NON_MEAL.test(searchable)),
    isQuickService: QUICK_SERVICE.test(searchable),
  };
}
