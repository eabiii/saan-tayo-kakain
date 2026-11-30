# Lessons

## LRN-001: Local Kong 502s are transient; answer 503 and rerun once

- **Signature:** `An invalid response was received from the upstream server`
- **Where:** local Supabase stack under e2e/integration load, and right after `supabase db reset`; any route's Supabase call
- **Root cause:** PostgREST behind the local Kong gateway sometimes answers 502 while cold or busy. The error reaches supabase-js with no SQLSTATE `code`, so it was mapped to a 500 and looked like an app bug or race.
- **Do instead:** treat a code-less Supabase error as transient: `databaseFailure` answers 503 `service-unavailable` and logs it. Integration `globalSetup` waits for PostgREST, Auth and Realtime after a reset. When a full TEST_CMD fails with this line, rerun once and quote both runs; do not chase it as a race.
- **Evidence:** phase-5-group-sessions, 2740e78 3a52b54 (seen in slices 18, 20, 24, 29 and this session's e2e rerun); confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-002: Every Supabase read checks its error; a failed read never defaults

- **Signature:** `?? []`
- **Where:** API routes and lib/api read helpers; any read that feeds the Pick, Dietary, Visits or Re-roll
- **Root cause:** supabase-js returns `{ data, error }` instead of throwing. Code that destructured only `data` and wrote `profile?.dietary ?? []` turned a failed read into "no Dietary" and saved a Pick that ignored an allergy category (fails open). Ignoring the count's error made Re-roll silently vanish.
- **Do instead:** destructure and check `error` on every read, including the second half of a `Promise.all` and `head: true` counts; return it as a `ReadResult` and answer it through `databaseFailure` / `readPickOrRespond`. Never `??` a default over a failed read. A `head: true` count has no response body, so a Postgres code never arrives: its failure is always a 503.
- **Evidence:** phase-5-group-sessions, 43958bc 316d4fd fd68809 4fd10a1; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-003: Prove a route fails closed through the integration fault proxy

- **Signature:** `/__fault`
- **Where:** integration tests of failure paths (failed Supabase or Auth reads)
- **Root cause:** there was no seam to make one specific read fail against real Supabase; the options were revoking grants over `docker exec psql` or a Vitest test that stubs the client and proves nothing about the route.
- **Do instead:** the Next server reaches Supabase through `integration/fault-proxy-server.mjs` (`SUPABASE_PROXY_URL`). POST `{ path, method, status, body? }` to `/__fault` to fail one path; 502 with no body is a code-less gateway failure, 500 with a PostgREST body is a coded one; disarm in `afterEach`. Match the method: a count is a HEAD. A route whose read only runs on a later step (e.g. Re-roll needs a second candidate) must seed enough to reach it.
- **Evidence:** phase-5-group-sessions, 77f8584 316d4fd fd68809 c8cc2d6; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-004: Re-identify only when Auth rejects the token, never when Auth is down

- **Signature:** `signInAnonymously`
- **Where:** `app/api/auth/session/route.ts`, `requestIdentity`; anything that handles an Auth error
- **Root cause:** any failed refresh fell through to `signInAnonymously()` and overwrote the refresh cookie, so a short Auth outage permanently replaced a Person's identity and lost their Visits and Dietary (ADR-0004). A `getUser` failure was likewise answered 401 regardless of cause.
- **Do instead:** classify with `authRejected(error)`: only an `AuthApiError` 4xx other than 429, or `AuthSessionMissingError`, is a rejection. Anything else (retryable fetch error, 5xx, 429, unparseable reply) answers 503 and leaves the cookie alone. Expect ~26 s before the 503: auth-js retries a retryable refresh internally.
- **Evidence:** phase-5-group-sessions, c8cc2d6 (integration/identity-survives-outage.spec.ts); confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-005: Hide a column with a column grant; then never `select *`

- **Signature:** `42501`
- **Where:** RLS-protected tables that hold a field members must not see (`sessions.host_id`, `picks.score`)
- **Root cause:** RLS filters rows, not columns, so `host_id` and the group `score` stayed readable by every member of a Session. Hiding them needs a column-level grant, after which any `select *` (or a select naming the hidden column) from a user client fails with 42501.
- **Do instead:** revoke table-level select and grant select on the visible columns only; list columns explicitly in every user-client read; read a hidden column with the service client only after the user's client has proved membership through RLS, and keep it server-side. Test the grant in pgTAP as `authenticated`.
- **Evidence:** phase-5-group-sessions, a6df961 3ce88e9; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-006: A self-update policy must not let a row change its owning keys

- **Signature:** `participants_self_update`
- **Where:** RLS update policies of the form `using (user_id = auth.uid()) with check (user_id = auth.uid())`
- **Root cause:** the policy checked only who owns the row, not which Session it belongs to, so a Participant could `UPDATE ... SET session_id = <any known id>` and move into another Session, bypassing the Join Code, the cap and the unshared guard (reproduced as `authenticated`: visible 0 -> UPDATE 1 -> visible 1).
- **Do instead:** for every self-updatable table, pin the keys that define membership with a BEFORE UPDATE trigger that raises 42501 when `session_id` or `user_id` changes; prove it in pgTAP as `authenticated`.
- **Evidence:** phase-5-group-sessions, df4d622; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-007: A cap trigger locks the parent, runs as definer, and is tested as `authenticated`

- **Signature:** `for update`
- **Where:** DB-enforced limits (the 10-Participant cap) and any pgTAP test of a trigger or policy
- **Root cause:** the route counted then inserted, so concurrent joins at 9 both got in. The first trigger fix ran as the caller, so its count saw only rows RLS let that caller read (own-row reads) and undercounted; it was tested only as superuser, which hid that. Early pgTAP attempts were refused by RLS before reaching the trigger, proving the wrong thing.
- **Do instead:** enforce a limit in a BEFORE INSERT trigger that `select ... for update` locks the parent row and is `security definer` with a pinned `search_path`, so it counts every row. In pgTAP, `set local role authenticated` with a JWT claim, and arrange the rows so the RLS policy admits the statement first; then assert the trigger's error.
- **Evidence:** phase-5-group-sessions, 686b8b8 03a28e8 df4d622; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-008: Run e2e against a production build, not `next dev`

- **Signature:** `wasn't visible within 5000ms`
- **Where:** Playwright e2e (`playwright.config.ts` webServer)
- **Root cause:** `next dev` compiles each route on first hit; under 4 workers the cold compile blew through 5 s expectations, so tests failed and passed on rerun.
- **Do instead:** e2e builds once (`next build --webpack` into `NEXT_DIST_DIR=.next-e2e`) and runs `next start`; don't raise timeouts to paper over a cold dev server. The build needs network access to Google Fonts (`next/font`); a font fetch failure is a build failure, not a test failure.
- **Evidence:** phase-5-group-sessions, 871f486; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-009: e2e seeds are unique per project, test and repeat, in disjoint corners inside the area

- **Signature:** `duplicate key value violates unique constraint`
- **Where:** real-Supabase e2e specs that seed `places` (join-flow, realtime-lobby, rejoin, reveal-expired)
- **Root cause:** seed ids and `source_id`s were fixed per file, so mobile and desktop projects and `--repeat-each` runs collided (23505 on setup; 10 of 16 failed), and one spec's cleanup deleted another's rows (23503). Same-area specs also need coordinates inside the area's bounds, or the Session is refused with 422.
- **Do instead:** build seed ids from project name, test and `testInfo.repeatEachIndex`; give each same-area spec its own corner of the area, kept inside the bounds. The Kapitolyo bounds are too small for per-repeat corners, so `reveal-expired` and `rejoin` cannot run under `--repeat-each`.
- **Evidence:** phase-5-group-sessions, 5a40ddb 5408fdf; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-010: To test a server error in the browser, freeze competing reads before `goto`

- **Signature:** `element was detached from the DOM`
- **Where:** e2e specs that hold a route with `page.route` to show an error state (reveal-expired Re-roll 410)
- **Root cause:** a Realtime `SUBSCRIBED` refetch (or focus refetch) of the Pick landed after the test's route freeze and re-rendered the Reveal, detaching the button mid-click. Root cause inferred from the symptom, not traced.
- **Do instead:** install the `page.route` hold on every competing read before `page.goto`, not after the page settles; when a runner calls a failure like this a flake, rerun the full TEST_CMD yourself before accepting it.
- **Evidence:** phase-5-group-sessions, 5408fdf f5d16e8 62e9549; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-011: A running `next dev` blocks `test:integration`

- **Signature:** `next dev`
- **Where:** `npm run test:integration` (its webServer starts `next dev -p 3101`)
- **Root cause:** Next allows one dev server per project directory, so a `npm run dev` left running on :3000 stops the integration webServer from starting. It blocked slice 18 and slice 31.
- **Do instead:** before running TEST_CMD, check for a dev server (`ss -ltnp | grep -E ':(3000|3101)'`) and ask the person to stop it; never kill it yourself. Don't start `npm run dev` while slices build.
- **Evidence:** phase-5-group-sessions, slices 18 and 31 (43958bc built after the server stopped); confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-012: One concern per commit, subject at most 70 characters, each commit typechecks alone

- **Signature:** `git commit`
- **Where:** every commit; especially a slice that touches one file for two concerns
- **Root cause:** runners wrote 72-74 character subjects despite the brief, bundled three refactors in one commit, and split a change so that `9e9f7bb` alone fails typecheck (bisect hazard). Mixed edits in one file were split by temporarily reverting them.
- **Do instead:** count the subject before committing. When one file holds two concerns, stage an intermediate blob (`git hash-object -w --stdin` + `git update-index --cacheinfo`) rather than reverting. Before reporting, check each new commit typechecks in a throwaway worktree (`git worktree add --detach`, symlink `node_modules`, `tsc --noEmit` per commit).
- **Evidence:** phase-5-group-sessions, 43958bc (reworded from dc03d72), c8cc2d6 5405b19 4fd10a1 (split per concern, each typechecked); confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active

## LRN-013: A TypeScript error in an e2e file fails the whole e2e run at build time

- **Signature:** `Failed to type check`
- **Where:** `npm run test:e2e`; tsconfig includes `**/*.ts`, so `next build` typechecks e2e/ and integration/ too
- **Root cause:** a type error in one spec made the Playwright webServer's `next build` fail with "Failed to type check", so no test ran, instead of one test failing.
- **Do instead:** run `npm run typecheck` after editing any spec, before `test:e2e`; when the e2e webServer fails to start, read the build output for a type error in a spec file first.
- **Evidence:** phase-5-group-sessions, 05e86ae; confirmed working by the repo owner on 2026-11-30
- **Seen count:** 1
- **Status:** Active
