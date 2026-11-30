# Task: Owner docs PR for the pilot (ADR 0015, docs rules, lanes)

**Date:** 2026-11-29
**Status:** approved
**Risk:** high. It writes the pilot's security model (auth, MFA, RLS, no app-level encryption), turns on two lanes and widens the owner-only list that the lane guard and CI enforce.

## Goal
The owner (Aayush) decided on a managed-services **pilot** (photo capture and an archive for the firm, due 2026-12-01). This PR writes those decisions into the repo before anyone builds, so that agents in the new web and api lanes work from accepted records rather than chat. Done means:
- ADR 0015 is accepted.
- The roadmap, brief and CLAUDE.md match ADR 0015.
- The documentation rules (STATUS, journal, manual-config) are adopted and every known stale doc is fixed.
- The web and api lanes are active, and dependency files are owner-only.
- All of this is in one PR from a branch, with CI green.

Naming used everywhere: **Pilot** = capture and archive for the firm now. **MVP** = v0.1 with matching, unchanged.

## Context
- `APPLY.md` (untracked, **never commit it**): steps 1–5 of the docs adoption. Contains the exact text of the CLAUDE.md section and the PR template section.
- `docs/STATUS.md`, `docs/manual-config.md`, `docs/journal/` (README plus 2026-11-27, 2026-11-28 and 2026-11-29; untracked, written by the owner): add them. STATUS's "Known stale docs" lists the items to fix.
- `CLAUDE.md`: line 7 payment wording, "Architecture boundaries", rules 1, 2 and 4, "Agent lanes", "Current phase".
- `.github/pull_request_template.md`: add the "Docs updated" section.
- `docs/decisions/README.md`: index and template. Notes go under `## Notes` and never change a decision. `0001`, `0005` and `0007` get dated notes. `0005` has no Notes heading yet.
- `docs/roadmap.md`: line 28 "First release" section; `(first release)` markers in Phases 1, 3, 5, 6 and 7; 0.2/0.3 status; line 16 says `lanes.yaml` (actual: `lanes.toml`).
- `docs/brief.md`: the first-release text at lines 49, 65, 71, 130, 143, 166–182, 192 and 195.
- `docs/tasks/2026-11-28-first-release.md` (status approved → done); `docs/tasks/2026-11-28-demo-slice.md` (draft → superseded).
- `lanes.toml` and `.github/CODEOWNERS` must list the same owner-only globs, which `tools/test_lanes.py::test_codeowners_matches_owner_only` enforces.
- `tools/test_lanes.py`: lines 96–98 assert that api and web are inactive. Lines 203–205 and 241 use `api` as the example of an inactive lane.
- `tools/lanes.py`: the guard and CI checker (`check-diff`, `launch-check`). Read only; it does not change.
- Owner decisions: the `/task` arguments and the answers below.

**Owner answers (2026-11-29):**
1. `tools/test_lanes.py` may change: assert that api and web are active, and make the inactive-lane tests use a small temporary config.
2. Add `**/package.json`, `**/package-lock.json` (npm), `**/.npmrc`, `**/pnpm-lock.yaml`, `**/yarn.lock` and `**/bun.lock*` to owner_only **and** CODEOWNERS.
3. The pilot has no app-level encryption. It relies on Supabase encryption at rest, RLS with aal2, and a private bucket, and stores only the processed image (the firm keeps the paper as the original). ADR 0005 and ADR 0007's rule on keeping originals are **revisited before the MVP**; they are not automatically applied again.

**Owner answers after the review (2026-11-29):**
4. Narrow the api lane to `supabase/migrations/**` and `supabase/tests/**`. Make owner-only (lanes.toml, CODEOWNERS, tests): `npm-shrinkwrap.json`, `.pnpmfile.cjs`, `.yarnrc`, `.yarnrc.yml`, `bunfig.toml`, `supabase/config.toml`, `supabase/functions/**`, `supabase/seed.sql`, the `vite`, `vitest`, `playwright`, `eslint`, `postcss` and `tailwind` config files, `web/functions/**`, `_headers`, `_redirects` and `wrangler.toml`.
5. ADR 0015 gets a `Departs from (pilot only)` header line, and the decisions README gets a rule for it. The pilot has a write audit: an append-only `audit_log` filled by triggers on clients and receipts, with no update or delete policy and a test; read auditing is revisited before the MVP. No separate staging before real firm data exists (the usability test runs on `crinkl-pilot` with synthetic or printed receipts before the invite); a separate staging project is required before any change is tested after real firm data exists.
6. Tesseract.js worker, wasm and language data are self-hosted; the CSP allows `'wasm-unsafe-eval'` in script-src and keeps connect-src to self plus Supabase.
7. ADR 0015 also states: storage policies with `aal2` and path-based membership, plus tests; short-lived signed URLs, image-only bucket with a size limit; owner-only membership writes, plus a test; anonymous sign-ins and OAuth off; no unchecked `SECURITY DEFINER` functions or definer views; `EXECUTE` revoked from anon and public; GraphQL off unless used; an anon-can-do-nothing test; only the owner applies migrations, from main; a strict CSP and a no-other-origin Playwright check; the raw photo is never uploaded; the agent credentials gate before the first lane session.

**Files this task may change.** Owner-only: `CLAUDE.md`, `.github/pull_request_template.md`, `.github/CODEOWNERS`, `lanes.toml`, `tools/test_lanes.py`, `docs/decisions/0015-pilot-stack.md`, `docs/decisions/README.md`, and appended dated notes on `docs/decisions/0001`, `0005` and `0007`. Not owner-only: `docs/STATUS.md`, `docs/manual-config.md`, `docs/journal/**`, `docs/roadmap.md`, `docs/brief.md`, `docs/tasks/2026-11-28-first-release.md`, `docs/tasks/2026-11-28-demo-slice.md`, `docs/tasks/2026-11-29-pilot-owner-docs.md`.

## Steps
1. `git switch -c owner/pilot-docs` from an up-to-date `main`. The owner session runs in the main checkout.
2. **Add the owner docs as written**: STATUS.md, manual-config.md and journal/. Then:
   - **STATUS.md:** delete "Known stale docs". In "Next steps", change "Next.js" to Vite + React + TypeScript on Cloudflare Pages. Mark step 1 (verification) and the Supabase half of step 2 as done, and step 3 as this PR. Add an owner step: approve the web dependency list (below).
   - **Journal:** leave it unchanged. Propose a 2026-11-29 addendum at the end of the session for the owner to approve.
3. **CLAUDE.md:**
   - Add the APPLY.md "Documentation" section after "Agent lanes".
   - Line 7: card and cash for v0.1; checks, invoices and refunds in v0.2 (ADR 0014).
   - Architecture boundaries: a pilot note (ADR 0015). `web/` talks directly to Supabase with the publishable key. `supabase/` holds migrations, policies and their tests. `api/` is the MVP backend, revisited before Phase 5.
   - Rule 1, pilot form: RLS policies check firm membership through `auth.uid()` and require `aal2`.
   - Rule 2 for the pilot: no receipt data goes to any outside processor beyond Supabase and Cloudflare.
   - Rule 4: a pilot note naming ADR 0015 and the revisit.
   - New rule: the service-role key and the database password never go to agents, the repo or the app.
   - Lanes: add web (`web/`) and api (`supabase/`).
   - "Current phase": PR A and PR B are merged; CODEOWNERS and lane-scope are done; the pilot is current.
   - Note that `web/CLAUDE.md` and `supabase/CLAUDE.md` don't exist yet (a follow-up in STATUS).
4. **PR template:** add the "Docs updated" section from APPLY.md after "Eval delta".
5. **ADR 0015 "Pilot stack"** (Accepted, 2026-11-29, Decider: Aayush Rai), using the README template:
   - **Context:** the deadline; buy the plumbing, build what differentiates Crinkl.
   - **Options:** custom FastAPI backend (rejected for the pilot); Vercel Hobby (rejected: non-commercial use only); Cloudflare Pages free plan (commercial use allowed); Next.js versus a Vite SPA.
   - **Decision**, with every bullet from the task arguments:
     - Supabase auth with email and password, invite-only (sign-ups disabled), TOTP MFA required and enforced in RLS (aal2).
     - RLS on every table, each with a test; a private bucket.
     - Photos processed in the browser (shrink, black and white, contrast, manual crop, many-photo upload); re-encoding strips EXIF and GPS. Stretch goal: several receipts in one photo.
     - Tesseract.js OCR prefill and manual fixes.
     - No backups; the firm keeps the paper.
     - Free-tier limits: the project pauses after 1 week inactive, 1 GB storage, 500 MB database.
     - Key handling (publishable key in the app; service-role key and DB password never shared).
     - Owner answer 3 (no app-level encryption, processed image only, revisit before the MVP).
     - How ADRs 0002 and 0008 apply in pilot form.
     - No matching, eval harness, audit pack or quotas in the pilot.
   - **Consequences:** pausing risk; no backups; the operator can read the data (say so plainly); ADR 0012 widening stays deferred; revisit triggers.
6. **Notes on 0001, 0005 and 0007:** append `**2026-11-29:**` notes. 0001: the pilot uses Supabase Postgres, not Neon. 0005: not applied in the pilot; revisit before the MVP. 0007: the pilot uses a Supabase private bucket, stores only the processed image (EXIF stripped), and has no audit pack; Q1 is revisited before the MVP. Add `## Notes` to 0005. Add row 0015 to the index. No other line in these ADRs changes.
7. **Roadmap:**
   - Replace the "First release" section with a "Pilot (ADR 0015; owner decision 2026-11-29)" section: scope in and out, build order (contracts PR → api and web lanes → OCR → deploy → usability test → security review → invite the firm), and a done-when.
   - Remove the `(first release)` markers.
   - Mark 0.2 done and list 0.3 progress; fix `lanes.yaml` → `lanes.toml`.
   - Phase 5: one line saying the MVP backend choice (FastAPI or extending Supabase) is revisited before Phase 5.
   - Leave all other MVP and v0.2+ content unchanged.
8. **Brief:**
   - Replace the first-release items (Scope In and Out, success criteria, decisions table, risks) with Pilot equivalents that cite ADR 0015.
   - Open questions: mark MFA method, hosting and frontend stack as decided for the pilot by ADR 0015. Staff roles, firm-wide views and the usability test stay open, reworded for the pilot.
   - "Rejected options": add a custom backend for the pilot and Vercel Hobby; keep the demo-slice entry and add that its replacement, the first release, was in turn replaced by the pilot.
9. **lanes.toml:**
   - `[lanes.api]`: `active = true`, `allow = ["supabase/**", "docs/tasks/**"]` (no `api/` until the MVP); comment "pilot: migrations, policies, tests".
   - `[lanes.web]`: `active = true`, `allow = ["web/**", "docs/tasks/**"]`.
   - Add the six dependency-file globs from owner answer 2 to `owner_only` and to CODEOWNERS (`@aayush24rai`).
10. **tools/test_lanes.py:**
    - Line 96–98 test: assert that api and web are **active**.
    - Inactive-lane tests (203–205, 241): write a temporary config with an inactive lane and check against it.
    - Add a test that the web lane is denied `web/package.json` and allowed `web/src/App.tsx`, and the api lane is allowed `supabase/migrations/x.sql`.
11. **manual-config.md:**
    - Replace the "Supabase" bullet under "Accounts to create": project `crinkl-pilot`, org `crinkl`, Free plan, Americas region; sign-ups disabled; Data API on; automatic grants off; automatic RLS on. No keys or URLs that embed them.
    - Hosting (Cloudflare Pages) stays "not yet created".
12. **Task statuses:** first-release → `done` (with a line saying the pilot replaced it, ADR 0015); demo-slice → `superseded`.
13. Save this spec to `docs/tasks/2026-11-29-pilot-owner-docs.md`.
14. Run the Verification list.
15. Run the `reviewer` and `security-reviewer` subagents **once**, in parallel, after all edits, and fix the real findings.
16. Commit: no attribution trailers, and `/simplify` is skipped (this is docs plus a test). Push the branch and open one PR with What, Why, How tested, Eval delta "n/a: docs and config only", Docs updated, and the **proposed web dependency list** (below). Never push to main and never merge.

### Proposed web dependencies (owner decides; not added in this PR)
- **Runtime:**
  - `react`, `react-dom`
  - `@supabase/supabase-js`
  - `tesseract.js` (OCR; the worker and language data are served from our own origin, not a CDN, so no request leaves Supabase or Cloudflare)
  - `react-router-dom` (client list → client → archive routes)
- **Dev:**
  - `vite`, `@vitejs/plugin-react`, `typescript`
  - `vitest`, `@testing-library/react`, `jsdom`
  - `@playwright/test`
  - `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`
- **Built by hand rather than added as packages:** cropping and image processing with Canvas (shrink, black and white, contrast, re-encode). No UI kit for the pilot.
- **Supabase CLI** for migrations and `supabase test db` (pgTAP), run through `npx`. It needs Docker locally.

## Out of scope
- No `web/` or `supabase/` code, no `package.json`, no migrations.
- No changes to `tools/lanes.py` or `tools/lane-session.sh`, ADRs other than the notes named above, ADR 0012 (widening it stays deferred), the decisions of 0001, 0005 and 0007, the library or eval lanes, or `.github/workflows/`.
- No `web/CLAUDE.md` or `supabase/CLAUDE.md` (a follow-up).
- `APPLY.md` is not committed; delete it locally only after the PR is open and the owner agrees.

## Verification
- [ ] `uv run pytest` passes, including the updated and new `tools/test_lanes.py` tests.
- [ ] `uv run ruff check . && uv run ruff format --check . && uv run mypy` pass.
- [ ] `uv run pre-commit run --all-files` passes, including gitleaks.
- [ ] `git diff --name-only main...HEAD` lists only files from "Files this task may change", and `APPLY.md` is not among them (`git ls-files APPLY.md` is empty).
- [ ] Lane check (this is the edge case): run `printf 'web/src/App.tsx\n' | uv run python tools/lanes.py check-diff --config lanes.toml --author crinkl-bot --head-ref web/x`, which passes. The same command with `web/package.json` fails as owner-only. `supabase/migrations/0001.sql` on `api/x` passes. `src/crinkl/x.py` on `api/x` fails as outside the lane.
- [ ] `test_codeowners_matches_owner_only` passes: CODEOWNERS and owner_only list the same globs, including all six new ones.
- [ ] Must not change: `git diff main...HEAD -- docs/decisions/0001-*.md docs/decisions/0005-*.md docs/decisions/0007-*.md` shows only added lines, all under `## Notes`.
- [ ] Must not change: the library and eval lane entries and the 20 existing owner_only globs in `lanes.toml` are unchanged (check the diff).
- [ ] Must not change: the roadmap's v0.1 Phases 1–8 scope and its v0.2, v0.3 and v1.0 sections are unchanged apart from the removed `(first release)` markers, the 0.2/0.3 status, `lanes.toml` and the Phase 5 revisit line (check the diff).
- [ ] `grep -n "Known stale docs" docs/STATUS.md` returns nothing. Each of its five former items is fixed: check CLAUDE.md line 7, the CLAUDE.md "Current phase", both task statuses, the roadmap 0.2/0.3 entries, and the FastAPI/pilot wording in the roadmap and brief.
- [ ] `grep -rn -i "first release" docs/roadmap.md docs/brief.md CLAUDE.md` returns only historical mentions (the rejected-options entry and the decisions table history), each one saying the pilot replaced it.
- [ ] ADR 0015 contains each decision bullet from the task arguments: check for Cloudflare Pages, Vercel Hobby, invite-only, TOTP, aal2, private bucket, EXIF, Tesseract.js, "no backups", the 1 week / 1 GB / 500 MB limits, and the service-role key. The README index has a 0015 row.
- [ ] No secrets: `git diff main...HEAD | grep -n -E "eyJ[A-Za-z0-9_-]{10,}|sb_(publishable|secret)_|service_role\s*[:=]|postgres(ql)?://|supabase\.co"` returns nothing. manual-config names settings only.
- [ ] No personal details: `git diff main...HEAD | grep -n -i -E "@[a-z0-9-]+\.(com|edu|org)"` returns nothing.
- [ ] The CLAUDE.md Documentation section matches APPLY.md step 2 word for word. The PR template has the "Docs updated" heading and comment from step 3.
- [ ] Both reviewers ran once after all edits. Their findings and what was done about each are in the PR description.
- [ ] The PR is open from `owner/pilot-docs` against `main`, and `main` is untouched locally and remotely (`git log origin/main -1` is still `9180fa2` or the owner's later merge).

## Open questions
None. All three were answered on 2026-11-29 (see Context).
