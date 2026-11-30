# Task: Owner scaffold PR for the pilot (web app, Supabase project files, lane contract)

**Date:** 2026-11-29
**Status:** approved
**Risk:** high. It adds the app's dependency tree and install path, the CSP, the auth config (sign-ups, MFA), CI, and the contract that every RLS policy will be built from.

## Goal
The web and api lanes can start building the pilot (ADR 0015) from a scaffold the owner approved: a buildable Vite + React + TypeScript app with self-hosted Tesseract assets and a strict CSP, a Supabase project folder with the auth settings from ADR 0015, a written data and RLS contract, lane files for both lanes, and a CI job for the web app. Done means one PR from `owner/pilot-scaffold`, CI green, both reviewers run once.

## Context
- `docs/decisions/0015-pilot-stack.md`: every rule this PR encodes (auth, RLS, storage, API surface, photos, CSP, audit log, keys).
- `docs/tasks/2026-11-29-pilot-owner-docs.md` "Proposed web dependencies" and PR #8 body: the approved dependency list.
- `lanes.toml`, `.github/CODEOWNERS`: owner-only globs. This PR touches these owner-only paths: `web/package.json`, `web/package-lock.json`, `web/.npmrc`, `web/vite.config.ts`, `web/vitest.config.ts`, `web/eslint.config.js`, `web/playwright.config.ts`, `web/public/_headers`, `supabase/config.toml`, `.github/workflows/ci.yml`, `.gitignore`, `web/CLAUDE.md`, `supabase/CLAUDE.md`, plus the root `CLAUDE.md` sentence and an ADR 0015 note (owner answers 3 and 4). Not owner-only: `docs/STATUS.md` and `docs/manual-config.md` (follow-ups and the hosted project's settings, owner decisions after the review). After the review the owner also chose to make the contract owner-only in this PR: `lanes.toml`, `.github/CODEOWNERS` and `tools/test_lanes.py` (two denied-path cases).
- `.gitignore`: already ignores `node_modules/`, `dist/`, `web/dist/`, `.env`, `.env.*` (with `!.env.example`).
- `.pre-commit-config.yaml` and the CI `data-files` job: block `.gz` and other archives anywhere outside `evals/data/synthetic/`; they check tracked files, so generated, gitignored files are fine.
- `.github/workflows/ci.yml`: existing jobs `checks`, `data-files`, `gitleaks`, `lane-scope`; pattern for SHA-pinned actions with `persist-credentials: false`.
- `src/crinkl/CLAUDE.md`: shape to copy for the two new lane files (You may edit / Rules / When something blocks you / Commands / Pull requests).
- `web/.gitkeep`: the only file in `web/` today; removed.
- Toolchain: local Node 26.13 / npm 11.20; CI uses Node 24 LTS. Docker Desktop is installed and running (`docker info`: Server Version 29.9.3, Docker Desktop), so the api lane runs `supabase start` / `supabase test db` locally. The `docker` CLI isn't on this shell's PATH (it lives at `/Applications/Docker.app/Contents/Resources/bin/docker`); the Supabase CLI talks to the Docker socket, and the Verification step below confirms it works.
- `docs/decisions/0015-pilot-stack.md`: gets a dated `## Notes` entry for staff accounts (owner answer 4). The decisions README rule: notes go under `## Notes` and never change a decision.

## Steps
1. `git switch -c owner/pilot-scaffold` from up-to-date `main` (`b904453`).
2. **Pick versions.** (`typescript` is 6.0.3, not 7.0.2: `typescript-eslint` 8.72.2 accepts only `<6.1.0`.) For every direct dependency, the newest version published on or before **2026-11-15** (`npm view <pkg> time --json`). Generate the lockfile with `npm install --before=2026-11-15` so transitive deps meet the 14-day rule too. Record the chosen versions and publish dates in the PR body.
3. **web/** (scaffold by hand, not `npm create vite`, to avoid extra template files):
   - `package.json`: `"private": true`, `"type": "module"`, `"engines": {"node": ">=24"}`. Exact versions only.
     - deps: `react`, `react-dom`, `@supabase/supabase-js`, `tesseract.js`, `react-router-dom`.
     - devDeps: `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`, `@testing-library/react`, `jsdom`, `@playwright/test`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `supabase`, plus (owner answer 1) `@types/react`, `@types/react-dom`, `@eslint/js`, `globals`, and runtime `@tesseract.js-data/eng`.
     - scripts: `assets` (`node scripts/copy-tesseract-assets.mjs`), `dev` (`npm run assets && vite`), `build` (`npm run assets && vite build`) — chained, not `pre*` hooks, because `ignore-scripts=true` also skips `pre`/`post` scripts; `preview`, `typecheck` (`tsc -b --noEmit` or `tsc -p tsconfig.app.json --noEmit`), `lint` (`eslint .`), `test` (`vitest run`), `test:e2e` (`playwright test`).
   - `.npmrc`: `save-exact=true` and `ignore-scripts=true` (owner answer 2: no dependency install scripts run, CI included).
   - `package-lock.json`: committed.
   - `vite.config.ts` (react plugin), `vitest.config.ts` (jsdom), `eslint.config.js` (flat config: `@eslint/js` recommended, typescript-eslint recommended, react-hooks; ignores `dist`, `public/tesseract`), `playwright.config.ts` (webServer `npm run build && npm run preview`, chromium only, no tests yet: the no-other-origin spec is web-lane work).
   - `tsconfig.json` / `tsconfig.app.json` / `tsconfig.node.json`: strict.
   - `index.html`, `src/main.tsx`, `src/App.tsx` (a placeholder heading only), `src/vite-env.d.ts` typing `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, `src/App.test.tsx` (renders the heading; so `vitest run` has a test).
   - `.env.example`: `VITE_SUPABASE_URL=https://your-project-ref.supabase.co` and `VITE_SUPABASE_ANON_KEY=your-publishable-key` (placeholders, no real values).
4. **Self-hosted Tesseract** (`web/scripts/copy-tesseract-assets.mjs`, no new deps): copies from `node_modules` into `web/public/tesseract/` (gitignored), which Vite then serves in dev and copies into `dist/`:
   - `tesseract.js/dist/worker.min.js`
   - every `tesseract.js-core/tesseract-core*.wasm.js` variant (the worker picks one by CPU features)
   - English data from `@tesseract.js-data/eng` (`4.0.0_best_int/eng.traineddata.gz`), **gunzipped** with `node:zlib` to `eng.traineddata`, so no `.gz` exists even on disk under `public/`.
   - Document the createWorker options the web lane must use in `web/CLAUDE.md`: `workerPath: '/tesseract/worker.min.js'`, `corePath: '/tesseract/'`, `langPath: '/tesseract'`, `gzip: false`, `workerBlobURL: false` (so no `blob:` worker is needed in the CSP).
5. **web/public/_headers** (`/*`):
   - `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://hczspqcijefbcjjfjlei.supabase.co; img-src 'self' blob: https://hczspqcijefbcjjfjlei.supabase.co; worker-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`
   - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` (photo capture uses `<input type="file" capture>`, which needs no permission), `Strict-Transport-Security: max-age=31536000`.
   - `img-src` includes the Supabase origin (signed URLs) and `blob:` (crop previews); `data:` was dropped after the security review; flagged in the PR body as an addition to the ADR's two named directives.
6. **supabase/**: from the repo root `web/node_modules/.bin/supabase init` (the CLI binary comes from the integrity-pinned optional package `@supabase/cli-<platform>`, so it needs no install script) (the pinned CLI; no login, no link). Then:
   - `config.toml`: `[auth] enable_signup = false` (in CLI 3.1.0 this is the only sign-up switch; `[auth.email] enabled` turns off email login entirely and stays `true`), `enable_anonymous_sign_ins = false`; `[auth.mfa.totp] enroll_enabled = true`, `verify_enabled = true`; `[auth.email] enable_confirmations = false` and `secure_password_change = false` (with no email, a password change can't depend on an emailed nonce); `minimum_password_length = 12`; `[auth.email] require_current_password = true` (owner decision after the review: a stolen session can't change the password); every `[auth.external.*]` stays `enabled = false`; `[api] schemas = ["public"]` (GraphQL schema not exposed). A header comment says it configures the **local** stack only; the hosted project's settings are set by the owner in the dashboard (`docs/manual-config.md`).
   - Delete the `supabase/.gitignore` that init writes (root `.gitignore` covers it) and any `.vscode/` it offers (decline).
   - `migrations/.gitkeep`, `tests/.gitkeep`.
7. **Contract** `docs/tasks/2026-11-29-pilot-contracts.md` (see "Contract outline" below).
8. **Lane files** `web/CLAUDE.md`, `supabase/CLAUDE.md` (shape of `src/crinkl/CLAUDE.md`), with the ADR 0015 rules listed below. ADR 0015: add `## Notes` with a `**2026-11-29:**` note: staff accounts are created by the owner in the Supabase dashboard with a temporary password and marked confirmed; the pilot sends no auth emails (the default SMTP only delivers to org team members); first login requires TOTP enrollment, then a password change; no invite or password-reset email flows. Root `CLAUDE.md`: change only the sentence "The web and api lanes have no lane file yet; follow this file and ADR 0015." to point at `web/CLAUDE.md` and `supabase/CLAUDE.md` (owner answer 3).
9. **.gitignore** add: `supabase/.temp/`, `supabase/.branches/`, `supabase/snippets/` (Studio's saved SQL, created by `supabase stop`), `.wrangler/`, `.dev.vars`, `.env*.local` (explicit, though `.env.*` covers it), `web/public/tesseract/`, `web/test-results/`, `web/playwright-report/`. `node_modules/` and `dist/` exist already.
10. **CI** new `web` job: `actions/checkout` (existing SHA, `persist-credentials: false`), `actions/setup-node` pinned by full SHA of a release ≥14 days old, `node-version: "24"`, `working-directory: web`; `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. No npm cache (avoids cache-poisoning questions; install is small).
11. Run Verification. Then `reviewer` and `security-reviewer` **once, in parallel**, after all edits; fix real findings, list the rest in the PR body.
12. `/simplify`, commit (no attribution trailers), push `owner/pilot-scaffold`, open one PR (What, Why, How tested, Eval delta "n/a", Docs updated, chosen versions, reviewer findings). Never push to main, never merge.

### Contract outline (`docs/tasks/2026-11-29-pilot-contracts.md`)
- **Tables** (all `public`, uuid PKs `default gen_random_uuid()`, `created_at timestamptz default now()`):
  - `firms(id, name)`.
  - `firm_members(firm_id → firms, user_id → auth.users, PK(firm_id, user_id))`. No role column (staff roles are an open question in the brief).
  - `clients(id, firm_id → firms, name, created_by default auth.uid())`, `unique(id, firm_id)`.
  - `receipts(id, firm_id, client_id, vendor text null, receipt_date date null, total_cents bigint null check ≥ 0, status text check in ('draft','confirmed') default 'draft', storage_path text unique not null, created_by default auth.uid(), updated_at)`; FK `(client_id, firm_id) → clients(id, firm_id)` so a receipt can't point at another firm's client; check `storage_path = firm_id || '/' || client_id || '/' || id || '.jpg'`.
  - `audit_log(id bigint identity, firm_id, actor uuid, table_name, row_id uuid, action text check in ('insert','update','delete'), at timestamptz default now())`. Never vendor, amounts, text.
- **Storage:** private bucket `receipts`, created in a migration: `public = false`, `allowed_mime_types = ['image/jpeg']` (the path fixes `.jpg`), `file_size_limit = 2 MB`. Object name `{firm_id}/{client_id}/{receipt_id}.jpg`. Signed URLs ≤ 300 s.
- **RLS rules** (every policy `to authenticated`, each includes `(select auth.jwt()->>'aal') = 'aal2'`; membership = `firm_id in (select firm_id from firm_members where user_id = (select auth.uid()))`):
  - `firms`: select for members. No insert/update/delete.
  - `firm_members`: select own rows (`user_id = auth.uid()`). No insert/update/delete (owner writes via dashboard or migration). Test: an invited user can't add themselves to another firm.
  - `clients`: select, insert, update for members. No delete in the pilot.
  - `receipts`: select, insert, update, delete for members; insert/update `with check` membership and `created_by = auth.uid()` on insert.
  - `audit_log`: no policies for `authenticated` at all (owner reads via dashboard). Filled by `after insert/update/delete` triggers on clients and receipts via a `SECURITY DEFINER` function in a non-exposed schema `private`, `set search_path = ''`, `EXECUTE` revoked from public/anon/authenticated.
  - `storage.objects` (bucket `receipts`): select, insert, delete when `aal2`, `(storage.foldername(name))[1]` is a member firm and `[2]` is a client of that firm. No update (no overwrite).
  - Grants: automatic grants are off, so migrations grant explicitly to `authenticated` only what the policies above need; nothing to `anon`. `revoke execute on all functions ... from public, anon` plus default privileges. No views without `security_invoker`. GraphQL not exposed.
- **Required tests** (pgTAP, `supabase/tests/`): for every table and storage: cross-firm denial, `aal1` denial, anon can read/write nothing, firm_members self-insert denied, audit_log rows can't be updated/deleted and triggers write them without receipt fields.
- **Who builds what:**
  - **api lane:** all migrations above, bucket, storage policies, grants, triggers, pgTAP tests.
  - **web lane:** UI routes (sign-in, first-login flow: required TOTP enrollment then required password change, change-password page, MFA verify, clients, capture, archive; no email-based flows), image processing (shrink, B/W, contrast, crop, re-encode to JPEG; reject on failure), EXIF-stripping test, Tesseract prefill, Playwright no-other-origin spec, hand-written types matching this contract until `supabase gen types` can run.
  - **owner:** dashboard auth settings (sign-ups off, secure password change off, min length 12, TOTP on), creating staff users with temporary passwords marked confirmed, resetting lost factors/passwords, applying migrations from `main`, Cloudflare Pages, `_headers`, dependencies, inviting users and writing `firm_members`.
- **Staff accounts (no email in the pilot):** the owner creates each user in the dashboard with a temporary password, marked confirmed, and writes their `firm_members` row. No invite, magic-link, signup or password-reset email flows.
  - First login (web lane): sign in → if no verified TOTP factor, **required** TOTP enrollment and verify (session reaches `aal2`) → **required** password change (`auth.updateUser({ password, current_password })`, ≥ 12 chars), then set `user_metadata.password_changed_at`. A user with a verified factor but no `password_changed_at` is sent to the password change before anything else. Every tenant route requires `aal2` and `password_changed_at`.
  - A change-password page for signed-in (`aal2`) users.
  - Lost TOTP device or password: the owner resets it in the dashboard (delete the factor / set a new temporary password and clear `password_changed_at`). Recorded as an owner step in the contract.
  - `user_metadata` is user-writable, so `password_changed_at` is a UX gate only; the security boundary stays `aal2` in RLS.
- **Upload order:** client generates `receipt_id`, inserts the `draft` row, uploads the processed JPEG to its path, then updates fields. A failed upload deletes the row.

### Lane file rules
- **Both:** read root CLAUDE.md, ADR 0015, the contract; never ask for or use the service-role key or DB password; no `supabase login`/`link`/`db push`; owner-only paths; stop-don't-work-around; PR via `gh pr create` as crinkl-bot; never merge.
- **web/CLAUDE.md:** may edit `web/**` except owner-only files; only the publishable key, from `import.meta.env`; no requests to any origin but self and Supabase (no CDNs, fonts, analytics); Tesseract options above; never upload the raw photo (reject if processing fails); signed URLs ≤ 300 s; no receipt data in logs/console; commands `npm run typecheck && npm run lint && npm test && npm run build`.
- **supabase/CLAUDE.md:** may edit `supabase/migrations/**`, `supabase/tests/**`; every table RLS + tests incl. cross-firm and `aal1` denial; `aal2` in every policy; no unchecked `SECURITY DEFINER`, no definer views; no policies writing `firm_members`; never edit `config.toml`/`seed.sql`/`functions/`; commands: `web/node_modules/.bin/supabase test db` (needs Docker on PATH).

## Out of scope
- No UI beyond a placeholder, no migrations, no tests beyond the smoke test, no Playwright specs.
- No `supabase login`, `link`, `db push` or `config push`; no Cloudflare/wrangler login or deploy.
- No change to root `CLAUDE.md` beyond the one sentence, no change to ADR 0015 beyond the appended note, `lanes.toml`, CODEOWNERS, `tools/`, ADRs, `.pre-commit-config.yaml`, other CI jobs, the library or eval lanes.
- No DB-test CI job (follow-up in STATUS; the api lane runs `supabase test db` locally).

## Verification
- [ ] `cd web && npm ci && npm run typecheck && npm run lint && npm test && npm run build` all exit 0 (output in PR).
- [ ] `jq '[.dependencies, .devDependencies] | add | to_entries[] | select(.value | test("^[0-9]+\\.[0-9]+\\.[0-9]+$") | not)' web/package.json` prints nothing (exact versions only).
- [ ] 14-day rule: a script over `package-lock.json` runs `npm view <name>@<version> time` for every direct dependency and prints none later than 2026-11-15. Spot-check 5 transitive entries the same way.
- [ ] `web/dist/tesseract/` contains `worker.min.js`, the `tesseract-core*.wasm.js` files and `eng.traineddata`; `git ls-files | grep -E '\.(gz|wasm)$|public/tesseract'` prints nothing.
- [ ] Edge case: after `rm -rf web/public/tesseract`, `npm run build` recreates it from a clean state.
- [ ] Edge case: after `npm ci` with `ignore-scripts=true` (no install script runs), `web/node_modules/.bin/supabase --version` prints the pinned version.
- [ ] Browser (Playwright MCP, or the project's pinned `@playwright/test` Chromium when the MCP's Chrome isn't installed, with every `_headers` header injected into responses): via `npm run preview`, run a page script that calls `createWorker('eng', 1, {…self-hosted options})` and recognizes a synthetic text canvas; `browser_network_requests` shows only `localhost` URLs. Screenshot saved to `docs/tasks/evidence/` is **not** committed (images blocked); path noted in PR. (Vite preview doesn't apply `_headers`; CSP is checked by inspection below and in the deploy step.)
- [ ] `web/public/_headers` contains exactly the CSP above; apart from the `/*` path line, the only `unsafe` token is `'wasm-unsafe-eval'` and there is no `*` wildcard.
- [ ] `supabase/config.toml`: `grep -nE 'enable_signup|enable_anonymous_sign_ins|enroll_enabled|verify_enabled' supabase/config.toml` shows signup false, anonymous false, TOTP enroll/verify true; `grep -n 'enabled = true' ` under `[auth.external` shows none.
- [ ] `grep -nE 'secure_password_change|enable_confirmations|minimum_password_length' supabase/config.toml` shows false, false, 12, and `require_current_password = true`.
- [ ] Contract has the staff-accounts section (first-login TOTP then password change, change-password page, no email flows); `git diff main...HEAD -- docs/decisions/0015-pilot-stack.md` shows only added lines, all under `## Notes`.
- [ ] Docker check: `web/node_modules/.bin/supabase start` then `supabase status` succeed against the scaffold (empty migrations), then `supabase stop` (proves the api lane can run `supabase test db` locally; no link, no login).
- [ ] `git ls-files supabase` lists only `config.toml`, `CLAUDE.md`, `migrations/.gitkeep`, `tests/.gitkeep`.
- [ ] No secrets: `git diff main...HEAD | grep -nE 'eyJ[A-Za-z0-9_-]{10,}|sb_(publishable|secret)_|service_role\s*[:=]|postgres(ql)?://'` prints nothing; the only `supabase.co` hits are the public project origin in `_headers` and the placeholder in `.env.example`. `git ls-files | grep -E '\.env($|\.)' ` lists only `web/.env.example`.
- [ ] `uv run pre-commit run --all-files` passes (gitleaks, data-file block).
- [ ] `uv run pytest tools/test_lanes.py` passes, including the web and api lanes denied `docs/tasks/2026-11-29-pilot-contracts.md` and `test_codeowners_matches_owner_only`.
- [ ] `grep -nE '^(auto_expose_new_tables|openai_api_key|max_enrolled_factors)' supabase/config.toml` shows `false`, `""`, `1`.
- [ ] Lane check: `git diff --name-only main...HEAD` lists only files named in Steps (including the one-sentence root `CLAUDE.md` change, `git diff main...HEAD -- CLAUDE.md` shows one changed line); lane-scope passes on the PR (owner author).
- [ ] Must not change: `uv run pytest`, `ruff`, `mypy` still pass; the `checks`, `data-files`, `gitleaks`, `lane-scope` jobs in `ci.yml` are byte-identical (`git diff main...HEAD -- .github/workflows/ci.yml` shows only the added `web` job).
- [ ] CI on the PR: all five jobs green; every `uses:` line is a 40-char SHA with a version comment.
- [ ] Both reviewers ran once after all edits; findings and actions in the PR body.

## Open questions
None. Owner answers (2026-11-29): 1) add `@types/react`, `@types/react-dom`, `@eslint/js`, `globals`, `@tesseract.js-data/eng`; 2) `ignore-scripts=true` (the planned `supabase:install` script was dropped after the review: the CLI binary needs no install script); 3) root CLAUDE.md may change the one lane-file sentence; 4) staff accounts are dashboard-created with a temporary password, no auth emails, first-login TOTP then password change, recorded as an ADR 0015 note; 5) Docker Desktop is running, api lane tests DB locally. After the review: 6) accept the `typescript-eslint` audit advisory with a STATUS follow-up; 7) `require_current_password` on; 8) the Docker PATH line in `supabase/CLAUDE.md`; 9) firm membership is added only after a witnessed TOTP enrollment, one factor per user; 10) a confirmed receipt and its photo are locked; 11) the contract is owner-only in this PR.
