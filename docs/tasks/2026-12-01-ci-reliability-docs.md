# Task: owner PR — Playwright container in CI, Dependabot cooldown, docs for #15 and #16

**Date:** 2026-12-01
**Status:** approved
**Risk:** high. It changes CI (infrastructure, owner-only `.github/`) and turns on Dependabot version updates. It is easy to revert, and it touches no app code, data or migrations.

## Goal
- The CI `web` job can't hang: it has a 20-minute timeout, and browsers come preinstalled in Playwright's official image instead of `npx playwright install --with-deps`, which hung 20+ minutes on GitHub runners twice on 2026-12-01.
- Dependabot version updates for npm (`web/`), uv (root) and GitHub Actions, each with a 14-day cooldown (the project's 14-day rule).
- STATUS, the 2026-12-01 journal and manual-config record #15 and #16, the hosted payment-fields migration, both admin-bypass merges, and the new follow-ups.

Done means the PR's `web` job runs e2e in the container and passes, and the docs match what happened.

## Context
- `.github/workflows/ci.yml`: the `web` job (lines 30–59). It uses `actions/setup-node` with Node 24 (`web/package.json` `engines: >=24`), then npm ci, typecheck, lint, unit tests, build, `npx playwright install --with-deps chromium webkit` (line 49), `npm run test:e2e`, and an artifact upload on failure. Every action is SHA-pinned with `persist-credentials: false`.
- `web/package.json:28` and `web/package-lock.json`: `@playwright/test`, `playwright` and `playwright-core` are all at 1.65.1. `web/playwright.config.ts` has the chromium, webkit and iphone projects and builds and serves on port 4173.
- The image is `mcr.microsoft.com/playwright:v1.65.1-noble`. Its multi-arch index digest is `sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579`, read from the MCR registry on 2026-12-01. The amd64 image config says it was created 2026-11-13T22:40Z, 18 days ago, so it meets the 14-day rule. It sets `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` and no `USER`. Don't use 1.65.2: its image exists, but it doesn't match the lockfile.
- `.github/dependabot.yml`: new. Dependabot security updates are already on (`docs/manual-config.md:14-15`), and an open security PR branch exists (`origin/dependabot/npm_and_yarn/web/...`).
- PR #16 (api, merged 2026-12-01 local time): the migration `supabase/migrations/20261201120000_payment_fields.sql`, 47 new pgTAP tests (288 in all), the delete-marker test, the rollout-order warning, the backfill side effects, the logs note (`log_parameter_max_length_on_error`), and proposed STATUS and journal text. Read it with `gh pr view 16`.
- PR #15 (web, merged right after #16): the review screen, OCR `parsePayment`, card hints, archive filters, and 115 unit and 33 e2e tests passing. It has two owner decisions, last 4 in the archive URL and card hints after sign-out. The owner's admin-bypass comment is already on #15. Read it with `gh pr view 15 --comments`.
- `docs/STATUS.md`, `docs/journal/2026-12-01.md`, `docs/manual-config.md` (Migrations line 66; the Dependabot line 15), `docs/roadmap.md:12` (the "version updates not set up" note).
- The specs for #15 and #16: `docs/tasks/2026-12-01-web-payment-fields.md` and `docs/tasks/2026-12-01-payment-fields-api.md`.
- Owner-only files this task may change: `.github/workflows/ci.yml`, `.github/dependabot.yml`, `docs/tasks/2026-11-29-pilot-contracts.md`. The contract's Payment fields amendment is at line 12, and its OCR prefill rules are at line 168. The `docs/**` files are not owner-only, except `docs/decisions/` and `docs/agent-log.md`, which aren't touched.
- Privacy: the repo is public. Never write the firm's name or email.

## Design
**ci.yml `web` job:**
```yaml
web:
  runs-on: ubuntu-latest
  timeout-minutes: 20
  # Browsers and their OS deps come preinstalled; `playwright install --with-deps`
  # hung 20+ min on runners (2026-12-01). The tag must match @playwright/test in
  # web/package-lock.json; bump both together.
  container:
    image: mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579
    options: --user 1001
```
- The install step is removed. Every other step stays as it is, including `setup-node` for Node 24, so the image's Node version doesn't matter.
- `--user 1001` is the runner's uid, as in Playwright's CI docs. It lets checkout, setup-node and npm write to the mounted workspace, tool cache and home.
- The existing comment about Linux WebKit and HEIC moves above the e2e step.

**dependabot.yml:** version 2, with three entries: `npm` (directory `/web`), `uv` (directory `/`) and `github-actions` (directory `/`). Each entry has:
- `schedule: interval: monthly`
- `open-pull-requests-limit: 2`
- `cooldown: default-days: 14`
- a group (for example `minor-and-patch`) with `patterns: ["*"]`, `update-types: [minor, patch]` and `applies-to: version-updates`. That gives one grouped PR per ecosystem. Security updates aren't changed: the existing grouped security updates still open right away.

The `npm` entry ignores `@playwright/test`, `playwright` and `playwright-core`, with a comment that they're bumped by hand together with the CI image digest.
- Each ignore lists `update-types: version-update:semver-major, -minor, -patch`. GitHub's options reference marks `ignore` as applying to security updates as well, and a bare `dependency-name` ignore could also block a Playwright security fix. The `version-update:*` types name only version updates.
- Not confirmed from the docs: whether security updates still open for these packages. The owner checks the Dependabot tab after merge.
- Confirmed from GitHub's options reference, read on 2026-12-01: `cooldown` `default-days` supports npm, uv and GitHub Actions, and cooldown does not apply to security updates.

**Docs:**
- **STATUS:**
  - Update the "Last updated" line.
  - Where things stand: #15 and #16 are built and the migration is applied. Remove "Decided, not built".
  - Merged PRs: add rows for #14, #15 and #16, after checking which are missing.
  - Mark step 9 done, and note the CI and Dependabot PR.
  - Follow-ups:
    - revisit Dependabot alerts after 2026-12-13;
    - desktop HEIC moves to the top of the MVP backlog (the pilot firm uploads from Chrome and Edge on computers);
    - pilot firm notes: iPhone, a mix of cash and card, hundreds of receipts;
    - #16's logs check (`log_parameter_max_length_on_error`);
    - #15's two open owner decisions;
    - replace "Dependabot version updates are not set up" with the new state.
- **Journal 2026-12-01:** append only. Done: #16, #15, the hosted migration, this PR. Findings and lessons come from both PR descriptions: the rollout order, and keeping lane scratch files inside the worktree. Merges:
  - #16 was merged with admin bypass while the web job hung; it changes no `web/` files.
  - #15 was merged with admin bypass after the Playwright install hung twice. CI typecheck, lint, unit tests and build passed, and full e2e passed locally. The reason is commented on #15.
  - Correction from the reviewer, checked with `gh run view`: each PR had one run. Both installs took about 24 minutes at the same time, then succeeded, and e2e then passed in CI after the merges. The journal records the run history.
- **manual-config:**
  - Migrations: `20261201120000_payment_fields.sql` was applied by hand in the hosted SQL Editor on 2026-12-01.
  - Dependabot line 15: version updates are set up in `.github/dependabot.yml`, with a 14-day cooldown.
- **roadmap:12:** update the Dependabot note. The dependency-review job is still not set up.
- **Pilot contract** (`docs/tasks/2026-11-29-pilot-contracts.md`, owner-only, named by the owner on 2026-12-01):
  - Amendments (line 12): note that the payment fields were built in #16 and #15.
  - Add a new 2026-12-01 owner-decision entry for the two OCR prefill rules below, and say it's not built yet (it's for the web lane).
  - Who builds what, OCR prefill (line 168):
    - **(a) Last 4 after a brand:** the last 4 may also come from exactly 4 digits right after a brand name on the same line (`AMERICAN EXPRESS 1234`). Nothing may follow them: no further digit, no `.` or `,`, and no other digit group.
    - **(b) Amex means credit:** `AMEX` or `AMERICAN EXPRESS` prefills `credit_card` unless the receipt says `DEBIT`. If the receipt has any other method word (`CASH`, or `CREDIT` together with `CASH`), the existing more-than-one rule applies and the method stays null.
    - Narrow "A brand alone doesn't choose credit or debit" to the other brands.
    - Keep "OCR text is never stored or logged."
  - STATUS next steps: the web lane builds (a) and (b) with synthetic unit tests.

Branch: `owner/ci-reliability` from `main`. One PR. Never push to main, and never merge.

## Out of scope
- The `checks`, `data-files`, `gitleaks` and `lane-scope` jobs; the playwright config; any `web/` or `supabase/` file; package files and lockfiles.
- Upgrading Playwright or any other dependency, and merging the open Dependabot security PR.
- Deciding #15's two owner questions (they're recorded only).
- Rewriting earlier journal days.

## Verification
- [x] `git diff --name-only main` lists only `.github/workflows/ci.yml`, `.github/dependabot.yml`, this spec, `docs/STATUS.md`, `docs/journal/2026-12-01.md`, `docs/manual-config.md`, `docs/roadmap.md` and `docs/tasks/2026-11-29-pilot-contracts.md` (8 files).
- [x] Contract: `grep -n 'AMERICAN EXPRESS 1234'` finds the new rule. The rule names the no-trailing digit, `.`, `,` or digit-group condition. The Amex-to-`credit_card` rule names its `DEBIT` exception and says a conflicting method word leaves the method null. "OCR text is never stored or logged" is still there. `git diff main -- docs/tasks/2026-11-29-pilot-contracts.md` changes only the Amendments list and the OCR prefill bullet.
- [x] `grep -n 'playwright install' .github/workflows/ci.yml` prints nothing. `grep -n 'timeout-minutes: 20'` and `grep -n '@sha256:1507cbfc' .github/workflows/ci.yml` each print one line, in the `web` job.
- [x] Tag matches the lockfile: the `v1.65.1` in the image tag equals `node -p 'require("./web/package-lock.json").packages["node_modules/@playwright/test"].version'`.
- [x] Digest is live and old enough: `curl -sI` on the MCR manifest for `v1.65.1-noble` returns `docker-content-digest: sha256:1507cbfc…`, and the amd64 config's `created` is on or before 2026-11-17.
- [x] Every `uses:` in ci.yml is still a 40-hex SHA (`grep -nE 'uses: [^@]+@[0-9a-f]{40} ' ` count equals the total `uses:` count), and every checkout keeps `persist-credentials: false`.
- [x] Both YAML files parse: `uv run python -I -c 'import yaml,sys;[yaml.safe_load(open(f)) for f in sys.argv[1:]]' .github/workflows/ci.yml .github/dependabot.yml`. If PyYAML isn't in the venv, the schema check below covers dependabot.yml.
- [x] Schema: `uvx --exclude-newer 2026-11-17 check-jsonschema --builtin-schema vendor.dependabot .github/dependabot.yml` prints `ok -- validation done`, and `uvx --exclude-newer 2026-11-17 check-jsonschema --builtin-schema vendor.github-workflows .github/workflows/ci.yml` passes. This is a one-off run; nothing is added to the repo or lockfile.
- [x] dependabot.yml has three updates (`npm` with `/web`, `uv` with `/`, `github-actions` with `/`). Each has `interval: monthly`, `open-pull-requests-limit: 2`, `cooldown.default-days: 14` and a minor-and-patch group for version updates.
- [x] Edge case: the `npm` entry ignores `@playwright/test`, `playwright` and `playwright-core`, and has a comment pointing to the CI image digest.
- [x] **CI on the PR:** the `web` job runs in the container, with no install step, and e2e has no failures and the same pass and skip counts as #15's Linux CI run across chromium, webkit and iphone in under 20 minutes. Evidence: the run URL and the job log lines. Result: run 46790138205: the `web` job took 1m41s; e2e ran 36 tests, 31 passed and 5 skipped. That is the same as #15's Linux CI run 46782786542 (31 passed, 5 skipped). The 33/3 figure was from #15's local macOS run, where fewer specs skip.
- [x] Edge case: in the container log, `npx playwright --version` (or the e2e start) finds browsers under `/ms-playwright` with no download. A version mismatch would fail with "Executable doesn't exist", not hang. Result: the image was pulled by digest in "Initialize containers". The log has no browser download and no install step, and e2e started straight away.
- [x] Must not change: the `checks`, `data-files`, `gitleaks` and `lane-scope` jobs pass, and `git diff main -- .github/workflows/ci.yml` shows changes only inside the `web:` job. Result: run 46790138205 shows checks, data-files, gitleaks and lane-scope all as success.
- [x] Must not change: `git diff main -- docs/journal/ | grep '^-[^-]'` prints nothing (append only).
- [x] Privacy: the firm's name and email appear in none of the changed files. The owner gives the terms to grep for in the terminal only, and they never go into a file. `uv run pre-commit run --all-files` passes (gitleaks included). Result: on 2026-12-01 the owner ran the grep for the firm's name, email and `0423` against `git diff --cached main` in the terminal. No matches (exit 1).
- [x] The docs mention #15, #16, `20261201120000_payment_fields.sql`, "admin bypass" (twice), "2026-12-13", Chrome and Edge, and "hundreds of receipts".
- [x] The reviewer and security-reviewer subagents run once, after all edits. Their findings are fixed or reported. Result: security reviewer PASS (3 low items, fixed or recorded). Reviewer: changes needed, all fixed (the journal's run history, the contract wording, the mutation wording, the file count).
- [x] The PR is opened from `owner/ci-reliability`. Nothing is pushed to main. Result: PR #17.
- [ ] After merge (owner): the repo's Insights → Dependency graph → Dependabot tab shows all three ecosystems with no config errors.

## Open questions
None. Owner answers (2026-12-01):
- Playwright packages are ignored by Dependabot version updates and bumped by hand with the image digest.
- The schema checks run as one-off `uvx --exclude-newer 2026-11-17 check-jsonschema`, so the tool follows the 14-day rule.
- The schedule is monthly, with a limit of 2 and minor and patch updates grouped into one PR per ecosystem. Security updates stay immediate.
- Contract amendment for the OCR prefill rules (a) and (b). If AMEX appears with another method word, the method stays null.
