# Task: Vendor (store name) selection from line position and size

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02, in chat; amended 2026-12-03 after review, see Owner decisions)
**Lane:** web (`web/src/ocr/parse.ts`, `web/src/ocr/ppocr/layout.ts`, their tests, `web/scripts/ocr-bench.mjs`)
**Risk:** medium. It changes a shared type (`OcrLine`) and what the OCR prefill picks for the vendor. No auth, RLS, storage, upload, model or OCR-pipeline changes. Staff still check every field before confirming.

## Goal
With PaddleOCR (ADR 0016) every other field reads correctly on the owner's real receipts, but the vendor is picked badly (owner's results, described only; no real receipt is in the repo):
- **A:** the order-ID line directly under the store name was picked instead of the name.
- **B:** a clear store name at the top, in regular font, was not picked at all.

Today `parseVendorFound` takes the first of the top 8 lines that passes some text filters, and it has no idea where a line is or how big its text is: `toLines` drops the box geometry.

Done means:
1. **Geometry:** `OcrLine` gains an optional `height` (the row's tallest box, px), set by `toLines`. Text-only callers leave it out. Lines already arrive top to bottom, so position is the line's index; a `top` field was planned and dropped as unused.
2. **Detail lines are never the vendor.** A store number after the name (`SAMPLE STORE #12`, `SAMPLE MART # 4521`, `SAMPLE MART 4521`: a `#` and digits, or a space and 4 or more digits, at the end) is dropped from the name. It isn't held against the line by the letter checks or the `#` and 4-digit check below. Every other check sees the whole line, so `Nov 20 2026` is still a date. Besides the existing checks (fewer than 3 letters, mostly symbols, more digits than letters, phone, street address, date, amount), a line is skipped when it has:
   - a city line's end: a state code and a ZIP (`Springfield, ST 00000`);
   - a run of 4 or more digits, or a time (`14:02`), outside the store number;
   - a `#`, outside the store number;
   - one of these as a whole word, any case: `ord`, `tkt`, `tbl`, `chk`, `invoice`, `inv`, `receipt`, `trans`, `transaction`, `txn`, `server`, `cashier`, `register`, `reg`, `terminal`;
   - one of these as a whole word (plural too) followed by a number, `#` or `:`, with an optional label between (`no`, `nbr`, `num`, `number`, `count`, `type`, `id`): `order`, `ticket`, `table`, `check`, `guest`, `station` (`TABLE 12`, `Check No. 3301`, `Order Number: 5521`, `Order Type: Dine In`, `Guest Count: 2`). `ORDER 1234` is still skipped;
   - a website or email address (used as evidence below, never as the name).
3. **Choice among the remaining candidates** (top 8 rows, confidence at least `DROP_BELOW` by median word, as before):
   1. One candidate: it wins, unmarked (as today).
   2. **Website:** a line anywhere on the receipt with a domain (`name.com`, `.net`, `.org`, `.co`, `.us`, `.shop`, `.store`, `www.` optional) whose name matches a candidate with spaces and punctuation removed (equal, or one contains the other, the shorter at least 6 characters): the topmost such candidate wins, unmarked.
   3. **Clearly largest:** a candidate at least 1.25× the height of every other candidate (exactly 1.25× counts) and at least 1.15× the receipt's median line height wins, unmarked.
   4. **Otherwise** (no size signal, no geometry, or several candidates tied for largest): the topmost of the tallest candidate and those less than 1.25× shorter is filled and **marked "Check this"** (owner: a marked guess saves typing when it is right).
   5. No candidate: empty. The confidence cut-offs (`DROP_BELOW` 60, `CHECK_BELOW` 95) are unchanged and still apply on top.
4. **Diagnostic:** `node scripts/ocr-bench.mjs --vendor-reasons` adds, per browser, an aggregate count over private receipts of what happened to the line that holds the true vendor: picked, skipped (by rule), below the confidence floor, beaten (by which rule chose the winner), below the top 8, or not read as a line. Counts only; the leak check still runs over the whole report.

## Context
- `web/src/ocr/parse.ts`: the parser; `parseVendorFound` and `findFields` (used by the benchmark).
- `web/src/ocr/ppocr/layout.ts`: `toLines`, the app's own row grouping (not the official pipeline; `db-golden.test.ts` is unaffected).
- `web/src/ocr/parse.test.ts`, `web/src/ocr/ppocr/layout.test.ts`: unit tests, synthetic only.
- `web/scripts/ocr-bench.mjs`: the local benchmark (counts only), required by `web/CLAUDE.md` for parser cut-off changes.
- `web/src/receipts/ReceiptPage.tsx`: shows "Check this" for every field in the check set.
- Earlier: [OCR parser fixes](2026-12-01-web-ocr-parser-fixes.md), [PaddleOCR](2026-12-02-web-paddle-ocr.md), ADR 0016.
- No receipt text, vendor or amounts in logs; no real data in tests (made-up store names only).

## Out of scope
- The OCR pipeline, models, preprocessing, crop, the cut-offs, and the synthetic benchmark generator (unchanged, so before and after compare cleanly).
- Joining a name printed over two lines.
- Other fields' parsing.

## Owner decisions
- 2026-12-02: the extra detail words are fine, as whole words. A conflict fills the topmost candidate and marks it, rather than leaving the vendor empty. Yes to the counts-only `--vendor-reasons` diagnostic.
- 2026-12-03, after the code review:
  - A store number at the end of the name line is dropped, and the name kept. As first written, `#` or 4 digits skipped the whole line, so a lower tagline won, unmarked.
  - `order`, `ticket`, `table`, `check`, `guest` and `station` count only before a number or `#`, because they appear in store names. The staff and till words always count.
  - A website match needs at least 6 characters on its shorter side (it was 4: `Lunch Menu` matched `menu.com`).

## Changed behavior
- A vendor chosen from several candidates by the topmost rule is now marked "Check this", where before it was filled unmarked at 95 or more. On the benchmark's hard synthetic receipts, correct vendors marked went from 0 to 6 (Chromium) and 0 to 3 (WebKit).
- A store number after the name is no longer part of the vendor: `SAMPLE MART 4521` gives `SAMPLE MART`.
- A line with a detail (see Done 2) is no longer a vendor, even when it is the first readable line.
- A clearly larger line, or a line that matches the store's website, beats an earlier line.

## Known limits
- **The private benchmark set has 1 receipt**, and its vendor was already correct. The two receipts behind failures A and B are not in it, so the benchmark can't show those fixes; the unit tests reproduce their shapes. Adding the two receipts to the private `truth.json` would let `--vendor-reasons` count them.
- A store whose name is a domain (`Amazon.com` style) or contains `@` is always skipped: website and email lines are details.
- A name with a number word before a store number, such as `HILLTOP STATION #12`, is skipped (`station #12`), and so is a name with `#` or 4 digits in the middle.
- A one-word label with a number (`Store #1234`, `Customer #12345`, `Lane #3`) becomes the candidate `Store`. With a real name nearby there are several candidates, so the pick is marked or decided by size. It is filled unmarked only when it is the sole readable top line (for example under a garbled logo). A list of label words (`store`, `customer`, `lane`, …) skipped when alone with a number would close this; not done without owner approval.
- An ID with a letter right after its label (`Order ID A12`) is not skipped: the six name words need `#`, `:` or a digit after them (or after a label). The state code in a city line must be in capitals, as OCR reads it.
- A name that ends in 4 or more digits loses them (`SAMPLE 2000` gives `SAMPLE`), like a store number.
- A name printed over two lines gives only one of them (topmost or larger), as before.
- The synthetic benchmark always prints the name large and bold on the first line, so it says little about vendor choice.

## Verification
Evidence is from local runs on 2026-12-02 and 2026-12-03 in the lane worktree, after the review fixes.

- [x] Benchmark before the change (unchanged `HEAD`, both browsers, private set + 40 synthetic, seed 1): counts recorded in the PR. Evidence: run at `6578027`, exit 0; vendor correct: private 1/1 in both browsers, synthetic plain 22/22, hard 15/18 (Chromium) and 16/18 (WebKit).
- [x] Unit test, failure A: `NORTHWIND MARKET` with `ORDER #A1234567` right below gives `NORTHWIND MARKET`, whether the ID line is larger or the same size. Evidence: `A: an order ID line under the name is never the vendor` passes (also `ORDER 5521` and a bare `#A1234567`).
- [x] Unit test, failure B: `BLUE HERON CAFE` in regular font at the top, with a smaller tagline and detail lines below, gives `BLUE HERON CAFE`; with `blueheroncafe.com` at the bottom it is unmarked. Evidence: `B: a regular-font name at the top is picked, marked as a guess` passes; without the website it is filled and marked.
- [x] Unit test: a clearly larger logo line beats a smaller earlier line, unmarked. Evidence: that test passes, as do `exactly 1.25 times …`, `larger than the other candidates but not than most lines …` (the median rule) and `a website match beats a clearly larger line`.
- [x] Edge case: two tied large candidates with different text give the topmost, marked "Check this". Evidence: `two tied large candidates: the topmost, marked` passes.
- [x] Edge case: text-only input (no geometry) with several candidates gives the topmost, marked; with one candidate, unmarked. Evidence: `without geometry, several candidates give the topmost, marked; one gives it unmarked` passes.
- [x] Unit test: each detail word skips its line (all 21 words, the six name words with a number or `#` after them), and a name containing one as part of a word (`ORDERLY GOODS`) or without a number after it (`FARM TABLE BISTRO`, `HILLTOP STATION`, …) is kept; a store number after the name is dropped. Evidence: the `a detail line (…) is skipped` table (33 cases), `a name word without a number after it (…) is kept` (6 cases) and `a store number after the name is dropped and the name kept` pass.
- [x] Unit test: `toLines` sets `height`. Evidence: `each line keeps its tallest box's height` passes.
- [x] Must not change: the existing `parseVendor` tests (phone, address, date, symbols, `7 ELEVEN`, price lines, 80-character trim) and the median-confidence tests still pass. Evidence: they are unchanged and pass.
- [x] The new tests fail on the parser before this change. Evidence: with `parse.ts` at `6578027` (plus a stub `vendorReasons`), 44 tests fail and 97 pass; the ones that pass on both are guards (a detail word inside a longer word, name words kept, the top-8 limit, and similar).
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0; 339 unit tests pass in 15 files.
- [x] `npm run test:e2e` passes. Evidence: with the fake origin from `e2e/support.ts` (`VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`), 43 passed and 17 skipped (browser-specific skips).
- [ ] Benchmark after the change, same options plus `--vendor-reasons`: vendor correct goes up on the private set, and no other field's correct count goes down. Counts in the PR. **Not met as written:** no field's correct count changed in either browser (exit 0, leak check passed), and `vendor reasons (private): picked-website 1`. But the private set is 1 receipt that was already correct, so an improvement can't show (see Known limits). Vendor marks rose on hard synthetic receipts (see Changed behavior).
- [x] Nothing logs OCR text, vendors or amounts: `grep -n "console\." web/src/ocr/parse.ts web/src/ocr/ppocr/layout.ts` finds nothing. Evidence: exit 1, no matches.
- [x] Reviewer and security-reviewer subagents have checked the diff; findings fixed or listed. Evidence: the security reviewer passed it, with two low notes, both fixed: the WEBSITE label is bounded (`a-a-…` at 10,000 characters went from 71 ms to 1.3 ms), and `vendorReasons` has a never-log comment. The code reviewer's first round led to the three owner decisions of 2026-12-03, plus fixes for the missing tests, the 1.25× boundary and whole-word bench matching. Its second round (order lines with a label, checks on the whole line, city lines) was fixed with tests. Its third round found no must-fix or should-fix; its nit is under Known limits.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Open questions
None.
