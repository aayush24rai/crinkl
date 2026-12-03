# Status

_Last updated: 2026-12-03 (HEIC in Chrome and Edge, #33 in review). Before that, 2026-12-01: payment fields merged and applied; CI Playwright container, Dependabot version updates; OCR diagnostic and parser fixes. Update this file at the end of every session and after every merge._

This is the single place to answer "where are we, and what's next?" Details live in the linked docs. A new chat or agent session should read this first.

## Where things stand

- **Phase 0.2** (tooling, public-repo hygiene): done.
- **Phase 0.3** (agent infrastructure): PR A (#5) and PR B (#7) merged. The GitHub settings for 0.3 are done; see [manual-config.md](manual-config.md). Remaining: PR C, the red-team run, PR D (agent log), PR E (ADR 0013).
- **Product code:**
  - The pilot scaffold (#9): the `web/` app shell, `supabase/` config, the pilot contract, and the web and api lane files.
  - The pilot database (#10): tables, RLS, grants, the receipts bucket, the audit trigger, and pgTAP tests.
  - The pilot web app (#11): sign-in with TOTP, first login, clients, capture, OCR prefill, review, and the archive.
  - The Safari photo fix (#12): photos upload in Safari and on iPhones, including HEIC.
  - Payment fields (#16, #15): method, card brand and card last 4 on receipts. #16 is the migration (columns, checks, backfill of confirmed rows to `unknown`, index, grants) and 47 pgTAP tests; #15 is the review screen, OCR prefill, in-memory card hints and archive filters.
  - PaddleOCR (owner, PR pending, [spec](tasks/2026-12-02-web-paddle-ocr.md), [ADR 0016](decisions/0016-browser-ocr-paddleocr.md)): receipt OCR moves to PP-OCRv5 mobile on onnxruntime-web, in a worker, with self-hosted hash-checked models and recalibrated cut-offs (empty below 60, marked below 95).
  - HEIC in Chrome and Edge (owner, #33 in review, [spec](tasks/2026-12-03-web-heic-chromium.md), [ADR 0017](decisions/0017-browser-heic-decoder.md)): a HEIC that the browser can't decode is converted on selection by libheif-js 1.23.5 in a same-origin worker, to an in-memory PNG; the upload is still the clean JPEG from `processPhoto`. Safari and non-HEIC photos never load the decoder.
  - OCR parser fixes (web lane, PR pending, [spec](tasks/2026-12-01-web-ocr-parser-fixes.md)): a cut-short `AMERICAN EXPRES`, damaged `Total` labels, subtotal-only receipts (subtotal + tax, marked, else empty), dates that start mid-word (dropped after `{ } ] !`, marked after `[ |`), vendor scored by median word confidence, and a guarded "$ read as 5" fix.
- **Hosted:** the #10 migration is applied to `crinkl-pilot` (2026-11-29), the dashboard checklist is done (2026-11-29 and 2026-12-01), and the app is on Cloudflare Pages at `crinkl.pages.dev` ([manual-config.md](manual-config.md)). The owner's real-iPhone test passed on 2026-12-01 (OCR misread one date). The payment-fields migration (#16) was applied by hand on 2026-12-01.
- **CI:** #15 and #16 were merged with admin bypass on 2026-12-01 while their `web` jobs sat about 24 minutes in the Playwright browser install, which later finished; e2e then passed in CI ([journal](journal/2026-12-01.md)). The CI reliability PR ([spec](tasks/2026-12-01-ci-reliability-docs.md)) runs the `web` job in Playwright's pinned image with a 20-minute timeout.
- **Current goal:** a managed-services **pilot** for the firm by Tue 2026-12-01, decided 2026-11-29 ([journal](journal/2026-11-29.md)). The stack is [ADR 0015](decisions/0015-pilot-stack.md) (#8). The data and RLS contract is [docs/tasks/2026-11-29-pilot-contracts.md](tasks/2026-11-29-pilot-contracts.md) (#9).

## Merged PRs

| PR | What |
|---|---|
| crinkl #1 | Phase 0.2 tooling: uv, ruff, mypy, pytest, pre-commit, CI, PR template |
| crinkl #2 | Data-file block for statements, exports, spreadsheets, archives; AGPL license field |
| crinkl #3 | ADR 0014: v0.1 is card and cash; PDF statements first; bulk photo upload |
| crinkl #4 | Demo slice roadmap (superseded by #6 the same day) |
| crinkl #5 | Phase 0.3 PR A: lanes, lane guard hook, lane launcher |
| crinkl #6 | First release (early access) roadmap |
| crinkl #7 | Phase 0.3 PR B: CODEOWNERS, lane-scope CI job |
| crinkl #8 | Pilot owner docs: ADR 0015, documentation rules, web and api lanes |
| crinkl #9 | Pilot scaffold: web app, Supabase config, pilot contract (owner-only), lane files, web CI job |
| crinkl #10 | Pilot database: tables, RLS, grants, receipts bucket, audit trigger, pgTAP tests |
| crinkl #11 | Pilot web app: sign-in with TOTP, first login, clients, capture, OCR prefill, review, archive |
| crinkl #12 | Safari photo fix: strip encoder metadata, iOS-safe decode of large photos, HEIC; Playwright in Chromium and WebKit in CI |
| crinkl #14 | Owner docs: contract amendments for #10 and payment fields, hosted setup, follow-ups |
| crinkl #16 | Payment fields (api): migration, checks, backfill, index, grants, pgTAP tests |
| crinkl #15 | Payment fields (web): review screen, OCR prefill, archive filters |
| agent-setup #1 | Commit and PR attribution off; incremental reviewers |

## Next steps, in order

1. ✅ **Verified before choosing the stack:** Vercel Hobby is non-commercial only, so the host is the Cloudflare Pages free plan (commercial use allowed). The Supabase free plan has TOTP MFA and private storage; projects pause after 1 week inactive (ADR 0015).
2. ✅ **Owner:** Supabase project `crinkl-pilot` and Cloudflare Pages project `crinkl` created ([manual-config.md](manual-config.md)). Agents never get the Supabase service-role key or the database password.
3. ✅ **Owner docs PR** (#8): ADR 0015, notes on ADRs 0001, 0005 and 0007, the Pilot section in the roadmap and brief, the web and api lanes active in `lanes.toml`, JavaScript dependency files owner-only, the documentation rules in CLAUDE.md, the stale docs fixed.
   - ✅ **Owner:** web dependency list approved; added by the owner in #9.
4. ✅ **Contracts PR** (#9): tables, storage layout, RLS, grants, required tests, staff onboarding, who builds what. ✅ The hosted dashboard checklist.
5. ✅ **Lanes in parallel**, via `tools/lane-session.sh`:
   - **api** (#10): migrations, RLS policies, isolation tests. Every table has RLS plus a test.
   - **web** (#11): the mobile-first UI (Vite + React + TypeScript, ADR 0015).
6. ✅ **Finish the pilot:** browser OCR prefill plus manual entry (#11), deploy, a no-walkthrough usability test, one security review. Inviting the firm is now step 10.
7. ✅ **Real-iPhone check after #12** (2026-12-01): Safari upload, OCR, confirm and lock work. OCR misread the date, fixed by hand (follow-up below).
8. ✅ **Owner docs catch-up** ([spec](tasks/2026-12-01-payment-fields-docs.md)): the contract records #10's four departures and the payment fields; manual-config records the hosted migration, the dashboard checklist and Cloudflare Pages; the lanes' work is in the 2026-11-29 journal.
9. ✅ **Payment fields** ([contract](tasks/2026-11-29-pilot-contracts.md#payment-fields)), via `tools/lane-session.sh`:
   - **api** first: the migration (columns, checks, backfill of confirmed rows to `unknown`, index, grants) and pgTAP tests. The owner applies it to `crinkl-pilot` after merge.
   - **web** in parallel, once the api lane has started, against the contract's hand-written types: review-screen fields, OCR prefill of method, brand and last 4, archive filters.
   - ✅ #16 and #15 merged; the migration applied to `crinkl-pilot` on 2026-12-01.
   - **Next, web lane:** the two prefill rules added to the contract on 2026-12-01 (last 4 right after a brand name; `AMEX` or `AMERICAN EXPRESS` → `credit_card` unless `DEBIT`), with synthetic unit tests.
10. **Onboard the firm** with witnessed TOTP enrollment (staff onboarding in the [pilot contract](tasks/2026-11-29-pilot-contracts.md)).

## Pilot scope

- **In:** sign in with MFA → pick a client → photograph a receipt on a phone → OCR prefill plus manual entry → find it in a searchable, organized archive.
- **Out (after the pilot):** matching, the eval harness, the audit pack, quotas.

## Deferred and follow-ups

- **Phase 0.3 remainder:** PR C (Crinkl security reviewer), the red-team run, PR D, PR E (ADR 0013 records the residual risks listed in the Phase 0.3 spec).
- **Lane-scope:**
  - Attribute bot commits by who pushed them, or by signed commits. The committer field is free text.
  - Flag a "Status: approved" line added by a bot.
- **ADR 0012:** widen it from LLMs to all outside data processors (the brief already states the rule).
- **Upload:** EXIF/GPS stripping is decided for the pilot (ADR 0015). ADR 0007's "original never touched" and ADR 0005 are revisited before the MVP.
- **ADR 0010:** its lane table still says api is `api/` from Phase 5, web from Phase 6, and `lanes.yaml`. Add a note pointing to `lanes.toml` and ADR 0015.
- **Phase 0.2 gaps:** the dependency-review CI job is not set up. Dependabot version updates are set up (2026-12-01).
- **Dependabot:** revisit the open Dependabot alerts after 2026-12-13. After the CI PR merges, check the Dependabot tab for config errors, and that security updates still open for the Playwright packages (version updates for them are ignored and bumped by hand with the CI image digest).
- **CI image:** Dependabot doesn't update `container.image` in `.github/workflows/ci.yml`. Bump the Playwright image tag and digest by hand whenever `@playwright/test` changes, and at least each quarter.
- **OCR prefill hardening (web lane, propose to the owner):** prefer a masked last 4 over a brand-adjacent one, and reject a brand-adjacent match when OCR wraps a card number onto the next line (for example `DISCOVER 6011` with the rest of the number on the next line). Add synthetic tests.
- **OCR findings to recheck on real iPhone photos** (2026-12-01, with the earlier engine): a logo read as junk letters beat the store name for vendor, and the masked `****…1234` run read as junk, so last 4 was never prefilled. Busy backgrounds are handled by auto-crop (#23).
- **PP-OCR follow-ups** ([ADR 0016](decisions/0016-browser-ocr-paddleocr.md), [spec](tasks/2026-12-02-web-paddle-ocr.md)): time and memory per receipt on a real iPhone; cache headers for `/assets/*` (the hashed ONNX Runtime wasm, 14.8 MB); per-character confidence instead of per-box; benchmark detection sizes rounded to 32 against the official 128.
- **Pilot firm notes** (2026-12-01): staff use iPhones; receipts are a mix of cash and card; expect hundreds of receipts. They upload from Chrome and Edge on computers.
- **From #16 (security reviewer, low):** check that `log_parameter_max_length_on_error` is 0 on the hosted project, so a rejected write in the SQL Editor doesn't log row values.
- **From #15, owner decisions still open:** card last 4 in the archive URL (`?last4=`, like `?vendor=`), and clearing in-memory card hints on sign-out.
- **Stale text outside the docs PR:** `README.md` still calls `api/` the FastAPI backend; `src/crinkl/CLAUDE.md` and `evals/CLAUDE.md` don't list `supabase/` among denied paths.
- **Task specs:** every lane can edit `docs/tasks/**`, including other lanes' specs and their status lines.
- **CLAUDE.md Conventions** says to run `pre-commit install` once per worktree; manual-config says never to run it inside a worktree. Reconcile.
- **Now, since the api and web lanes are active (was "before Phase 5"):** isolate lane sessions from the owner's credentials (a separate macOS user or sandbox), including any Supabase login on the owner's Mac.
- **gitleaks:** a CI canary self-test at the next gitleaks upgrade.
- **Before Phase 1.1:** a content-based data-file check (magic numbers).
- **Before Phase 2.1:** decide the synthetic test-fixtures path (PDF fixtures).
- **Eval data:** check the CORD and SROIE licenses before use.
- **Bot token:** renew crinkl-bot's token by 2026-12-27.
- **typescript-eslint:** bump `web/` from 8.72.2 to 8.74.0 or later once 8.74.0 is 14 days old. It fixes a moderate `minimatch` advisory in this dev-only lint tool (accepted for now; it reads only our own config).
- **MVP backlog from the pilot** (details in the [roadmap](roadmap.md)):
  - ~~HEIC in Chromium desktop browsers~~: done in #33 ([ADR 0017](decisions/0017-browser-heic-decoder.md)), pending merge.
  - OCR date misreads: collect synthetic examples for the eval harness.
  - A per-client card list for matching (MVP).
  - Per-person staff accounts through plus-addressing on the firm's one work email, never a shared account; up to 5 staff at once.
  - Edit-conflict protection when two staff edit the same receipt (an optimistic check on `updated_at`).
- **HEIC follow-ups** (from #33, [ADR 0017](decisions/0017-browser-heic-decoder.md)):
  - **Next, one web PR (owner decision 2026-12-03):** a licenses page that serves the third-party license texts and notices the app ships (libheif-js / libheif / libde265 LGPL-3.0, onnxruntime-web MIT, the PP-OCR models' Apache-2.0, and the rest of the bundle), plus a one-line "Most Compatible" tip back on the help page, for browsers without HEIC support such as Firefox.
  - Measure HEIC decode time and memory on real iPhone photos in Chrome and Edge. The 0.3 s measured in e2e was on a flat synthetic image.
  - HEVC patent exposure is noted in ADR 0017; review it before any commercial deployment.
  - Keep `libheif-js` current with libheif security releases (14-day rule).
- **npm audit (web, dev tooling, before #33):** `cross-spawn` (critical, Windows batch-file injection) and `minimatch` (moderate, see typescript-eslint above). Check whether Dependabot's alert covers `cross-spawn` and bump it.
- **#10 known gaps** (2026-11-29 journal): the confirm/delete race, signed-URL expiry enforced only by the client, no text length limits. The delete-marker test goes in the api lane's payment-fields PR.

## Where things live

| What | Where |
|---|---|
| Product: users, scope, requirements, open questions, risks | [brief.md](brief.md) |
| Plan and phase status | [roadmap.md](roadmap.md) |
| Architecture decisions | [decisions/](decisions/) |
| Task specs and their verification evidence | [tasks/](tasks/) |
| What happened each working day, findings, lessons | [journal/](journal/) |
| Settings that live outside the repo | [manual-config.md](manual-config.md) |
| Agent and repo rules | [../CLAUDE.md](../CLAUDE.md) |
