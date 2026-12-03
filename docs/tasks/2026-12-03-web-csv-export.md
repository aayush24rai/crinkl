# Task: "Download CSV" of confirmed receipts on the archive (web lane)

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03, in the web lane session, with the recommended choices below)
**Lane:** web (`web/src/archive/`, `web/src/help/`, `web/e2e/`)
**Risk:** medium. No change to RLS, storage, upload, OCR or the database, but it is a new way for client data to leave the app (as a file on the user's computer), and it handles user-typed text that spreadsheet apps can run as formulas.

## Goal
Staff can download the confirmed receipts that match the archive's current filters as a CSV for Excel or QuickBooks.
- A "Download CSV" button on the archive exports every **confirmed** receipt matching the current filters: client, date range, vendor, payment method, card brand, card last 4.
- Columns, in order: client, date, vendor, total, payment method, card brand, card last 4.
- The file is generated in the browser. Nothing new is uploaded or sent anywhere; the only requests are the same Supabase reads the archive already makes.
- Cells that start with `=`, `+`, `-`, `@`, tab or carriage return are escaped so spreadsheet apps treat them as text (CSV formula injection).
- Totals are plain numbers with two decimals (`12.50`); dates are `YYYY-MM-DD`.

## Decisions (owner, 2026-12-03)
- **Confirmed only.** The export ignores the status filter and always adds `status = confirmed`. When the status filter is "To check", the button is disabled with a hint, rather than giving an empty file.
- **Escape:** a cell starting with one of the six characters gets a leading `'` (the OWASP fix). Every cell is escaped this way, and every cell is wrapped in double quotes with inner `"` doubled (RFC 4180). Totals are never negative (`total_cents >= 0`) and dates never start with these characters, so only text cells change in practice.
- **Labels, not codes:** "Credit card", "American Express", not `credit_card`, `amex`.
- **File:** UTF-8 with a BOM (so Excel shows accented vendor names), CRLF line ends, header row, named `receipts-<today YYYY-MM-DD>.csv`. No client name in the file name.
- **Order:** date oldest first, receipts with no date last, then `created_at`, then `id`.
- **Help page:** one line about the export and the leading apostrophe.

## Context
- `web/src/archive/ArchivePage.tsx`: filters live in the URL (`readFilters`); the list query applies them. The filter-to-query code moves into one function used by both the list and the export, so they can't drift apart.
- `web/src/archive/csv.ts` (new): pure functions, `csvCell` and `receiptsCsv`.
- `supabase/config.toml`: `max_rows = 1000`. PostgREST silently caps a response at that many rows, so the export fetches with `range` in pages of 1000. It stops only at an **empty** page: the hosted project's cap is a dashboard setting that the repo doesn't record, and a lower cap would make a short page that isn't the end (review finding).
- An export in progress is dropped if the button unmounts (new filters, or leaving the archive), so a stale file is never saved. The object URL is revoked after 30 s, because some browsers cancel a download whose URL is revoked at once.
- `web/public/_headers`: the CSP blocks `data:` URLs. The file is a `Blob` downloaded through `URL.createObjectURL` and `<a download>`, and the URL is revoked afterwards.
- `web/src/receipts/payment.ts`: `methodLabel`, `brandLabel`.
- `web/src/test/fakeSupabase.ts`, `web/e2e/support.ts`: test doubles. Synthetic data only.
- `web/CLAUDE.md`: no receipt data in `console.*` or error text; no outside requests.

## Out of scope
- `web/src/ocr/` and `web/src/photo/` (other sessions are changing them).
- Drafts in the export, other columns, other formats (XLSX, QBO/IIF).
- Any database, RLS or api change.
- `docs/STATUS.md` and the journal (proposed in the PR).

## Verification
Evidence is from local runs on 2026-12-03 in the lane worktree, after the review fixes.

- [x] `csvCell`: each of `=`, `+`, `-`, `@`, tab and CR at the start gets a leading `'`; the same characters later in a cell don't; `"`, `,` and newlines inside a cell are quoted correctly. Evidence: the `csvCell` cases in `web/src/archive/csv.test.ts` pass.
- [x] `receiptsCsv`: BOM, header in the stated order, CRLF; totals `0.00`, `0.05`, `19.99`, `1234567.89`; dates unchanged `YYYY-MM-DD`; labels for every method and brand; null vendor, date, total, brand and last 4 give empty cells; an unknown client id gives an empty client cell. Evidence: the `receiptsCsv` cases in `csv.test.ts` pass.
- [x] Parsing the output back with a small RFC 4180 reader in the test gives the original values (with the `'` on escaped ones), for vendor and client name. Evidence: "injection in the vendor and client name is escaped and round-trips" passes.
- [x] The export query has exactly one status filter, `eq('status', 'confirmed')`, every active filter (client, vendor `ilike`, from, to, method, brand, last 4), and the order date ascending with no date last, then `created_at`, then `id`. Evidence: "exports confirmed receipts matching every applied filter" passes.
- [x] With no status filter the export still asks for confirmed only. Evidence: "with no status filter …" passes.
- [x] Edge case: the export keeps fetching after a full page and after a short page, and stops at an empty one; all rows land in the file. Evidence: "the export keeps fetching until a page is empty, even after a short one" passes (ranges 0–999, 1000–1999, 2000–2999; 1003 rows in the file).
- [x] Edge case: with the status filter "To check" the button is disabled and a hint says only confirmed receipts are downloaded. Evidence: the "To check" test passes.
- [x] Edge case: when client names fail to load, the button stays disabled (no file with empty client cells). Evidence: "the button stays disabled when client names could not load" passes.
- [x] Edge case: a query error shows "Could not download receipts: …", a thrown error shows "Could not download receipts. Try again.", no file is made, and the button works again. Evidence: both error tests pass.
- [x] Edge case: unmounting during an export saves no file and fetches no further page. Evidence: "leaving the page during an export saves no file" passes.
- [x] Mutation check: each of these makes at least one test fail. Before the review fixes (43 tests): no confirmed override (1 failed), never fetching a second page (1 failed), drafts not disabled (1 failed), no tab/CR escape (3 failed), no quote doubling (4 failed). After them (45 tests): no unmount check (1 failed), stop at a short page (2 failed), no-date first (1 failed), no busy reset in `finally` (2 failed). Every file was restored and all 45 archive tests pass.
- [x] Must not change: the existing archive tests (list, filters, paging, bad URL filters, thumbnails, errors) pass unchanged; the list query code was moved into `filteredReceipts` without edits.
- [x] e2e: under the production CSP, clicking "Download CSV" downloads `receipts-<date>.csv` whose content is exactly the header and the synthetic confirmed receipt with an escaped `=HYPERLINK(...)` vendor (the seeded draft left out), nothing is written, and no request went to any origin but the app and Supabase. Evidence: `web/e2e/csv-export.spec.ts` passes in Chromium, WebKit and iPhone.
- [x] No changes under `web/src/ocr/` or `web/src/photo/`. Evidence: `git status --short -- web/src/ocr web/src/photo` is empty.
- [x] No `console.*` in the new code. Evidence: `grep -n "console\." web/src/archive/*.ts* web/e2e/csv-export.spec.ts` finds nothing.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0, 265 tests pass in 9 files, and `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`, 39 passed, 3 skipped, exit 0. Two earlier runs failed at `page.goto` with `ECONNREFUSED` on port 4173 while another checkout's `vite preview` used the same port; the passing run logged this worktree as the port's only owner.
- [x] The reviewer and security-reviewer subagents have checked the diff; every finding is fixed or listed here. Evidence: security reviewer PASS, low findings only. Reviewer: one must-fix (a short page ended the export) and smaller fixes. Fixed: the empty-page stop, the unmount guard, the full sort-order check, the 30 s revoke, `try/finally`, restored `URL` stubs between tests, waiting for the button to enable. Not changed: the e2e mock filters receipts by status and range only, enough for this spec. The wider escape is under Known limits.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- The downloaded CSV is a plain, unencrypted file on whatever computer saved it. It holds only what RLS already shows the user.
- Escaping covers the six leading characters above. A formula after leading spaces, or a full-width `＝`, is not escaped; Excel does not run either as a formula.
- Some importers (QuickBooks, Google Sheets import) may show the leading `'` on escaped cells.
- A very large export is held in memory in the browser; the pilot's volumes are far below where that matters.
- Offset paging can skip or repeat a row if a receipt is confirmed elsewhere during a multi-page export (more than 1000 rows). Confirmed receipts are locked, so only new confirmations can shift pages.
- The hosted project's max rows setting isn't recorded in `docs/manual-config.md` (owner-only). The empty-page stop makes the export correct for any cap.

## Open questions
None.
