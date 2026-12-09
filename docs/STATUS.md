# Status

_Last updated: 2026-12-08, night (#48 and #49 merged: UI PR 1 and its polish with a searchable client switcher; the Pyodide feasibility test passed; pilot firm facts recorded in the brief, with proposals for an "Unreadable, verified by staff" path, an 80-client Clients table and deferring QuickBooks; #46 and #47 recorded). Before that, 2026-12-08, evening (#30, #42, #43 and #44 merged; #43's migration applied to `crinkl-pilot`; UI redesign PR 1 started in the web lane; the Release 2 spike report waits for ADR 0019; a signed-out landing page is planned). Before that, 2026-12-08 (keep-alive Worker deployed; Release 1 backups become a monthly manual export; docs for #35 to #40; #30's licenses regenerated; #41 waits for the 14-day rule). Before that, 2026-12-03 (keep-alive Worker code, #40). Before that, 2026-12-03 (ADR 0018: retention, backups and the yearly archive; #34, #35 and #36 recorded). Before that, 2026-12-03: owner docs batch for #17 to #33, Release 1 and Release 2, ops runbook. Before that, 2026-12-03: HEIC in Chrome and Edge. Before that, 2026-12-01: payment fields merged and applied; CI Playwright container, Dependabot version updates; OCR diagnostic and parser fixes. Update this file at the end of every session and after every merge._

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
  - Better receipt reading (#18, [spec](tasks/2026-12-01-web-ocr-quality.md)): a full-resolution OCR copy in memory, word confidence with "Check this" marks, total and date fixes, and the card rules (last 4 right after a brand; Amex means credit card when no other method word is on the receipt).
  - OCR parser fixes (#22, [spec](tasks/2026-12-01-web-ocr-parser-fixes.md)): a cut-short `AMERICAN EXPRES`, damaged `Total` labels, subtotal-only receipts, dates that start mid-word, vendor by median word confidence, and a guarded "$ read as 5" fix.
  - Auto-crop (#23, [spec](tasks/2026-12-02-web-auto-crop.md)): the app finds the receipt in the photo, and OCR reads only that area. Since #38 the stored photo is cropped to the detected receipt too.
  - Help page (#24, [spec](tasks/2026-12-02-web-help-page.md)): `/help`, open without signing in, linked from the nav and the sign-in screen. No names or contact details.
  - Text limits (#25, [spec](tasks/2026-12-02-api-text-limits.md)) and form limits (#26, [spec](tasks/2026-12-02-web-form-limits.md)): firm and client names need a non-whitespace character and at most 200 characters; vendor at most 200. The forms trim, cap at 200, and show a plain message for a check-constraint error.
  - Edit conflict (#27, [spec](tasks/2026-12-02-web-edit-conflict.md)): a receipt save sends the loaded `updated_at`, so the second of two edits fails with "This was changed somewhere else" instead of overwriting.
  - Blank vendor (#28, [spec](tasks/2026-12-02-api-empty-vendor.md)): an empty or whitespace-only vendor becomes null, and the database now rejects it.
  - PaddleOCR (#29, [spec](tasks/2026-12-02-web-paddle-ocr.md), [ADR 0016](decisions/0016-browser-ocr-paddleocr.md)): receipt OCR on PP-OCRv5 mobile with onnxruntime-web, in a worker, with self-hosted hash-checked models; fields below 60 are left empty and below 95 marked.
  - CSV export (#31, [spec](tasks/2026-12-03-web-csv-export.md)): Download CSV of the confirmed receipts matching the archive filters, with formula-injection guards.
  - Vendor pick (#32, [spec](tasks/2026-12-02-web-vendor-pick.md)): the vendor comes from line size and position; order, ID and address lines are skipped; a store website on the receipt wins.
  - HEIC in Chrome and Edge (#33, [spec](tasks/2026-12-03-web-heic-chromium.md), [ADR 0017](decisions/0017-browser-heic-decoder.md)): a HEIC the browser can't decode is converted by libheif-js 1.23.5 in a same-origin worker, to an in-memory PNG. The upload is still the clean JPEG from `processPhoto`.
  - Legibility (#35, [spec](tasks/2026-12-03-web-legibility.md)): the stored photo is sized for about 8 px per mm on the receipt, and Confirm needs a ticked "The photo shows the whole receipt and every number is readable" check.
  - Licenses page (#36, [spec](tasks/2026-12-03-web-licenses.md)): `/licenses`, open without signing in, lists the third-party components shipped to the browser with their license texts. Help links to it and has the "Most Compatible" tip back.
  - Cropped stored photo (#38, [spec](tasks/2026-12-03-web-crop-stored.md)): when the app finds the receipt and staff haven't cropped by hand, the stored photo is the receipt plus a 4% margin, sized for 8 px/mm on the paper. The whole photo is stored only when nothing is found or staff choose "Use whole photo". The outline before upload shows the kept area.
  - Yearly archive (#39, [spec](tasks/2026-12-03-web-yearly-archive.md)): one ZIP per client per year of confirmed receipts, with `index.csv`, a README (the Rev. Proc. 97-22 §4.01(5) description) and `SHA256SUMS`. Chrome and Edge only.
  - Confirmed time and date range (#43, [spec](tasks/2026-12-08-api-confirmed-at.md)): `receipts.confirmed_at`, set by a trigger when a receipt is confirmed, and readable but never writable by clients. Rows confirmed before the migration were backfilled from the audit log, falling back to `updated_at`, so their values are approximate. `receipt_date`, when set, must be between 2000-01-01 and UTC today + 1, checked by a trigger on insert and on a date change.
  - Keep-alive Worker (#40, [spec](tasks/2026-12-03-keep-alive-worker.md)): `workers/keep-alive/`, an owner-only path, with a `workers` CI job. Deployed by the owner on 2026-12-08 from `5f53eba` ([manual-config](manual-config.md#cloudflare-worker-keep-alive-adr-0018)).
- **Retention and backups decided** ([ADR 0018](decisions/0018-record-retention-backups-archive.md), [spec](tasks/2026-12-03-retention-backups-adr.md)): stay on the free plan; a daily keep-alive and a weekly encrypted backup to R2 as Cloudflare Worker cron jobs; a storage watch at 70% of each free-plan limit; a firm-owned yearly archive per client; stored photos cropped to the detected receipt; the firm writes its retention policy. Built: the yearly archive (#39) and cropped photos (#38). The keep-alive was deployed 2026-12-08 (#40). **Changed 2026-12-08 (owner):** Release 1 backups are a monthly manual export ([runbook](runbook.md#monthly-ops-checklist)). The R2 backup Worker, the storage-watch Worker and the R2 restore drill move to the MVP, before the firm stops keeping paper receipts (R2 needs a card on file).
- **Hosted:** the #10 migration is applied to `crinkl-pilot` (2026-11-29), the dashboard checklist is done (2026-11-29 and 2026-12-01), and the app is on Cloudflare Pages at `crinkl.pages.dev` ([manual-config.md](manual-config.md)). The owner's real-iPhone test passed on 2026-12-01 (OCR misread one date). The payment-fields migration (#16) was applied by hand on 2026-12-01, and the text-limits (#25) and blank-vendor (#28) migrations on 2026-12-02, after #26's web build was live. The confirmed-at migration (#43) was applied on 2026-12-08.
  - Before: 0 receipts with an out-of-range date; 3 confirmed receipts to backfill from the audit log and 0 from `updated_at`.
  - After: `receipts_set_updated_at` is enabled again (`tgenabled = 'O'`), and 0 confirmed receipts lack `confirmed_at`. The project is in us-east-2 (Ohio), with an ICU `en_US.UTF-8` database locale. Routine ops are in the [runbook](runbook.md).
- **CI:** #15 and #16 were merged with admin bypass on 2026-12-01 while their `web` jobs sat about 24 minutes in the Playwright browser install, which later finished; e2e then passed in CI ([journal](journal/2026-12-01.md)). The CI reliability PR ([spec](tasks/2026-12-01-ci-reliability-docs.md)) runs the `web` job in Playwright's pinned image with a 20-minute timeout (#17). Since 2026-12-02, `web` is a required check on `main`, and Cloudflare preview builds are off. `workers` (#40) is a required check too (verified 2026-12-08), and the Pages preview branch setting is None ([manual-config.md](manual-config.md)).
- **Current goal:** a managed-services **pilot** for the firm by Tue 2026-12-01, decided 2026-11-29 ([journal](journal/2026-11-29.md)). The stack is [ADR 0015](decisions/0015-pilot-stack.md) (#8). The data and RLS contract is [docs/tasks/2026-11-29-pilot-contracts.md](tasks/2026-11-29-pilot-contracts.md) (#9).

## Release 1 done

Release 1 is the capture product: everything built for the pilot, plus what the firm needs to rely on it day to day ([roadmap](roadmap.md#releases)). Release 2 is statements and matching. Tick an item only once it is verified.

- [x] Sign-in with TOTP, first login, clients, capture, review and archive (#11)
- [x] Deployed on Cloudflare Pages (#9, #11), migrations applied to `crinkl-pilot` (#10, #16, #25, #28; 2026-11-29 to 2026-12-02)
- [x] Photos from Safari and iPhones (#12), and HEIC in Chrome and Edge (#33)
- [x] Payment fields (#16, #15)
- [x] OCR prefill: better reading (#18), parser fixes (#22), auto-crop (#23), PaddleOCR (#29), vendor pick (#32)
- [x] Text limits and blank vendor (#25, #26, #28)
- [x] Edit conflict on receipts (#27)
- [x] Help page (#24)
- [x] CSV export (#31)
- [x] Ops runbook ([runbook.md](runbook.md); #34, merged 2026-12-03)
- [x] Licenses page, plus the "Most Compatible" tip on the help page (#36, merged 2026-12-03)
- [ ] Monthly manual backup: each client's current-year archive, `SHA256SUMS` verified, stored in owner-controlled encrypted storage ([runbook](runbook.md#monthly-ops-checklist); owner decision 2026-12-08, [ADR 0018](decisions/0018-record-retention-backups-archive.md)). Tick after the first monthly run. The firm keeps the paper receipts until the MVP's R2 backup runs.
- [ ] Restore check: retrieve and decrypt a stored monthly export, then verify its `SHA256SUMS` (the R2 restore drill moves to the MVP)
- [ ] Daily keep-alive as a Cloudflare Worker cron job, so the free-plan project doesn't pause after 7 days of low activity (ADR 0018). Code in #40 (`workers/keep-alive/`, [spec](tasks/2026-12-03-keep-alive-worker.md)), deployed by the owner on 2026-12-08 from `5f53eba` ([runbook](runbook.md#keep-alive-worker)). Tick once the first run is checked in the logs and there's been no pause warning through 2026-12-22.
- [x] Yearly archive per client, built in the browser: photos, `index.csv`, `SHA256SUMS`, `README` (#39, merged 2026-12-03)
- [x] Stored photos cropped to the detected receipt plus a margin, keeping #35's sizing (#38, merged 2026-12-03)
- [ ] The firm's written retention policy: 10 years by default, longer for property records, the business reason, when a client leaves (ADR 0018; the firm writes it)
- [ ] No-walkthrough usability test (synthetic or printed receipts only)
- [ ] Onboard the firm with witnessed TOTP enrollment ([runbook](runbook.md#adding-staff))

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
| crinkl #17 | CI: Playwright container and timeout, Dependabot version updates, docs for #15 and #16 |
| crinkl #18 | Better receipt reading: full-resolution OCR copy, word confidence, total, card and date fixes |
| crinkl #21 | STATUS and journal: OCR diagnostic and parser fixes |
| crinkl #22 | OCR parser fixes: damaged labels, subtotal + tax, $ read as 5, dates, vendor median |
| crinkl #23 | Auto-crop: find the receipt and OCR only that area |
| crinkl #24 | In-app Help page |
| crinkl #25 | Text length limits on firm and client names and receipt vendor (api) |
| crinkl #26 | Web form limits: plain message for check-constraint errors, tests for name and vendor limits |
| crinkl #27 | Edit-conflict check on receipt save and confirm |
| crinkl #28 | Reject empty and whitespace-only receipt vendors (api) |
| crinkl #29 | OCR: switch from Tesseract.js to PaddleOCR (PP-OCRv5 mobile, ADR 0016) |
| crinkl #31 | Download CSV of confirmed archive receipts |
| crinkl #32 | OCR: vendor from line size and position, skip ID and detail lines |
| crinkl #33 | HEIC in Chrome and Edge with libheif-js in a same-origin worker (ADR 0017) |
| crinkl #34 | Owner docs: #17 to #33 batch, Release 1 and 2, ops runbook |
| crinkl #35 | Stored photos sized for legibility, photo check before confirming |
| crinkl #36 | Public Licenses page and the "Most Compatible" tip |
| crinkl #37 | Owner docs: ADR 0018 retention, backups and the yearly archive; `npm run licenses` |
| crinkl #38 | Stored photo cropped to the detected receipt, sized on the paper |
| crinkl #39 | Yearly archive ZIP of a client's confirmed receipts |
| crinkl #40 | Keep-alive Cloudflare Worker (ADR 0018); `workers/**` owner-only |
| crinkl #30 | Dependabot: minor-and-patch group (supabase-js 2.119.1, react-router-dom 7.18.6 and dev tools), with the licenses file regenerated |
| crinkl #42 | Owner docs: #35 to #40, keep-alive deployed, monthly manual backup for Release 1, Rev. Proc. 97-22 §7 from the IRB |
| crinkl #43 | `receipts.confirmed_at` and a `receipt_date` range check (api) |
| crinkl #44 | Owner: UI redesign brief, mockups and the web lane spec for PR 1 (app shell) |
| crinkl #46 | Owner docs: evening of 2026-12-08 |
| crinkl #47 | Lane launcher: commit as crinkl-bot with a worktree-scoped identity |
| crinkl #48 | UI redesign PR 1: app shell with sidebar and bottom tabs, design tokens, self-hosted font, Coming soon pages, English / Español |
| crinkl #49 | Shell polish to match the mockups, and a searchable client switcher |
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
   - ✅ The two prefill rules added to the contract on 2026-12-01 were built in #18 (Amex with `DEBIT` leaves the method null).
10. ✅ **OCR and pilot hardening** (#18 to #33): see Where things stand.
11. ✅ **Licenses page and the "Most Compatible" tip** (#36).
12. **Finish Release 1:** ✅ the yearly archive (#39) and cropped stored photos (#38); the keep-alive deployed 2026-12-08 (#40), watched until 2026-12-22. Next: the first monthly ops checklist ([runbook](runbook.md#monthly-ops-checklist)), then the open items in [Release 1 done](#release-1-done), ending with onboarding the firm ([runbook](runbook.md#adding-staff)). The R2 backup Worker, the storage-watch Worker and the R2 restore drill are MVP work (owner, 2026-12-08).
13. **UI redesign** ([brief and mockups](design/2026-12-08-app-layout/)), in the web lane:
    - ✅ **PR 1** (#48, [spec](tasks/2026-12-08-web-app-shell.md)), merged 2026-12-08: tokens, the self-hosted font (the release 2.7.1 TTF), the app shell, Coming soon pages, and English / Español.
    - ✅ **Shell polish** (#49, [spec](tasks/2026-12-08-web-app-shell-polish.md)), merged 2026-12-08: the shell matches the mockups, and the top-bar client switcher is searchable (filter ignoring case and accents, the 5 most recent clients first, keyboard support).
    - **Then PR 2:** restyle the existing screens and move their strings. Proposed for PR 2 from the [pilot firm facts](brief.md#pilot-firm-facts-owner-2026-12-08) (owner, 2026-12-08; proposals, not decisions):
      - the Clients page scales to 80 clients: a table instead of today's card list, keeping its name search;
      - an "Unreadable, verified by staff" path, which needs a design first (see Deferred).
    - **Next, now that PR 1 has merged:** the signed-out landing page, which is designed, as its own web task.
14. **Release 2 (statements and matching):** the spike report is saved outside the repo. It's added with ADR 0019.
    - **Pyodide feasibility test** (2026-12-08), on running the Python matching code in the browser: passed all 7 gates on desktop Chrome. Download 6.3 MB gzipped, cold start about 0.9 s, a 300 x 300 match in 17 ms at worst, and pdf.js read 300 of 300 statement lines. The results (`RESULTS.md`) and a reviewer follow-up list (`NEXT.md`) are outside the repo, in the owner's scratch folder, and come in with ADR 0019.
    - **Fit with the firm** (proposal, owner 2026-12-08): PDF statement upload plus matching fits how the firm works today. Proposed: defer QuickBooks integration, because the firm's edition is probably QuickBooks Desktop (to confirm), which has no cloud REST API like QuickBooks Online's. At most, a Desktop-importable export later.

## Pilot scope

- **In:** sign in with MFA → pick a client → photograph a receipt on a phone → OCR prefill plus manual entry → find it in a searchable, organized archive.
- **Out (after the pilot):** matching, the eval harness, the audit pack, quotas.

## Deferred and follow-ups

- **Phase 0.3 remainder:** PR C (Crinkl security reviewer), the red-team run, PR D, PR E (ADR 0013 records the residual risks listed in the Phase 0.3 spec).
- **Lane-scope:**
  - Attribute bot commits by who pushed them, or by signed commits. The committer field is free text.
  - **The shared `.git/config` is writable by a lane and never checked** (security reviewer, 2026-12-08, medium, not confirmed by a test). A lane session can run `git config` without `--worktree`, which writes to the shared config. The deny rules don't match that form, and the reuse check reads only `config.worktree`. That config could then run lane-chosen code as the owner: the launcher's `git -C "$main"` calls run without the `core.fsmonitor`/`core.hooksPath` overrides, and a `filter.*.clean` command could run during `g diff`. The owner's own git commands read the same config. Fix direction: check `$common/config` against an allowlist or snapshot on every launch, and run the `$main` calls with the same overrides. Record it in ADR 0013 (Phase 0.3 PR E).
  - **Lane commits carry the owner's git identity: fixed in #47 (merged 2026-12-08).** Before it, lane commits took the owner's global identity (#43 and earlier lane PRs; [2026-12-08 journal](journal/2026-12-08.md)).
    - `tools/lane-session.sh` sets a worktree-scoped `user.name` (crinkl-bot) and `user.email` (the bot's noreply address, built from the token's account id) on every run.
    - It checks the identity git will actually use with `git var`, so an `author.*` or `committer.*` key can't win.
    - It first clears git identity, config and repository variables from the owner's shell.
    - The reuse check's allowed worktree config keys are now `lanes.py config-check` (NUL-separated), with tests. The owner's global git config is unchanged.
    - Tick only after a real launch shows `git var GIT_AUTHOR_IDENT` as crinkl-bot, on a fresh and on a reused worktree.
    - The commit identity is attribution, not a control: a session can still pass `--author`. lane-scope judges the PR author and the pusher, never the commit author.
  - ✅ **crinkl-bot's commit email:** "Keep my email addresses private" is on for crinkl-bot (owner, 2026-12-08), so new commits credited to it use a noreply address. Squash commits already on `main` keep the old address.
  - Flag a "Status: approved" line added by a bot.
- **ADR 0012:** widen it from LLMs to all outside data processors (the brief already states the rule).
- **Upload:** EXIF/GPS stripping is decided for the pilot (ADR 0015). ADR 0007's "original never touched" and ADR 0005 are revisited before the MVP.
- **ADR 0010:** its lane table still says api is `api/` from Phase 5, web from Phase 6, and `lanes.yaml`. Add a note pointing to `lanes.toml` and ADR 0015.
- **Phase 0.2 gaps:** the dependency-review CI job is not set up. Dependabot version updates are set up (2026-12-01).
- **Dependabot:** #41 (cross-spawn 7.0.6 → 7.1.2, a security update) waits until 2026-12-13 for the 14-day rule; 7.1.2 was published 2026-11-29. #30 (the minor-and-patch group) was merged on 2026-12-08, after its licenses file was regenerated. Revisit the open Dependabot alerts after 2026-12-13. After the CI PR merges, check the Dependabot tab for config errors, and that security updates still open for the Playwright packages (version updates for them are ignored and bumped by hand with the CI image digest).
- **CI image:** Dependabot doesn't update `container.image` in `.github/workflows/ci.yml`. Bump the Playwright image tag and digest by hand whenever `@playwright/test` changes, and at least each quarter.
- **OCR prefill hardening (web lane, propose to the owner):** prefer a masked last 4 over a brand-adjacent one, and reject a brand-adjacent match when OCR wraps a card number onto the next line (for example `DISCOVER 6011` with the rest of the number on the next line). Add synthetic tests.
- **OCR findings to recheck on real iPhone photos** (2026-12-01, with the earlier engine): a logo read as junk letters beat the store name for vendor, and the masked `****…1234` run read as junk, so last 4 was never prefilled. Busy backgrounds are handled by auto-crop (#23).
- **PP-OCR follow-ups** ([ADR 0016](decisions/0016-browser-ocr-paddleocr.md), [spec](tasks/2026-12-02-web-paddle-ocr.md)): time and memory per receipt on a real iPhone; cache headers for `/assets/*` (the hashed ONNX Runtime wasm, 14.8 MB); per-character confidence instead of per-box; benchmark detection sizes rounded to 32 against the official 128.
- **Pilot firm notes** (2026-12-01): staff use iPhones; receipts are a mix of cash and card; expect hundreds of receipts. They upload from Chrome and Edge on computers. More facts from 2026-12-08 are in the [brief](brief.md#pilot-firm-facts-owner-2026-12-08).
- **"Unreadable, verified by staff" path** (proposal, owner 2026-12-08; backlog for UI PR 2 or Release 2): some receipts can't be read, and staff work them out from other evidence. Today Confirm needs the "every number is readable" check, which blocks them.
  - **Design needed:** the photo is kept; values come from other evidence; a note is required; a clear flag shows in exports, the yearly archive and matching. The design should also say whether the paper is kept, given Rev. Proc. 97-22 §4.01(3).
  - **Records it touches:** an api-lane column or status, and the pilot contract (owner-only).
  - **Today:** the on-screen hint says to delete an unreadable receipt and take the photo again. Drafts aren't in the CSV export, the yearly archive or the monthly backup, so leaving these receipts as drafts isn't a safe workaround.
- **Open questions for the firm** (2026-12-08): the QuickBooks edition (Desktop or Online); whether old binders should be digitized (affects storage; ADR 0020, a draft in #50); how many staff will use Crinkl.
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
  - ~~HEIC in Chromium desktop browsers~~: done in #33 ([ADR 0017](decisions/0017-browser-heic-decoder.md)).
  - OCR date misreads: collect synthetic examples for the eval harness.
  - A per-client card list for matching (MVP).
  - Per-person staff accounts through plus-addressing on the firm's one work email, never a shared account; up to 5 staff at once.
  - ~~Edit-conflict protection when two staff edit the same receipt~~: done for receipts in #27. Client rename has no `updated_at` and no rename screen; not needed for the pilot.
- **HEIC follow-ups** (from #33, [ADR 0017](decisions/0017-browser-heic-decoder.md)):
  - ✅ Done in #36: a licenses page that serves the third-party license texts and notices the app ships (libheif-js / libheif / libde265 LGPL-3.0, onnxruntime-web MIT, the PP-OCR models' Apache-2.0, and the rest of the bundle), plus a one-line "Most Compatible" tip back on the help page, for browsers without HEIC support such as Firefox.
  - Measure HEIC decode time and memory on real iPhone photos in Chrome and Edge. The 0.3 s measured in e2e was on a flat synthetic image.
  - HEVC patent exposure is noted in ADR 0017; review it before any commercial deployment.
  - Keep `libheif-js` current with libheif security releases (14-day rule).
- **npm audit (web, dev tooling, before #33):** `cross-spawn` (critical, Windows batch-file injection), bumped by Dependabot's #41 once it is 14 days old (2026-12-13); and `minimatch` (moderate, see typescript-eslint above).
- **#10 known gaps** (2026-11-29 journal): the confirm/delete race, and signed-URL expiry enforced only by the client. Text limits are done (#25), and the delete-marker test came with #16.
- **Backups:** the mechanism is decided in [ADR 0018](decisions/0018-record-retention-backups-archive.md) (2026-12-03); ADR 0015 and 0007 carry notes. Follow-ups:
  - **Moved to the MVP** (owner, 2026-12-08): the R2 backup Worker, the storage-watch Worker and the R2 restore drill, before the firm stops keeping paper receipts. Items marked (MVP) below belong to that work.
  - **Monthly exports, open owner questions** (reviewer, 2026-12-08; see the [runbook](runbook.md#monthly-ops-checklist)):
    - **Which years:** exporting only the current year misses prior-year receipts entered in January to April, and anything confirmed after the last run of a year. Export every year that changed since the last run?
    - **Who signs in:** the export needs a firm member's account with MFA (RLS). Does the owner hold a membership in the firm, or does a staff member run it?
    - **How long to keep exports:** keep only the latest, or N months. Deletion requests (runbook) must reach the exports too.
    - **Privacy statement:** it must name the owner-held exports (the pilot's done-when).
  - **Least-privilege backup credentials** (MVP; owner, 2026-12-03): replace the service-role key in the backup Worker with credentials that can read but never change anything: Supabase S3 access keys for the files and a read-only database role for the rows. Supabase documents S3 access keys as full access to all buckets, bypassing RLS, so first check for scoped read-only keys; otherwise use an S3 session token from a dedicated backup user's JWT with read-only storage policies (ADR 0018).
  - **CLAUDE.md rule 8** (MVP): add a line naming the backup Worker's secret as the one stated exception, which is also an exception to ADR 0015's Keys rule (owner-only file).
  - ✅ **Worker code path:** `workers/**`, owner-only in `lanes.toml` and CODEOWNERS (#40).
  - **Keep-alive activity unverified:** anon is denied (`42501`), and it isn't known whether that counts as activity. Deployed 2026-12-08: the first 06:17 UTC run isn't checked yet (check in Observability → Logs for `keep-alive ok: 401 42501`, and that the trace doesn't record the `apikey` value). Until 2026-12-22, check the Supabase request counts and watch for the pause-warning email. If one arrives, the fallback is an api-lane PR with a dedicated keep-alive table and a narrow anon exception (ADR 0018).
  - **Privacy statement** (MVP): name R2 as where encrypted backups live, and say deleted data leaves backups within 6 weeks.
  - **Runbook, Deletion requests** (MVP): once R2 backups run, note that deleted data stays in R2 backups for up to 6 weeks.
- **From #24 (Help):** `Verify`, `Waiting` and `ReceiptPage` still say "the owner", and `/verify` (where a user who lost their phone lands) has no Help link.
- **From #25 and #28 (text checks):**
  - A name or vendor made only of zero-width spaces (U+200B) passes the checks. Only possible inside a firm; possibly reject invisible and format characters.
  - A rejected statement is logged with its literal values (`log_min_error_statement`), and a `23514` error's DETAIL line holds the whole row. Decide with the #16 log item below: lower log verbosity or accept the risk.
- **From #27 (edit conflict):** the check runs only in the client; `deleteDraft` and the OCR prefill update have no version check.
- **From #31 (CSV export):** record the hosted API max-rows setting in manual-config (the export is correct for any cap). Known limits: the file is unencrypted on the user's computer; formulas after leading whitespace or a full-width `＝` aren't escaped; offset paging can skip or repeat a row if a receipt is confirmed during an export of more than 1000 rows.
- **From #32 (vendor pick):** `Store #1234` becomes the candidate `Store` (a short label-word list needs owner approval). Add the two receipts behind failures A and B to the private `truth.json` so `--vendor-reasons` counts them.
- **From #23 (auto-crop):** bright backgrounds, tilted receipts and folds near an end give a box that is too big or cut; the timeout doesn't cancel a stuck decode; the wait per photo on a real iPhone isn't measured.
- **From #35 and #38 (stored photo):** the real-iPhone memory check (a batch of about 10 photos at 48 MP, ideally on an older iPhone) is still open. A bad detection now crops the only stored copy; the safeguards are the kept-area outline and the photo check. Opening Crop and pressing Done without changes makes the kept area a manual crop, which drops density to about 6.3 px/mm on a long receipt. Recording the photo check in the database would be an api-lane and contract change (proposal only).
- **From #39 (yearly archive):** ✅ the `confirmed_at` column and the `receipt_date` range are done in #43.
  - Web lane follow-up: add `confirmed_at` to the archive's `index.csv` and README, keeping `updated_at`. The README says values for receipts confirmed before #43 are approximate.
  - Web lane follow-up: give the date field the same range (2000-01-01 to tomorrow) as `min`/`max`.
  - Known limits: the ZIP is unencrypted on the user's computer; on links slower than about 300 kbit/s a signed URL can expire mid-batch, and the archive then stops; a photo response has no size cap (the bucket allows 2 MB only).
- **From #43 (owner, not done):** amend the pilot contract for `confirmed_at` (no grant beyond select), `receipts_confirmed_at_check`, the two security invoker trigger functions and their triggers, the `receipt_date` range with its UTC bound, and the backfill note. Record the hosted apply in manual-config's Migrations line.
- **From #29 (owner checks after merge):** `curl -sI` on a `/models/*.onnx` file shows the `Cache-Control` header (see the [runbook](runbook.md#post-deploy-header-checks)), and a real-iPhone OCR timing goes in the journal.

## Where things live

| What | Where |
|---|---|
| Product: users, scope, requirements, open questions, risks | [brief.md](brief.md) |
| Plan and phase status | [roadmap.md](roadmap.md) |
| Architecture decisions | [decisions/](decisions/) |
| Task specs and their verification evidence | [tasks/](tasks/) |
| What happened each working day, findings, lessons | [journal/](journal/) |
| Settings that live outside the repo | [manual-config.md](manual-config.md) |
| Owner ops: staff, resets, deletions, migrations, deploy checks | [runbook.md](runbook.md) |
| Agent and repo rules | [../CLAUDE.md](../CLAUDE.md) |
