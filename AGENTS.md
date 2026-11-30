# Saan Tayo Kakain

Mobile-first PWA (also fully responsive on desktop) that ends group indecision about where to eat: it picks **one** nearby place from everyone's mood and constraints, and remembers where people have already been. Metro Manila first. Taglish interface.

## Read these before changing anything

| File | What it is |
|---|---|
| `CONTEXT.md` | The glossary. **Use these words in code, comments, copy and commits.** |
| `PLAN.md` | The implementation plan. The working copy — amend it here. |
| `docs/adr/` | Why the non-obvious decisions were made. Read before "fixing" one. |
| `design/DESIGN.md` | Design tokens — colours, type, spacing, radii. Source of truth for the token layer. |
| `design/*/code.html` | 21 screen mocks. **Several contain decisions that were overruled** — see `PLAN.md` §5 before treating a mock as spec. |

## Stack

Next.js App Router · TypeScript `strict` · Tailwind v4 · shadcn/ui (Radix) · Motion · Supabase (Postgres + **PostGIS** + Auth + Realtime + RLS) · Vercel `sin1` · Serwist · Vitest + Playwright · PostHog · Sentry.

## Rules that are easy to break

These each cost real money, real legal exposure, or a silently broken feature. They are not style preferences.

### Places data

- **Never persist Google Places content.** Their terms permit caching `place_id` (indefinitely) and lat/lng (≤30 days) and **nothing else** — not names, ratings, price levels, hours or categories. Candidate data comes from our **own corpus**; Google is called **once per session, on the winning place only**, and displayed without being stored. See ADR-0005.
- **Google-sourced content must never render on or beside a non-Google map.** Route it through the Google-attributed surface boundary component; don't hand-place it.
- The result screen carries Google attribution. Don't remove it to tidy a layout.

### Identity

- **`persistSession` stays `false`.** The refresh token lives in a server-set `HttpOnly` cookie; the access token lives **in memory only**. Putting it back in `localStorage` breaks identity on iOS Safari after 7 days, which silently destroys the feature the algorithm depends on. See ADR-0004.
- **Never add a cron that deletes anonymous users.** Supabase's docs suggest one. It would delete exactly the visit histories this product runs on.

### The algorithm (`lib/domain/selection/`)

- **No framework imports in `lib/domain/`.** Enforced by an ESLint rule. Don't add an exception.
- **No sampling, no seeds, no randomness.** The pick is `argmax`. If you find yourself reaching for a softmax, read ADR-0006 first.
- **Score once per participant, then sum.** Hard constraints are evaluated per person and **never summed** — four positives must not numerically drown one person's exclusion.
- **Only `profiles.dietary` returns `-Infinity`.** Mood rules and `participants.avoid` are penalties inside one person's contribution. Making them global gates can empty the candidate set, and a decider that returns nothing is the worst possible outcome.
- **No LLM in the pick path.** Cuisine normalisation is an offline batch job over our own corpus.

### Domain shape

- **`avoid` and `dietary` are different concepts.** `avoid` is "not Korean tonight" — soft, session-scoped. `dietary` is halal, vegetarian, an allergy — persistent, absolute. Never merge them, never use "veto" for either.
- **You may say "we hid seafood places". You may never say "safe for your shellfish allergy."** The taxonomy is categories, not verified ingredients. This is the most dangerous claim the product could make.
- **Group "already tried" is a count, never a roster.** Names leak one person's history to another. Definer functions return counts, not rows.
- **`SECURITY DEFINER` functions take a session id and derive everything else.** Never accept user ids or place ids from the client — that turns a narrow escalation into an arbitrary-write primitive.
- **A visit is created on arrival, not on rating.** Sentiment is optional and usually absent; nothing load-bearing may depend on it.
- **There are no crews.** Sessions are ephemeral; memory is personal. See ADR-0003.

## Interface conventions

- **Mood is single-select.** Six values, fixed labels. Two design mocks allow multi-select — they are wrong.
- **Cuisines are a closed set of eight.** Filipino · Japanese · Korean · Chinese · Western · Fast Food · Cafe · Desserts. No `+ More`.
- **Reach is three named presets**, not a number: Lakad (500m) · Malapit (1.5km) · Sakay (5km).
- **Join codes are 6-char Crockford base32**, uppercase-normalised on input.
- **Nav is Kain / History / Profile**, identical on mobile and desktop.
- **Tokens come from `design/DESIGN.md`, in two layers.** Layer 1 is its MD3 roles verbatim (`--primary`, `--surface-container-high`, `--on-secondary-container`…). Layer 2 is a thin product-state alias layer (`--color-tried`, `--color-open`, `--color-sulit`). Never hardcode a hex; never reintroduce the PRD's `--color-ink` / `--color-accent` names.
- **48px minimum touch targets** (`touch-target-min` — not the PRD's 44px), **16px base type**. shadcn's desktop-dashboard defaults are wrong for one-handed outdoor use: take its behaviour, replace its appearance with the tokens.
- **Light mode only.** Set `color-scheme: light`; don't add a dark palette without a decision.
- **The thumb-zone rule is a phone rule.** On desktop, right-align actions; a fixed full-width bottom bar reads as a cookie banner.
- Respect `prefers-reduced-motion` on the Reveal — the non-animated variant must still land as a result.

## Copy

Taglish, warm, decisive. The app **decides**; it does not suggest, recommend, or offer options.

`CONTEXT.md` carries the load-bearing brand terms. Two that get mixed up: **Tipid** is about the person's budget today; **Sulit** is about the place's value regardless of who's paying. They are not interchangeable.

## Commits

[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

**Types:** `feat` `fix` `docs` `refactor` `perf` `test` `build` `ci` `chore` — lowercase, required.
**Scopes:** `domain` `places` `corpus` `auth` `session` `lobby` `reveal` `history` `profile` `db` `ui` `pwa` — optional, and only when it narrows something.
**Description:** imperative, lowercase, no trailing period. Under ~70 chars.
**Breaking:** `!` before the colon, or a `BREAKING CHANGE:` footer. `BREAKING CHANGE` is the only case-sensitive token.
**Body:** default to none. The subject line is the commit. Add a body only when the *why* is genuinely unrecoverable from the diff, and keep it to **three lines at most** — one reason, not a narrative. Never restate what the diff already shows, list the files touched, or narrate progress through `PLAN.md`. Blank line before it.
**Footers:** `Token: value`, hyphens for spaces (`Refs`, `Closes`). Cite an ADR when a commit implements or contradicts one. **No `Co-Authored-By` trailer** — not for any assistant.

```
feat(lobby): show reconnecting state when the socket drops
fix(domain): stop summing dietary exclusions across participants
docs(adr): record 0005 owned place corpus
refactor(places)!: replace places_cache with the owned corpus

BREAKING CHANGE: places_cache and search_cache are dropped.
Refs: ADR-0005
```

If a change needs more explanation than three lines, that is a sign it should be **more than one commit** — split it rather than writing an essay. The long-form reasoning belongs in an ADR or `PLAN.md`, which is where anyone would look for it.

### Never commit unless told to

**Do not run `git commit` until the developer explicitly asks for it.** Make the edits, leave them in the working tree, and summarise what changed so the diff can be reviewed first. Then stop.

A request to change files is not a request to commit them. "Add the rule", "fix X", "set that up", "save this" all mean *edit* — they do not authorise a commit. Wait for "commit", "commit this", or an equivalent instruction.

**Leave changes unstaged** unless asked to stage them, so a bare `git diff` shows everything. If the developer has already staged something themselves, that is a deliberate signal: commit exactly those paths and nothing else.

**Why:** a commit is a decision about what enters the history and how it is divided up. Committing unprompted takes that decision away and forces the review to happen backwards — reading a commit that already exists, and rewriting history to change it. Reviewing an uncommitted diff costs nothing.

When a commit *is* requested, plan/ADR/rule edits belong in the same commit as the change they describe — that is about grouping, not about when to commit.

**Never push without asking.** Separate from the above, and never relaxed.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
