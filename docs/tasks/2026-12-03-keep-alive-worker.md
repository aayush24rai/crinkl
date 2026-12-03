# Task: Keep-alive Cloudflare Worker (ADR 0018, decision 2)

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03)
**Risk:** high. It adds infrastructure and a CI job and changes the owner-only lane config and CODEOWNERS. It uses no secret beyond the public publishable key, changes no schema, and is easy to revert.

## Goal
The free-plan Supabase project pauses after 7 days of low activity (ADR 0018). A Cloudflare Worker with a daily cron trigger makes one PostgREST request with the publishable key, so the project shouldn't go quiet. Done means: the Worker code and its unit tests are in `workers/keep-alive/`, the tests run in CI, `workers/**` is owner-only, and the runbook has the exact dashboard steps the owner follows to deploy it. It uses no schema change, no service-role key, no wrangler login and no outside service.

**Design change from the request (owner-approved):** anon has no table grants at all (`supabase/migrations/20261129120000_pilot_schema.sql:120` runs `revoke all ... from anon`). So the request gets **HTTP 401 with PostgREST code `42501`** (permission denied), not 200 with zero rows. The request still reaches Postgres, because the privilege check runs there. The Worker treats exactly that as success. Whether a denied query counts as project activity is unverified.

## Context
- `docs/decisions/0018-record-retention-backups-archive.md`: decision 2 (keep-alive: daily, publishable key only, never GitHub Actions), the Consequences line on deploying without a CLI login (ADR 0015's credentials gate), and the inline "Follow-up:" style in decision 3.
- `docs/decisions/0015-pilot-stack.md:89`: the agent credentials gate (no Cloudflare CLI login on this Mac).
- `supabase/migrations/20261129120000_pilot_schema.sql:118-133`: the grants. anon gets nothing; `public.firms` has no client data.
- `lanes.toml` (`owner_only`) and `.github/CODEOWNERS` must list the same globs. `tools/test_lanes.py:279` `test_codeowners_matches_owner_only` enforces it, so it passes once both files have `workers/**`. Add an explicit lane-guard assertion next to the existing owner-only tests: `workers/keep-alive/worker.mjs` is owner-only and is denied to every lane.
- `.github/workflows/ci.yml`: the `web` job pins `actions/checkout` and `actions/setup-node` by SHA, on Node 24. The new job reuses those exact pins.
- `docs/runbook.md`: house rules. Dashboard first, and **(check on first use)** marks on steps not yet run on the hosted project.
- `docs/manual-config.md:71`: the Cloudflare Pages section. The new Worker section goes after it.
- `docs/STATUS.md:52` (the keep-alive item, stays unticked) and `:169` (the "Worker code path" deferred item, which this task resolves).
- Memory rules: tick only verified items, with evidence on the line. No attribution trailers. Fake keys appear only in tests and in the terminal.

## Files this task changes
Owner-only files the owner allowed: `lanes.toml`, `.github/CODEOWNERS`, `tools/test_lanes.py`, `.github/workflows/ci.yml` (one new job, owner answer), and `docs/decisions/0018-…md` (the follow-up the owner asked for). Other files: `workers/keep-alive/worker.mjs`, `workers/keep-alive/worker.test.mjs`, `docs/runbook.md`, `docs/manual-config.md`, `docs/STATUS.md`, and this spec.

## Implementation
1. **Branch** `owner/keep-alive-worker` from up-to-date `main`. No lane session, since this is an owner PR.
2. **`workers/keep-alive/worker.mjs`** (ES module, no imports, so it pastes straight into the dashboard editor):
   - `export async function keepAlive(env, fetchFn = fetch)`:
     - Throws if `env.SUPABASE_URL` or `env.SUPABASE_PUBLISHABLE_KEY` is missing.
     - Strips trailing `/` from the URL, then sends `GET <url>/rest/v1/firms?select=id&limit=1` with the `apikey` header only. It sends no `Authorization` header and no body.
     - Success means status 401 or 403 **and** a JSON body with `code === "42501"`. It logs one line: `keep-alive ok: <status> 42501`.
     - Throws, before any fetch, if the key is a secret key (`sb_secret_`) or a legacy JWT with role `service_role` (added after the security review).
     - A **200** throws `anon can read public.firms, or the key isn't the publishable key: check the key, then the grants`. That's a security tripwire, not a success.
     - Any other status, a body that isn't JSON, or a network error throws with the status only.
     - Messages and logs never include the key or the response body.
   - `export default { async scheduled(controller, env) { await keepAlive(env); } }`. A throw makes the cron run show as failed in Cloudflare.
   - Short header comment: what it does, why 42501 counts as success, that the code is deployed by pasting into the dashboard (runbook), and ADR 0018.
3. **`workers/keep-alive/worker.test.mjs`** (`node:test` and `node:assert`, a fake `fetchFn`, the fake key `test-publishable-key`). Tests:
   - request shape: exact URL, `GET`, `apikey` set, no `Authorization`;
   - trailing slash in the URL;
   - 401 with 42501 resolves;
   - 403 with 42501 resolves;
   - 200 throws the grants message;
   - 401 with another code throws;
   - 5xx and 540 (the code a paused project returns) throw;
   - a body that isn't JSON throws;
   - a network error throws;
   - a missing URL or key throws before any fetch;
   - a secret or service_role key is refused before any fetch;
   - a legacy anon JWT is accepted;
   - no thrown message or `console` output contains the key;
   - `default.scheduled` calls through to the request and rejects when it fails.
4. **`lanes.toml`**: add `"workers/**",` after `"**/wrangler.toml"`. **`.github/CODEOWNERS`**: add `workers/** @aayush24rai` in the same place. **`tools/test_lanes.py`**: add the owner-only assertion for a `workers/` path.
5. **`.github/workflows/ci.yml`**: a new job `workers` on ubuntu-latest with the same pinned checkout (`persist-credentials: false`) and setup-node (Node 24) as `web`. It runs `node --test "workers/**/*.test.mjs"`. There's no npm install, because there are no dependencies.
6. **`docs/runbook.md`**: a new section `## Keep-alive Worker` with these parts:
   - **Before you start:** the Cloudflare account has MFA on, and there's no `wrangler login` on this Mac.
   - **Deploy:** UI steps marked **(check on first use)**:
     - copy the code from `origin/main` (`git show origin/main:workers/keep-alive/worker.mjs | pbcopy`);
     - Workers & Pages → Create → Hello World Worker, named `crinkl-keep-alive` → Deploy;
     - Edit code → replace everything with the paste → Deploy;
     - Settings → Variables and Secrets: Text `SUPABASE_URL` (the project URL), Secret `SUPABASE_PUBLISHABLE_KEY` (pasted from the Supabase dashboard's API keys page, never the service-role or secret key);
     - Settings → Triggers → Cron Triggers → add `17 6 * * *` (daily 06:17 UTC);
     - Settings → Domains & Routes: turn off the `workers.dev` route and preview URLs, so the Worker has no public URL;
     - turn on Workers Logs (observability).
   - **Check the first run:** trigger the scheduled event from the dashboard, or wait for the first cron run. The log shows `keep-alive ok: 401 42501`, and the Supabase dashboard's API request count shows the request. Then remove the (check on first use) marks and note the date.
   - **First two weeks:** check the Supabase dashboard's request counts and watch for Supabase's pause-warning email. If a warning arrives, the fallback is an api-lane PR adding a dedicated keep-alive table with no client data and a narrow, documented anon exception.
   - **Updating:** a merged change to `workers/` is not deployed until the owner pastes it again. Copy from `origin/main` only.
   - **A failed run:** a 200 means anon can read a table, so stop and check the grants. A 540 means the project is paused, so restore it in the dashboard.
7. **ADR 0018**, under decision 2, add a **Follow-up: keep-alive activity unverified** paragraph with these points:
   - anon has no table grants, so the request gets `42501` and returns no rows;
   - whether a denied or zero-row query counts as project activity is unverified;
   - for the first two weeks after deploying, the owner checks the Supabase dashboard's request counts and watches for the pause-warning email;
   - if a warning arrives, the fallback is an api-lane PR adding a dedicated keep-alive table with no client data and a narrow, documented anon exception;
   - the code is in `workers/keep-alive/` (owner-only).
8. **`docs/manual-config.md`**: a new section `## Cloudflare Worker: keep-alive (ADR 0018)`, with names only:
   - Worker `crinkl-keep-alive`, free plan;
   - cron `17 6 * * *` UTC;
   - Text variable `SUPABASE_URL`, Secret `SUPABASE_PUBLISHABLE_KEY`;
   - `workers.dev` route and preview URLs off, logs on;
   - deployed by dashboard paste; deployed version _(record the commit and date after deploy)_.
9. **`docs/STATUS.md`**:
   - The "Worker code path" deferred item is resolved: `workers/**`, owner-only.
   - The keep-alive Release 1 item stays **unticked**. Its line says "code in #<PR>; tick after deploy and two quiet weeks without a pause warning".
   - Add a "Last updated" line.
   - Propose the journal entry to the owner at the end. Don't write it without approval.
10. Run `/simplify` on the code diff before committing. Run the **reviewer** and **security-reviewer** subagents **once, after all edits**, then fix or report what they find.
11. Commit without attribution trailers, push the branch, and open **one PR** with these parts:
    - what, why, how tested;
    - "no eval delta (no extraction or matching change)";
    - the design change (401/42501);
    - owner deploy steps → runbook.

    Never push to main. Never merge.

## Out of scope
- Any schema, grant, RLS or `supabase/` change, including the fallback keep-alive table.
- `wrangler.toml`, a `package.json` in `workers/`, any dependency, `wrangler login`.
- The backup Worker, the storage watch, and any service-role key.
- CLAUDE.md rule 8's wording (a separate STATUS follow-up).
- Deploying the Worker. The owner does it from the runbook.

## Verification
- [x] `node --test "workers/**/*.test.mjs"` passes locally, with every test listed in step 3 present by name. Evidence: Node 26.13.1, 16 tests, 16 pass, 0 fail; one test per step-3 item.
- [x] Edge case: the 200 test throws the grants message. The 540, 5xx, non-JSON and network-error tests throw. The missing-env test makes zero fetch calls. Evidence: tests `200 throws`, `540 (paused project) throws`, `5xx throws`, `a body that isn't JSON throws`, `a network error throws`, `a missing URL or key throws before any fetch` (asserts `callCount() === 0`) pass.
- [x] Edge case: `git grep -n "test-publishable-key" -- ':!docs/tasks/'` matches only `workers/keep-alive/worker.test.mjs`. The no-leak test passes. Evidence: one match, `workers/keep-alive/worker.test.mjs:6`; `no error message or log line contains the key` passes.
- [x] `worker.mjs` has no `import` statement and no `Authorization` header, and reads no env var besides `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (it names `sb_secret_` and `service_role` only to refuse them). Check: `grep -nE "^import|Authorization" workers/keep-alive/worker.mjs` prints nothing, and `grep -oE "env\.[A-Z_]+" workers/keep-alive/worker.mjs | sort -u` prints exactly those two. Evidence: the first grep prints nothing; the second prints `env.SUPABASE_PUBLISHABLE_KEY` and `env.SUPABASE_URL`.
- [x] `uv run pytest tools/test_lanes.py` passes, including `test_codeowners_matches_owner_only` and the new `workers/` assertion. `uv run pytest` passes in full. Evidence: 127 passed, including `test_codeowners_matches_owner_only` and five new `test_denied` cases for `workers/` (one with `Workers/`, case-insensitive).
- [x] `git diff main -- lanes.toml .github/CODEOWNERS` adds exactly one line to each (`workers/**`) and removes nothing. Evidence: the diff's only changed lines are `+    "workers/**",` and `+workers/** @aayush24rai`.
- [x] `uv run pre-commit run --all-files` passes (ruff, gitleaks, data-file block). Evidence: ruff check, ruff format and gitleaks passed; the data-file block skipped (no matching files).
- [x] CI on the PR: the new `workers` job runs the tests and passes, and every existing job (`checks`, `web`, `data-files`, `gitleaks`, `lane-scope`) still passes. Ticked only after the run, with its link. Evidence: [run 47056159328](https://github.com/aayush24rai/crinkl/actions/runs/47056159328) on 5f67c6e: `workers` passed (16 tests, 16 pass), and `checks`, `web`, `data-files`, `gitleaks`, `lane-scope` and CodeQL passed.
- [x] Must not change: `git diff main --stat` touches no file under `supabase/`, `web/`, `src/`, `evals/`, and no `wrangler.toml` or `package.json`. Evidence: `git diff --cached origin/main --stat` filtered for those paths prints nothing; 11 files changed, all listed in "Files this task changes".
- [x] The runbook's Keep-alive section has every step in item 6, with the UI steps marked (check on first use), and links ADR 0018. The ADR 0018 follow-up (`grep -n "keep-alive activity unverified"`) names the two-week check, the pause-warning email and the api-lane fallback. Evidence: runbook `## Keep-alive Worker` has Before you start, Deploy steps 1–7 (check on first use), Check the first run, First two weeks, Updating and A failed run, and links ADR 0018; the ADR 0018 follow-up is at line 53.
- [x] manual-config has the Worker section with names only. `git diff origin/main -- docs/ ':!docs/tasks/' | grep -iE "sb_publishable_|sb_secret_|eyJ"` prints nothing (the spec itself is excluded because it names the patterns). Evidence: grep exits 1, no output.
- [x] The reviewer and security-reviewer each ran once, after all edits. Their findings are fixed or listed in the PR. Evidence: the security-reviewer passed with 1 medium and 4 low; the reviewer approved with 1 should-fix and 5 nits. Fixed: the Worker refuses `sb_secret_` and `service_role` keys (2 new tests); the 200 message and runbook point at the key first; runbook bullets for 401/4xx and a wrong key; `403 42501` noted; routes off before the paste; a trace check for the `apikey` header; CI `timeout-minutes: 5`; a case-insensitive lane test; `URL` renamed to `FIRMS_URL`. Left as is: CODEOWNERS case-sensitivity (a known limit for every glob; lane-scope casefolds), and the dashboard test-trigger wording (check on first use).
- [x] One PR is open from `owner/keep-alive-worker` to `main`. `git log origin/main` has no commit from this session. Evidence: #40 is open; `origin/main` is still ab6bed3 (#39).
- Not in this PR (owner, after merge): deploy from the runbook, confirm `keep-alive ok: 401 42501` in the Worker logs, then two weeks with no pause warning before the STATUS item is ticked.

## Open questions
None. All three were answered on 2026-12-03: success on 401 with 42501, plus the two-week watch and the fallback; a CI job in this PR; a manual-config section.
