# Task: OCR parser fixes for photographed receipts

**Date:** 2026-12-01
**Status:** approved (owner, 2026-12-01, with the date and STATUS changes)
**Lane:** web (`web/src/ocr/parse.ts`, `web/src/ocr/parse.test.ts`)
**Risk:** low to medium. It changes only what the OCR prefill parser picks and marks. No auth, RLS, storage, upload or OCR-image changes. Staff still check every field before confirming.

## Goal
A diagnostic run (owner, 2026-12-01, local only; nothing from the photo is in the repo) put the app's OCR pipeline on one of the owner's own receipt photos. Even where Tesseract read the words well, the parser:
- missed a card brand the printer cut short (`AMERICAN EXPRES`),
- missed totals whose label lost its first letter (`otal`, `[otal`),
- read a first digit garbled into a symbol (`{1/17/26`) as January 17,
- dropped a clear store name because one word in the line had low confidence,
- marked a correct total "Check this" because a `$` read as `5` (`$2.06` → `52.06`) broke subtotal + tax.

Done means:
1. **Amex:** `AMERICAN EXPRES` counts as `AMERICAN EXPRESS` for the brand, the last 4 after the brand, and the Amex → credit card rule. `AMERICAN EXPRESSWAY` does not.
2. **Total lines:**
   - Subtotal lines are set aside first in any spelling, OCR damage included: `SUBTOTAL`, `SUB TOTAL`, `SUB-TOTAL`, `ubtotal`, `Sub otal`. So are `TOTAL TAX`, `TOTAL SAVINGS`, `TOTAL ITEMS` (a damaged `otal ITEMS` too), and the tender, change and tip lines that were already excluded.
   - Only then may a total label that lost its first letter count, and only as the line's first word, with at most one character before `otal`.
   - Of several total lines, the one where subtotal + tax (+ tip) adds up wins. Next comes GRAND TOTAL, AMOUNT DUE, BALANCE DUE or TOTAL DUE (unchanged), then the latest line.
   - A total from a damaged label stays marked "Check this" unless subtotal + tax gives the same amount. High word confidence alone doesn't clear the mark.
3. **Subtotal, no total line:** with a subtotal and a tax, the total is their sum (plus any tip), marked. With a subtotal and no tax, the total is left empty. The largest-amount fallback now runs only when there is neither a total nor a subtotal line. A bare subtotal, tax or tip label (nothing on the line but the label and non-letters: `SUBTOTAL`, `TAX`, `TIP:`, `TAX 8%`) takes the amount on the next line, as total labels already did. `NO TAX`, `SALES TAX INCLUDED` or `SUGGESTED GRATUITY` does not. A damaged `otal TAX` line is not a tax, like `TOTAL TAX`.
4. **"$" read as "5":** tried only when subtotal + tax doesn't match the total. A leading `5` that starts the word is read as `$` on the total, the subtotal, one tax or one tip. It is not tried when a `$` comes right before it, or as the previous word (`TOTAL $ 513.33`). Exactly one such fix must make the numbers add up exactly; otherwise none is used. The result is still marked "Check this".
5. **Dates:** a date may not start right after a letter, a digit, or `{`, `}`, `]` or `!`, symbols OCR uses in place of a `1`. `{1/17/26` gives no date, and a later date on the same line is still tried. Right after `[` or `|`, the date is read and marked "Check this": `[11/17/2026]` and `|11/17/2026|` (a table border) are real dates, but `|1/17/26` may be a misread `11/17/26`. A date after a space or other punctuation still reads: `DATE: 11/17/26`, `DATE:11/17/2026`, `(11/17/2026)`, `TUE,11/17/26`, `DATE-11/17/26`, `#11/17/2026`, `Tue,Nov 17, 2026`.
6. **Vendor:** a candidate line is scored by its median word confidence (the lower middle one for an even count), not its lowest word. The same cut-offs apply: below 50 the line gives way to the next, below 80 it is marked.
7. **Money:** amounts are added and compared in whole cents (integers), never as float dollars.

## Owner decisions (2026-12-01)
- A damaged-label total is a guess: marked unless the sum confirms it, never cleared on confidence alone.
- A subtotal is never the total. Subtotal + tax gives a marked total; a subtotal alone gives an empty one, not an item price.
- `DATE: 11/17/26` must still be accepted.
- Compare money in cents, with a test for float-rounding cases.
- A date right after `{`, `}` or `!` is dropped. Right after `[` or `|` it is read and marked "Check this". `]` stays with the dropped symbols, as the change first had it.
- Only a bare subtotal, tax or tip label takes the next line's amount (after review: `SUGGESTED GRATUITY` / `18% 2.40` was read as a tip).
- Test and spec values are synthetic.

## Changed behavior
- `parseTotal(['SUB TOTAL 10.00', 'SUB-TOTAL 10.00', 'TAX 0.80', 'TENDERED 20.00', 'CHANGE 9.20'])` was `null`, now `1080` (decision 3). The existing test is updated.
- A date right after `[` or `|` is now marked "Check this". A date right after `{`, `}`, `]` or `!` is no longer read.
- A subtotal with its amount on the next line (`SUBTOTAL` / `12.37`) was not found before, so the largest-amount fallback could return the subtotal. It is now found.
- A subtotal with no tax and no total line (`Item 8.99` / `SUBTOTAL 12.37`) gave the largest amount, marked. It now gives no total.
- A total that adds up now beats a strong label: `SUBTOTAL 12.37` / `TAX 0.96` / `TOTAL 13.33` / `AMOUNT DUE 5.00` gave 13.33 marked, now 13.33 unmarked.
- `TOTAL ITEMS` lines, and damaged `otal ITEMS` lines, are no longer total candidates.
- Vendor lines are scored by their median word, and "$ read as 5" fixes are new results.

## Known limits
- On the diagnostic photo, a logo read as junk letters still scores a median of about 52, just above the drop line of 50. Because it comes first, it still wins over the store name. Cropping to the receipt, or a stricter vendor rule, is a separate decision.
- A tax printed on a `TOTAL TAX` line is not counted as tax in subtotal + tax (unchanged from before).
- The "$ read as 5" fix is tried only on the chosen total. In `SUBTOTAL 12.37 / TAX 0.96 / TOTAL 513.33 / TOTAL 20.00`, the later `TOTAL 20.00` is chosen, marked, and the earlier line the fix would balance is never tried. Conservative on purpose.
- The order among total lines is: adds up, then GRAND TOTAL / AMOUNT DUE / BALANCE DUE / TOTAL DUE, then latest. The middle step keeps the earlier behavior that a strong label beats a plain TOTAL.
- The "$ read as 5" fix is tried before the printed-sum check, so a real leading 5 can be read as a `$`: `SUBTOTAL 57.49` / `TAX 0.96` / `TOTAL 8.45` / `CASH 58.45` gives 8.45, not the printed 58.45. It is marked, so staff check it.
- "Exactly one fix" is tested only where one part's fix works. No test has the total's own fix and a part's fix both balancing.
- A tax label with words beside it and its amount on the next line (`SALES TAX` / `0.96`) is not counted. That is the cost of the bare-label rule. The same goes for a subtotal: `SUBTOTAL 2 ITEMS` / `12.37` with no total line isn't seen as a subtotal, so the largest-amount fallback can give 12.37, marked (as before this change).
- A line ending in a dropped date (`SAMPLE HARDWARE {1/17/26`) is no longer skipped as a date line, so it can become the vendor if it is the first readable line.
- Dates are tried by format (ISO, then US, then named), not left to right: `11/20/2026 RETURN 2026-12-31` gives no date. Unchanged from before.
- Right after `[`, an ISO or named date is marked too, though a misread `1` only fits a US date. This follows the owner's rule as written.
- On a photo with a busy background, the adaptive threshold (`OCR_ADAPTIVE_THRESHOLD`) turns the background into noise and almost nothing reads. With the receipt cropped it was the best variant. Not changed here; see STATUS.

## Verification
Evidence is from local runs on 2026-12-01 in the lane worktree, after the review fixes and the swap to new synthetic values.

- [x] `parse.test.ts`, `OCR damage` block, one test per rule above, synthetic lines only. Evidence: the block's 20 tests pass, part of 178 passing unit tests.
- [x] Float-rounding cases add up in whole cents: `12.37 + 0.96 = 13.33`, `0.10 + 0.20 = 0.30`, and amounts like `1.15` and `4.35` whose float × 100 is a hair off give a total that matches and isn't marked. Evidence: the `amounts are added in whole cents` test passes. As floats, `node` prints `13.329999999999998`, `0.30000000000000004`, `114.99999999999999` and `434.99999999999994`. The parser already added integer cents before this change, so the test guards against a regression rather than showing a fix.
- [x] The new tests fail on the parser before this change. Evidence: with `parse.ts` at `7de3c2c`, 17 tests fail (16 new, plus the updated subtotal test), and 68 pass. Each review fix was also undone on its own, and its test then fails: `otal ITEMS`, `otal TAX`, even-count median, bare label. Four new tests pass on both, by design, as guards: damaged label stays marked, whole cents, damaged label not first word, no "5" fix.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0; 178 tests pass; `vite build` ends "✓ built".
- [x] The reviewer subagent has checked the diff, and every finding is fixed or listed under Known limits. Evidence: the first round (changes needed) gave 3 should-fix and 7 nits. Fixed with tests: damaged `otal ITEMS`, damaged `otal TAX`, the even-count median test, and the tax and tip next-line pickup (narrowed to bare labels, owner decision). The rest are listed under Changed behavior or Known limits. A scoped re-review of those fixes found nothing newly broken. Its `SUBTOTAL 2 ITEMS` case went to Known limits, and its two doc findings (stale counts, bare-label wording) are fixed. The security reviewer passed the diff (ReDoS timed on long inputs, no logging, last 4 only); its question about test values led to the swap.
- [x] Nothing in the diff logs OCR text, vendors, amounts or card details. Evidence: `grep -n "console\." web/src/ocr/parse.ts` finds nothing (exit 1).
- [ ] The CI `web` job and `lane-scope` pass on the PR.
