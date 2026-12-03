# Task: owner docs PR: docs for #17–#33, manual-config, Release 1 and 2, ops runbook

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03)
**Risk:** low. The PR changes docs only, with no code, CI, migrations or settings. One file is owner-only: the pilot contract, which the owner named. The main risk is privacy, since the repo is public, plus runbook steps that are wrong on the hosted project. Those steps are marked "check on first use".

## Goal
- STATUS, the journal, the contract and manual-config match what actually happened in #17–#33, plus the owner's hand-run steps on 2026-12-02.
- The roadmap and STATUS describe Release 1 (the capture product) and Release 2 (statements and matching). STATUS gets a "Release 1 done" checklist.
- A new `docs/runbook.md` lets the owner do routine ops (staff, resets, deletions, migrations, deploy checks) without reconstructing the steps.

## Context
- PR descriptions: `gh pr view <n>` for #17, #18, #21, #22, and #23–#33. #19 and #20 were closed and #30 is an open Dependabot PR: none of them goes in the merged table.
- Merge times (EST): #21 and #23–#29 on 2026-12-02 (19:45–23:06); #31–#33 on 2026-12-03 (00:45–00:53).
- `docs/STATUS.md`: the "Last updated" line; Where things stand (it still says PaddleOCR and the OCR parser fixes are "PR pending", and #33 is "in review"); the merged table, which stops at #16; Next steps; Deferred and follow-ups (the #10 known gaps line, the MVP backlog, HEIC).
- `docs/journal/2026-12-02.md`: doesn't exist yet, so it's a new file. `docs/journal/2026-12-03.md` exists (the #33 entry): **append only**. The rules are in `docs/journal/README.md`.
- `docs/tasks/2026-11-29-pilot-contracts.md` (owner-only, named by the owner): the Status line (line 4), Amendments (lines 9–13), the `receipts` row in Tables (line 24), Upload order, and Who builds what.
- `docs/manual-config.md`: Supabase (the Project line and the Migrations line), Cloudflare Pages, and Ruleset `main` (the required checks).
- `docs/roadmap.md`: the Pilot section (lines 28–46) and the MVP backlog (lines 48–54). Phases 1–8 stay as they are.
- `docs/brief.md`: lines 59 and 202 ("No backups"). The owner approved this file on 2026-12-03.
- Runbook sources: the contract's Staff accounts section, `web/public/_headers`, `supabase/migrations/`, the "For the owner before the hosted apply" sections in #25 and #28, and #29's owner checks.
- Specs to link to: `docs/tasks/2026-12-02-*.md` and `docs/tasks/2026-12-03-*.md`, plus ADRs 0016 and 0017.
- Privacy: the repo is public. Never write the firm's name, its email or its domain. Plus-address examples use `office+name@example.com`. No keys, no passwords, no user UUIDs. The runbook's SQL uses placeholders such as `<firm-id>` and `<staff-email>`.

## Design

### 1. STATUS (`docs/STATUS.md`)
- **Last updated:** 2026-12-03: owner docs batch for #17–#33, Release 1 and 2, runbook.
- **Where things stand, Product code:** one bullet per merged PR, each with its spec link: OCR quality (#18), parser fixes (#22), auto-crop (#23), Help (#24), text limits (#25), form limits (#26), edit conflict (#27), blank vendor (#28), PaddleOCR (#29), CSV export (#31), vendor pick (#32), HEIC (#33). Change "PR pending" and "in review" to "merged".
- **Hosted:** both migrations were applied by hand on 2026-12-02; the region is us-east-2. Link to manual-config.
- **CI:** `web` is now a required check. Cloudflare preview builds are off.
- **Merged PRs:** add rows for #17, #18, #21, #22, and #23–#33, in number order.
- **Release 1 done** (new section, after Where things stand). Built so far, ticked with their PRs: sign-in with TOTP, clients, capture, review and archive (#11); Safari and HEIC (#12, #33); payment fields (#15, #16); OCR (#18, #22, #29, #32) with auto-crop (#23); text limits and blank vendor (#25, #26, #28); edit conflict (#27); Help (#24); CSV export (#31); the deploy. Not ticked yet: backups (the mechanism needs an ADR), keep-alive (the project pauses after 1 week inactive), the ops runbook (this PR; tick after merge), a storage watch (free-plan limits), the licenses page with the "Most Compatible" tip, the no-walkthrough usability test, and onboarding the firm.
- **Next steps:** step 10 points to the Release 1 checklist. Add the licenses-page web PR as the next lane task.
- **Follow-ups, add:**
  - #24: `Verify`, `Waiting` and `ReceiptPage` still say "the owner", and `/verify` has no Help link.
  - #25 and #28: a name or vendor made only of zero-width spaces is accepted. A rejected statement's literal values and DETAIL row may reach the hosted Postgres logs (`log_min_error_statement`); this joins the existing #16 log item.
  - #27: no version check on `deleteDraft` or on the OCR prefill update; client rename is a backlog note.
  - #31: record the hosted API max-rows setting in manual-config. The CSV export's known limits.
  - #32: the `Store #1234` label case. Add the two failing receipts to the private `truth.json`.
  - #23: auto-crop's known limits, and timing on a real iPhone.
  - #29: the owner checks after merge (the `/models` Cache-Control header, an iPhone timing).
  - Update ADR 0015 for backups once the mechanism is chosen.
- **Follow-ups, change:** remove "no text length limits" from the #10 known gaps line (#25). Mark edit conflict done for receipts in the MVP backlog (#27). Change "HEIC in Chromium" from pending merge to merged.

### 2. Journal
- **New `docs/journal/2026-12-02.md`.**
  - Done: #23–#29, one line each, with spec links.
  - Decisions: auto-crop applies only to the area OCR reads; `/help` is public; the region is us-east-2; names use option (a) and the blank vendor was first kept, then rejected; edit conflict covers receipts only; PaddleOCR with D1–D5 accepted; vendor pick (conflict → topmost, marked).
  - Findings: `[[:space:]]` depends on the locale (the hosted locale is ICU `en_US.UTF-8`); `LOCK` was dropped from #28 (one implicit transaction per migration); the form-side limits already existed but had no tests; JS `trim()` and Postgres `[[:space:]]` don't agree.
  - Owner ops: both migrations applied in the SQL Editor; the locale checked; Cloudflare previews turned off; `web` made a required check.
  - Next.
- **Append to `docs/journal/2026-12-03.md`.** Add a dated sub-block (for example "Later, owner docs batch") or add lines under the existing headings. Nothing existing is edited or removed.
  - Done: #31, #32, and #33 merged; this docs PR.
  - Decisions: the Release 1 and 2 split, and backups added to Release 1. Mark them as superseding the "No backups" line in the brief.
  - Findings: e2e failed when two checkouts both used port 4173 (#31).
  - Next: a fresh Next section for the remaining Release 1 items. It sits under the append header, so the old Next section isn't rewritten.

### 3. Pilot contract (owner-only, named by the owner)
- **Status line:** add "amended 2026-12-02 and 2026-12-03".
- **Amendments:** one dated entry for each, with the PR and a section link:
  - #25 text limits;
  - #28 blank vendor;
  - #27 edit conflict;
  - #23 auto-crop as an OCR-only reading area;
  - #24 the public Help page.
  - Mark the 2026-12-01 OCR prefill rules entry as built, if #18 or #22 built them. Check the specs first, and change it only if they confirm.
- **Tables, `firms` and `clients`:** `name` must contain a non-whitespace character and be at most 200 characters, counted on the raw value (`firms_name_length_check`, `clients_name_length_check`).
- **Tables, `receipts`:** `vendor` is null or contains a non-whitespace character, and is at most 200 characters (`receipts_vendor_not_blank_check`, `receipts_vendor_length_check`). Whitespace follows the database locale.
- **Who builds what, web:**
  - Edit conflict: `saveDraft` filters on the loaded `updated_at`; no updated row means "changed somewhere else"; checked in the client only.
  - Auto-crop: the detected box limits the area OCR reads only; the uploaded photo stays whole unless staff crop by hand.
  - `/help`: open without signing in, with no table queries and no contact details.
  - Forms: names and vendor trimmed with `maxLength` 200, a blank vendor sent as null, and a plain message for `23514`.
- **Required tests:** one line pointing to `08_text_limits` and `09_vendor_not_blank`.

### 4. manual-config
- **Supabase project:** region us-east-2 (East US, Ohio). Database locale: ICU `en_US.UTF-8`. If the owner doesn't give a check date, write "checked by the owner on 2026-12-02".
- **Migrations:** `20261202120000_text_limits.sql` and `20261202130000_vendor_not_blank.sql` were applied by hand in the SQL Editor on 2026-12-02. #28 went after #26's web build was deployed.
- **Cloudflare Pages:** preview builds disabled.
- **Ruleset `main`:** add `web` to the required status checks.

### 5. Roadmap and brief
- **Roadmap:** a new "Releases" section near the top.
  - Release 1, the capture product: the Pilot section's scope plus everything built so far, then backups, keep-alive, the ops runbook, a storage watch, the licenses page, the usability test, and onboarding.
  - Release 2, statements and matching: v0.1 (Phases 1–8), then v0.2.
  - The Pilot section's "No backups" line becomes "backups are a Release 1 item; the mechanism needs an ADR". Mark the MVP backlog's edit-conflict item ✅ (#27, receipts).
- **Brief, lines 59 and 202:** "Backups planned for Release 1; mechanism to be decided (ADR). Until then the firm keeps the paper receipts." ADR 0015 is left unchanged, with a follow-up in STATUS.

### 6. New `docs/runbook.md`
Each section has numbered steps, so the owner can follow it without other docs. The rule: the dashboard first, wherever it can do the step. Any SQL fallback is labelled **(check on first use)**, and no step ever puts a password in SQL.
- **Adding staff.** Plus-address on the firm's one work email (`office+name@example.com`), with up to 5 staff at once. Create the user in the dashboard (Authentication → Users → Add user) with a temporary password, auto-confirmed, and hand it over out of band. Witness the TOTP enrollment, in person or on a call. Check exactly one verified factor, created just now: in the dashboard, or with a read-only `select factor_type, status, created_at from auth.mfa_factors where user_id = (select id from auth.users where email = '<staff-email>')`. Sign out their other sessions. Then add the membership:
  ```sql
  insert into public.firm_members (firm_id, user_id)
  select '<firm-id>'::uuid, id from auth.users where email = '<staff-email>';
  ```
  Read the row back. Never add the membership before the factor check.
- **Password reset** (no email flows exist). Remove the membership first. Set a new temporary password through the dashboard, if it offers that; otherwise follow the lost-phone path. Clear `password_changed_at` (dashboard user metadata, or `update auth.users set raw_user_meta_data = raw_user_meta_data - 'password_changed_at' where email = '<staff-email>'`, check on first use). Sign out all sessions, then repeat onboarding from the witnessed sign-in.
- **Lost phone.** Remove the membership (`delete from public.firm_members where user_id = …`), delete **all** factors, sign out all sessions, set a temporary password, clear `password_changed_at`, re-enroll while witnessed, check exactly one factor, and add the membership back.
- **Deletion requests.**
  - Drafts: staff delete them in the app (photo first, then row).
  - Confirmed receipts are locked for staff. The owner deletes the photo in Dashboard → Storage → `receipts`, then the row in the SQL Editor (`delete from public.receipts where id = '<receipt-id>'`). Check the photo is gone first, since a row without a photo breaks the contract's rule.
  - The audit trigger writes a `delete` row with a null actor; that's expected.
  - Never write the request's details (names, amounts) in the repo or the journal.
  - Offboarding a whole client is out of scope (no client delete in the pilot); escalate to an ADR if one is asked for.
- **Applying migrations.**
  1. `git fetch origin`, then copy the file from `origin/main` (`git show origin/main:supabase/migrations/<file> | pbcopy`), never from a working tree or a branch.
  2. Locale check: `select datlocprovider, datcollate, datlocale from pg_database where datname = current_database();` should give `i` and `en_US.UTF-8` (Postgres 17, `supabase/config.toml`). Stop if it changed.
  3. Read the PR's "For the owner before the hosted apply" section.
  4. Order relative to web deploys. Cloudflare deploys `main` on merge. A migration that **adds** something the web needs (columns, grants) is applied before the web PR merges. A migration that **tightens** what the database accepts (for example #28) is applied only after the web build that stops sending the old values is live.
  5. Paste and run it in the SQL Editor. The CLI isn't used against the hosted project, so `supabase_migrations` isn't filled.
  6. Record the file and date in manual-config.
- **Post-deploy header checks.** Run `curl -sI https://crinkl.pages.dev/` and `curl -sI https://crinkl.pages.dev/help`. Each must show every header in `web/public/_headers`: CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, COOP, `Permissions-Policy`, HSTS. `curl -sI` on a `/models/*.onnx` file shows `Cache-Control: public, max-age=31536000, immutable`. In a browser, open the app with no CSP violations in the console. The header values come from `_headers`; the runbook points there instead of copying the CSP, so they can't drift.
- Link the runbook from STATUS's "Where things live" table and from the contract's owner bullet.

Branch `owner/docs-batch` from `main`. One PR, with no attribution trailers. Never push to main, and never merge.

## Out of scope
- Any code, migration, CI, `_headers`, `lanes.toml`, ADR, or `CLAUDE.md` file. ADR 0015 isn't edited.
- Rewriting existing journal lines, or any day before 2026-12-02.
- Deciding the backup mechanism, the keep-alive or the storage watch (they're only listed).
- Testing the runbook's auth steps on the hosted project.

## Verification
- [x] `git diff --name-only main` lists exactly: `docs/STATUS.md`, `docs/journal/2026-12-02.md`, `docs/journal/2026-12-03.md`, `docs/tasks/2026-11-29-pilot-contracts.md`, `docs/manual-config.md`, `docs/roadmap.md`, `docs/brief.md`, `docs/runbook.md`, and this spec (9 files). Result: the 9 files listed, nothing else.
- [x] Owner-only scope: of the changed files, only the pilot contract appears in `lanes.toml`'s owner-only list (check with `grep -n` against `lanes.toml`). Result: only `lanes.toml:22` (the pilot contract) matched.
- [x] Must not change: `git diff main -- docs/journal/2026-12-03.md | grep '^-[^-]'` prints nothing (append only). No earlier journal file changed. Result: no output (exit 1).
- [x] Merged table: for every number from 17 to 33 except 19, 20 and 30, `grep -c '^| crinkl #N |' docs/STATUS.md` is 1. #19, #20 and #30 are each 0. Result: 17–33 each 1, except 19, 20 and 30, which are 0.
- [x] `gh pr list --state merged --search 'merged:2026-12-01..2026-12-04' --json number` lists only numbers that are in the table. Result: 12 14 15 16 17 18 21 22 23 24 25 26 27 28 29 31 32 33, all in the table.
- [x] STATUS has a "Release 1 done" heading with these unticked items: backups, keep-alive, ops runbook, storage watch, licenses page, usability test, onboarding. Every ticked item names a PR. Result: 7 unticked items as listed; the deploy line names #9, #10, #11, #16, #25 and #28.
- [x] STATUS no longer says "PR pending" or "in review" for #22, #29 or #33: `grep -n 'PR pending\|in review' docs/STATUS.md` shows none of them. Result: no matches (exit 1).
- [x] Contract: the Amendments list has entries naming #23, #24, #25, #27 and #28. `grep -n 'receipts_vendor_not_blank_check\|clients_name_length_check\|firms_name_length_check\|receipts_vendor_length_check'` finds each one. The diff touches only the Status line, Amendments, the Tables rows, Upload order (steps 1 and 5, for auto-crop), Who builds what (including the Amex rule as built in #18), Required tests and the owner bullet. Result: one Amendments entry each for #23, #24, #25, #27 and #28; each constraint name found once.
- [x] manual-config contains `us-east-2`, `en_US.UTF-8`, `20261202120000_text_limits`, `20261202130000_vendor_not_blank`, "preview", and `web` in the required-checks list. Result: each term found; the required checks list all five, matching `gh api` on ruleset 28280822 (2026-12-03).
- [x] Roadmap has "Release 1" and "Release 2". Phases 1–8 headings are unchanged: `git diff main -- docs/roadmap.md | grep '^-### '` prints nothing. Result: both present; the `^-### ` grep prints nothing.
- [x] Brief: lines 59 and 202 now say backups are planned for Release 1. No other brief line changed (check with `git diff --stat`). Result: `git diff --numstat` gives 2 added and 2 removed lines.
- [x] Runbook has five sections: adding staff, password reset and lost phone (one path, as the contract treats them alike), deletion requests, applying migrations, post-deploy header checks. Every SQL block uses placeholders: `grep -nE '[0-9a-f]{8}-[0-9a-f]{4}-' docs/runbook.md` prints nothing. No password literal appears in SQL: `grep -n "crypt(\|encrypted_password" docs/runbook.md` prints nothing. Result: 5 `##` sections; the UUID and password greps print nothing.
- [x] Edge case: the runbook's membership insert runs only after the factor-check step (in step order). The lost-phone path removes the membership before deleting factors. Result: Adding staff step 6 comes after step 4. Password reset and lost phone removes the membership (step 1) before deleting factors (step 3).
- [x] Edge case: the runbook's header list matches `web/public/_headers`. Each header name in `_headers` appears in the runbook, which also points to the file. Result: all 8 header names from `_headers` appear in the runbook.
- [ ] Privacy: the owner greps the staged diff for the firm's name, email and domain in the terminal only. No matches, and the terms never go into a file. `grep -n '@' docs/runbook.md` shows only `example.com`. `uv run pre-commit run --all-files` passes (gitleaks included).
- [x] Links: every relative link in the changed files resolves. A one-off script checks that each `](path)` target exists, and prints nothing missing. Result: the script prints no missing files or anchors.
- [x] The reviewer subagent runs once, after all edits. Each finding is fixed or reported in the PR. Result: changes needed, with 1 must-fix: password reset kept the old factor, so it now follows the contract's lost-device path. 5 should-fix items and 5 nits, all fixed: the contract bullet nesting, the SQL Editor transaction marked check on first use, PRs on the deploy line, #21 in the 2026-12-02 journal, the `datlocale` expectation, and wording.
- [ ] PR opened from `owner/docs-batch`; nothing pushed to main; no attribution trailers. CI checks pass (evidence: the run URL, ticked only after the run passes).

## Open questions
None. Owner answers (2026-12-03):
- Runbook auth steps: the dashboard first. SQL fallbacks are marked "check on first use", and no password ever goes in SQL.
- Backups: change the brief's two lines too. ADR 0015 stays unchanged, with a follow-up.
- The merged table fills every gap from #17 to #33.
