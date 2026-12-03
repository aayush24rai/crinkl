# Task: "Download yearly archive" of a client's confirmed receipts (web lane)

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03, in the web lane session: plan approved with decisions D1 to D4 below)
**Lane:** web (`web/src/archive/`, `web/src/help/`, `web/e2e/`)
**Risk:** high. No change to RLS, storage policies, upload, OCR or the database, but it is a new way for client data, photos included, to leave the app as a file on the user's computer, and the archive is meant to serve as a legal record.

## Goal
Staff can save one ZIP per client per year holding every confirmed receipt of that client for that year: the stored photos, an index, a description of the system, and checksums.
- On the archive page, a "Yearly archive" form with a client and a year, and a "Download yearly archive" button.
- The ZIP is built in the browser and streamed to disk with the File System Access API (`showSaveFilePicker`, `createWritable`) in Chrome and Edge. Nothing new is uploaded or sent anywhere; the only requests are Supabase reads the app already makes (receipt rows, signed URLs, the photo bytes).
- In browsers without `showSaveFilePicker` (Safari, Firefox, phones) the button is disabled with a plain message saying it needs Chrome or Edge on a computer.
- Every confirmed receipt lands in exactly one yearly archive (D2).

## Decisions (owner, 2026-12-03)
- **D1 Column names are accurate.** There is no `confirmed_at` column and `audit_log` is not readable by app users. The index has an `updated_at` column (the row's `updated_at`), not `confirmed_at`. The README says what it means: the last change to the row; a confirmed receipt is locked, so normally that is when it was confirmed, but two database migrations (payment fields, 2026-12-01; blank vendor, 2026-12-02) changed some confirmed rows and moved their `updated_at`. STATUS gets a follow-up: a real `confirmed_at` column set by a trigger (api lane).
- **D2 Undated receipts are included.** A confirmed receipt with a `receipt_date` belongs to that date's year. One with no `receipt_date` belongs to the year it was uploaded (`created_at`), with an empty date in the index. The README and the screen say so.
  - Agent choice, flagged in the PR: the upload year is the **UTC** year of `created_at`. A fixed time zone is what makes "exactly one archive" hold no matter which computer downloads it. The README says "UTC".
  - Undated photos go in `receipts/undated/` (there is no `YYYY-MM` for them).
- **D3 Stored codes** in `payment_method` and `card_brand` (`credit_card`, `amex`), matching the snake_case headers. The README lists every code and its meaning.
- **D4 File name** suggested in the save dialog: `receipts-<year>-<client-name-slug>.zip`.

## Design
- **Rows.** Two queries, each `status = confirmed` and `client_id = <client>`:
  - dated: `receipt_date` between `<year>-01-01` and `<year>-12-31`;
  - undated: `receipt_date is null`, `created_at >= <year>-01-01T00:00:00Z` and `< <year+1>-01-01T00:00:00Z`.
  Year bounds are written with four-digit years. Each is paged by key: `order(id)`, `gt('id', last)`, pages of 1000, stopping only at an empty page (a lower hosted max-rows cap can't cut it short, and a receipt confirmed mid-download can't make a row skip or repeat). Rows are then sorted: dated by date, `created_at`, `id`; undated after them by `created_at`, `id`.
- **Photos.** One at a time. Signed URLs (`SIGNED_URL_SECONDS`, 300 s) are made in batches of 5 just before use (five 2 MB photos fit in 300 s at about 300 kbit/s; review finding); each photo is fetched with `fetch(url, { credentials: 'omit', cache: 'no-store' })` and its bytes are written exactly as received. Any failed sign or fetch (non-2xx, network) stops the download: the writable is aborted, so no partial file is left, and the message says nothing was saved.
- **ZIP** (`web/src/archive/zip.ts`, our own code, no dependency): store-only (method 0), sizes and CRC-32 in each local header (no data descriptors), general-purpose flag bit 11 (UTF-8 names), one DOS timestamp (the time the archive was made, local time) on every entry, then the central directory and end record. Writes to a sink `{ write(bytes): Promise<void> }`. No ZIP64: it throws a clear error before reaching 65,535 entries or 0xFFFFFFFF bytes (the all-ones values mean "see ZIP64", so the limits are 0xFFFE and 0xFFFFFFFE; review finding), and the download aborts.
- **Contents**, in write order:
  1. `receipts/YYYY-MM/<YYYY-MM-DD>_<vendor-slug>_<total>_<receipt-id>.jpg` for dated receipts; `receipts/undated/no-date_<vendor-slug>_<total>_<receipt-id>.jpg` for undated ones. Vendor slug: NFKD, diacritics dropped, runs of anything but `A-Za-z0-9` become one `-`, trimmed of `-`, at most 40 characters, `no-vendor` when empty or null. Total `12.50`, or `no-total` when null. The full receipt UUID keeps every name unique.
  2. `index.csv`: header `receipt_id,client,date,vendor,total,payment_method,card_brand,card_last4,file_path,sha256,created_at,updated_at`; one row per receipt in write order; every cell through `csvCell` from `csv.ts` (same escaping as the CSV export), UTF-8 BOM, CRLF. Total as `12.50`; date `YYYY-MM-DD` or empty; codes as stored (D3); `sha256` lowercase hex of the photo bytes; `created_at` and `updated_at` exactly as the database returns them.
  3. `README.txt`: what the archive is (client, year, receipt count with how many undated, when and that it was made in the browser); a description of the system and its procedures and of the index, for Rev. Proc. 97-22 §4.01(5)(a) and (b) (the index is the §4.02 kind: a unique id per stored document plus a description record); every `index.csv` column with its meaning (D1, D2, D3); how to verify (`shasum -a 256 -c SHA256SUMS` on macOS, `sha256sum -c SHA256SUMS` on Linux, `Get-FileHash -Algorithm SHA256` in PowerShell). It describes; it does not claim the firm complies with the procedure. CRLF line ends so Notepad shows it well.
  4. `SHA256SUMS`: one `<sha256 hex>  <path>` line (two spaces, LF) for every other file in the ZIP: each photo, `index.csv` and `README.txt`.
- **UI** (`web/src/archive/YearlyArchive.tsx`, mounted on `ArchivePage`): its own client select and year (number, 1 to 9999, default last year; a narrower range would leave some dated receipts in no archive, review finding), independent of the search filters. Shows progress ("Saving 12 of 340…"). The AbortController is made before the save dialog opens, so leaving the page while the dialog is open, or during the download, stops it, aborts the writable and stops further queries and fetches. A cancelled save dialog (`AbortError`) shows nothing. Errors never include vendor, amounts or file contents.
- **Types:** a small `web/src/archive/fileSystemAccess.d.ts` for `showSaveFilePicker` (not in TypeScript's DOM types).
- **Help page:** one line about the yearly archive and that it needs Chrome or Edge on a computer.

## Context
- `web/src/archive/ArchivePage.tsx`: the archive page, filters, the CSV export (`ExportButton`, offset paging, unmount guard).
- `web/src/archive/csv.ts`: `csvCell` (formula-injection escape and quoting), reused for `index.csv`.
- `web/src/receipts/api.ts`: `signedUrls`; `web/src/lib/supabase.ts`: `BUCKET`, `SIGNED_URL_SECONDS`.
- `web/src/lib/types.ts`: `Receipt`.
- `supabase/migrations/20261129120000_pilot_schema.sql`: `receipts` columns, `storage_path` format, `audit_log` not readable by `authenticated`; `20261201120000_payment_fields.sql` and `20261202130000_vendor_not_blank.sql`: the backfills that moved `updated_at` on confirmed rows; payment-method check (a confirmed receipt can have no date).
- `web/public/_headers`: CSP `connect-src` allows the Supabase origin, so `fetch` of signed URLs works; no `data:`.
- `web/src/test/fakeSupabase.ts`, `web/e2e/support.ts`: test doubles (the e2e mock learns the `client_id`, `receipt_date` range and null, `created_at` range and `id > x` filters). Synthetic data only.
- `docs/tasks/2026-12-03-web-csv-export.md`: the CSV export spec this follows.
- `web/src/photo/process.ts`: what the README says about photo processing (read only).
- Rev. Proc. 97-22, §4.01(5) and §4.02 (read 2026-12-03).
- `web/CLAUDE.md`: signed URLs ≤ 300 s, no receipt data in logs, no outside requests.

## Out of scope
- `web/src/ocr/` and `web/src/photo/` (other sessions are changing them).
- Any database, RLS, storage policy or api change (the `confirmed_at` column is a STATUS follow-up).
- A download path for Safari, Firefox or phones; ZIP64; compression; encryption of the ZIP.
- `docs/STATUS.md` and the journal (proposed in the PR).

## Verification
Evidence is from local runs on 2026-12-03 in the lane worktree, after the review fixes.

- [x] CRC-32 matches `node:zlib` `crc32` on empty, short, and 1 MiB random inputs, and the check value `0xCBF43926`. Evidence: "crc32 matches the standard check value and node:zlib" in `web/src/archive/zip.test.ts` passes.
- [x] ZIP structure: the test-only reader (`web/src/test/readZip.ts`) checks the end record, central directory and local headers against each other (signatures, version 2.0, flags `0x0800` only, method 0, sizes, contiguous offsets, names) and every CRC with `node:zlib`; the bytes come out exactly as put in. Evidence: "writes a store-only ZIP that a strict reader accepts, byte for byte", "an empty ZIP is valid" and "entries carry the DOS date and time of the archive" pass. Also, a synthetic archive from `writeYearlyArchive` passes `unzip -t` ("No errors detected"), and `zipinfo -v` shows stored, no extended local header, version 2.0 for all 6 entries.
- [x] Limits: past the entry limit or the byte limit (entry or central directory), the writer throws `ZipLimitError` before writing anything more. Evidence: the three "refuses …" tests in `zip.test.ts` pass (with small injected limits).
- [x] Archive contents: for synthetic rows (dated, undated, null vendor and total, accented, `/` and `=`-starting vendor, `-`-starting client name with a comma and quotes), the ZIP holds exactly the expected paths; `index.csv` has the header, one escaped row per receipt with codes as stored, an empty date for undated rows and the photo's sha256; `README.txt` names the client, year, counts, Rev. Proc. 97-22 section 4.01(5), every index column, and has no `confirmed_at`; `SHA256SUMS` lists every other file once and each hash matches `node:crypto`. Evidence: "writes photos, index, README and checksums that all check out" in `buildArchive.test.ts` passes. Also, `shasum -a 256 -c SHA256SUMS` on the unzipped synthetic archive reports OK for all 5 files.
- [x] Queries: both have exactly one `status = confirmed`, the client, the year bounds (dated `receipt_date` gte/lte; undated `receipt_date is null` and the UTC `created_at` gte/lt), `order(id)` and `limit(1000)`; years are four digits. Paging continues after a full page and after a short page, with `gt('id', last)`, and stops at an empty page. Evidence: "queries ask for confirmed receipts …", "year bounds use four-digit years", "pages by id until an empty page, even after a short one" (cap 400: after null, row 399, row 799, row 1002) and "pages of the full size are followed by the next page" (after null, row 999, row 1002) pass.
- [x] Edge case: a receipt dated 2025-12-31 is in 2025 only; an undated one created `2026-01-01T00:30:00Z` is in 2026 only; one created `2025-12-31T23:59:59.999Z` is in 2025 only; a draft and another client's receipt are in neither. Evidence: "every confirmed receipt lands in exactly one year" passes.
- [x] Edge case: a photo fetch that fails stops the archive with "Could not get photo 2 of 2." (no receipt data); in the UI the writable is aborted, never closed, and the message ends "Nothing was saved." Evidence: "a photo that fails to download stops the archive …" and "a photo that fails to download discards the file …" pass.
- [x] Edge case: unmounting during a download (two receipts) aborts the writable, never closes it, and fetches no second photo; unmounting while the save dialog is open queries and fetches nothing and never opens the file; an abort before loading queries nothing, and an abort after the last photo writes no index, README or checksums. Evidence: "leaving the page during a download …", "leaving the page while the save dialog is open starts nothing", "an abort before loading queries nothing", "an abort after the last photo …" and "an abort stops before the next photo" pass.
- [x] Edge case: a cancelled save dialog shows no error, queries nothing and fetches nothing. Evidence: "a cancelled save dialog shows nothing and loads nothing" passes.
- [x] Edge case: without `showSaveFilePicker` the button is disabled with the Chrome/Edge message. Evidence: "without the save-file API the button is disabled with a message" passes.
- [x] Edge case: a year outside 1 to 9999 is refused before the save dialog, by the input and by the code. Evidence: "a year outside 1 to 9999 is refused before the save dialog" passes.
- [x] Signed URLs are requested for 300 s, at most 5 at a time, and the fetch omits credentials and the cache. Evidence: "signs at most 5 photos at a time, for 300 s or less" (5, 5, 2) and the `fetch` call check in "saves a checked ZIP of the client year to the chosen file" pass.
- [x] Must not change: the existing archive and CSV tests pass unchanged (only `plainAmount` in `csv.ts` became exported). Evidence: `archive.test.tsx` and `csv.test.ts` pass in the full run; `git diff` shows no change to either test file.
- [x] e2e (Chromium, production CSP): with `showSaveFilePicker` stubbed by an in-memory writable, the ZIP passes `readZip` and `checkSums` in Node, holds only the 3 confirmed receipts for 2025 (a draft, a 2024 receipt and an undated 2026 upload left out), the index rows are right, signed URLs are 300 s or less, nothing is written, and only the app and Supabase origins are requested. Evidence: `web/e2e/yearly-archive.spec.ts` "saves a checked yearly ZIP …" passes in Chromium.
- [x] e2e (WebKit and iPhone): the button is disabled with the Chrome/Edge message. Evidence: "browsers without the save-file API get a plain message" passes in WebKit and iPhone.
- [x] Mutation check: each of these makes at least one test fail (75 archive tests): no confirmed filter (2 failed), stop at a short page (2), no writable abort on failure (2), `index.csv` left out of `SHA256SUMS` (2), no abort check per photo (2), signing all photos at once (1), an inclusive upper `created_at` bound (2), no abort on unmount (2), no abort check after the save dialog (1), no abort check before the index (1), no abort check in paging (1), no four-digit year (1). Every file was restored (`diff -q` against the copies) and all 75 pass.
- [x] No changes under `web/src/ocr/` or `web/src/photo/`. Evidence: `git status --short -- web/src/ocr web/src/photo` prints nothing.
- [x] No `console.*` in the new code. Evidence: `grep -rn 'console\.' web/src/archive web/e2e/yearly-archive.spec.ts web/src/test/readZip.ts` finds nothing.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0; 436 tests pass in 22 files; `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`, 76 passed, 32 skipped, exit 0. Earlier runs failed to start with "localhost:4173 is already used" while another worktree's `vite preview` held the port; the run waited for it to be free.
- [x] The reviewer and security-reviewer subagents have checked the diff; every finding is fixed or listed here. Evidence: security reviewer PASS, two low notes (under Known limits). Reviewer: three must-fix findings, all fixed (the year range, the unmount test with one receipt, README accuracy on photo processing and the blank-vendor migration), and smaller fixes made (abort before the save dialog, abort checks in paging and before the index, batches of 5, limits off the ZIP64 marker values, a DOS date/time test, a full-page paging test, timestamp comparison in the e2e mock, a visible `\u0300-\u036f` range, "1 receipt", "confirmed when this archive was made").
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- The ZIP is a plain, unencrypted file on whatever computer saved it. It holds only what RLS already shows the user.
- `updated_at` is not always the confirmation time (D1).
- The sha256 values are computed at download time from the stored file; there is no hash recorded at upload to compare against.
- Only Chrome and Edge on a computer can save the archive.
- A receipt dated after the year 9999 (only possible through a typing mistake; the date field has no range check) is in no yearly archive. The README says so. A database check on `receipt_date` would close this (api lane, proposed in the PR).
- On a link slower than about 300 kbit/s, a signed URL can expire before its photo is fetched; the archive then stops with "Could not get photo n of N" and nothing is saved. Try again on a faster connection.
- A photo response is read whole into memory with no size cap. The bucket allows 2 MB JPEGs only, so only a misbehaving storage origin could send more (security reviewer, low).
- A load error shows the PostgREST message, as the CSV export does. Its filter values are the client id and the year bounds, never receipt contents (security reviewer, low).
- An archive of the current year holds only what was confirmed when it was made.

## Open questions
None.
