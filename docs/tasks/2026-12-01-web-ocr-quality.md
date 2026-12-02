# Task: better receipt reading (OCR quality)

**Date:** 2026-12-01
**Status:** approved (owner, 2026-12-01, in the web lane session)
**Lane:** web (`web/`)
**Risk:** medium. It changes what OCR reads and what it prefills, and holds a full-resolution copy of the photo in memory. No auth, RLS, storage or upload changes.

## Goal
On the owner's real receipts (described here, never committed), OCR prefill got these wrong:
- The vendor came out as random characters.
- A clear `11/24/26` was read as `01/24/26`.
- The subtotal was picked instead of the total.
- An `AMERICAN EXPRESS` line with the card's last 4, printed unmasked, and the brand, the last 4 and the payment method were all missed.

Done means:
1. **OCR copy:** OCR reads a separate copy of the cropped photo at full resolution, never above iOS Safari's canvas limit (`MAX_PIXELS`, 4096 × 4096). It is grayscale with stretched contrast, then an adaptive threshold. The copy lives only in memory: it is never uploaded or stored, and it is dropped after OCR. The stored photo pipeline (`processPhoto`) is unchanged.
2. **Confidence:** each field's confidence is the lowest Tesseract word confidence among the words it came from.
   - Below 50, the field is left empty.
   - From 50 to 79, it is prefilled and the review screen marks it "Check this".
   - A vendor line where letters are under 60% of the non-space characters is never used. A vendor line below 50 gives way to the next readable line (a garbled logo above the name).
   - A misread below 50 doesn't count as a conflict: one unsure `VISA **1284` doesn't cancel a clear `VISA **1234`.
3. **Total:**
   - Prefer GRAND TOTAL, AMOUNT DUE and BALANCE DUE (non-zero), then TOTAL.
   - Never SUBTOTAL, TAX, TIP or GRATUITY, CHANGE, TENDERED or TEND, CASH, SAVINGS or DISCOUNT.
   - A total label with no amount takes the amount on the next line.
   - When a subtotal and a tax are found and the total isn't their sum (plus any tip, which the card is charged too; `PRE-TAX` and `NON-TAX` lines are not tax), use the sum if it appears on the receipt. Otherwise keep the total and mark it "Check this".
   - A total found only by the largest-amount fallback is marked "Check this", even when it adds up.
4. **Card:**
   - Exactly 4 digits right after a brand name on the same line (`AMERICAN EXPRESS 1234`, `AMEX 0000`, `VISA 9999`) are a last 4, as well as the masked forms. Anything longer, or any amount (`VISA 1234.56`), is not. Only the 4 digits are kept.
   - AMEX or AMERICAN EXPRESS prefills `credit_card` only when no other method word is on the receipt. With CASH, DEBIT or any other method word, the method stays null and staff choose (owner, 2026-12-01).
   - On a tender line (`AMEX TEND`, `VISA SALE`) or a brand + last 4 line, the brand wins over bare brand mentions. A line with ACCEPT ("we accept VISA MC AMEX") is never a tender line.
   - Known limit: a number right after a brand that isn't a card (`DISCOVER 2026 REWARDS`) reads as a last 4. Staff check every field.
5. **Date:** a date after today (local time) is never prefilled. The next date candidate, on the same line or a later one, is tried instead.

## Owner decisions (2026-12-01)
- **"Check this" marks** live in memory only, in a per-receipt map like the card hints (`web/src/receipts/checkMarks.ts`, next to `cardHints.ts`). They are never in browser storage. A reload loses them. A mark clears when staff edit that field, or when the receipt is saved.
- **Adaptive threshold** is on by default, behind one constant (`OCR_ADAPTIVE_THRESHOLD` in `web/src/photo/ocrImage.ts`). Set it to `false` for contrast only (grayscale plus stretch), if real iPhone photos read worse, since Tesseract's own binarization sometimes does better on grayscale.
- **Cut-offs:** drop below 50, "Check this" below 80. These are starting values, not yet tuned on real receipts.
- **Contract change, owner to amend:** fixes 4a (an unmasked last 4 after a brand) and 4b (Amex → credit card when no other method word is on the receipt) depart from the [pilot contract](2026-11-29-pilot-contracts.md#payment-fields)'s "last 4 only from a masked run" and "a brand alone doesn't choose credit or debit". The contract is owner-only. The PR proposes the wording.

## Open for the owner
- **Amex with CHECK, GIFT CARD or EBT:** the parser knows only CASH, CREDIT and DEBIT as method words, so `AMEX TEND` + `CHECK 5.00` still gives `credit_card`. "CHECK" often means the bill on restaurant receipts, so adding it would blank the method on most Amex restaurant receipts. Left as is, pending an owner call.
- **Memory on iPhones:** the OCR copy peaks at about 3 × 67 MB on the main thread plus Tesseract's own copies. Not measured on a real iPhone. If a batch of 10 or more photos crashes the tab, cap the OCR copy (for example 8 MP).

## Context
- `web/src/ocr/worker.ts`: `readReceipt` previously read the stored JPEG (1600 px, JPEG-compressed), passed in by `captureReceipt` (`web/src/receipts/api.ts`). That small, compressed image is the likely cause of the garbled vendor and the date misread.
- `web/src/ocr/parse.ts`: the prefill parser had no confidence input.
- Tesseract.js 7: `recognize(image, {}, { blocks: true })` returns blocks → paragraphs → lines → words, each with a `confidence` (0–100).
- `web/src/photo/process.ts` and `math.ts`: decoding within `MAX_PIXELS`, `grayscaleWithContrast`.

## Design
- `captureReceipt`'s `ocr` dependency becomes `() => Promise<OcrResult>` and is called after the upload. The capture page passes `() => readReceipt(file, crop)`. `readReceipt` builds the OCR copy (`prepareOcrImage`), runs OCR, parses, and lets the copy and the text go. If building the copy or OCR fails, the receipt has no prefill and is kept.
- `OcrResult = { fields: ReceiptFields; check: OcrField[] }`. `check` lists the prefilled fields to mark.
- `parseReceipt(text, today)` stays for tests and wraps `parseOcr(lines, today)`, treating every word as confidence 95.

## Verification
Evidence is from local runs on 2026-12-01, on the committed tree.

- [x] `parse.test.ts`, one case for each reported failure. Evidence: the `reported failures` describe block passes (part of 157 passing unit tests).
  - A garbage vendor line, or a low-confidence vendor, gives no vendor.
  - `11/24/26` → `2026-11-24`. A date word below 80 is prefilled and marked; below 50 it is dropped.
  - SUBTOTAL, TAX and TOTAL lines give the total. A total misread as the subtotal is replaced by subtotal + tax when that sum is on the receipt, and is otherwise marked.
  - `AMERICAN EXPRESS 1234` → amex, `credit_card`, `1234`.
  - A future date is never prefilled.
- [x] `parse.test.ts`, near misses. Evidence: the `total lines`, `card after a brand, tender lines, Amex`, `confidence` and `review cases` blocks pass, and every earlier case still passes.
  - `VISA 9999 9999 9999 9999`, `VISA 1234.56` and `AMEX 12345` give no last 4.
  - A "we accept" footer doesn't hide the tender line's brand.
  - TENDERED and CHANGE are never the total.
  - AMEX with CASH, and AMEX with DEBIT, give no method; AMEX alone gives `credit_card`.
  - The existing cases still pass.
- [x] `photo.test.ts`. Evidence: the `OCR copy size` and `adaptiveThreshold` blocks pass.
  - The OCR decode size is never above `MAX_PIXELS` and is not capped at 1600 px.
  - The adaptive threshold turns synthetic pixels black or white and handles a lighting gradient.
- [x] `receipts.test.tsx`. Evidence: these tests pass:
  - "OCR reads after the upload, and the upload is still the processed JPEG"
  - "an OCR failure keeps the draft with empty fields"
  - the three check-mark capture tests
  - "fields OCR was unsure of are marked …"
  - "choosing cash clears the card fields and their marks"

  The items it covers:
  - OCR runs after the upload, and the uploaded body is still the processed JPEG.
  - An OCR failure keeps the draft with empty fields.
  - Marked fields show "Check this" on the review screen. The mark clears on edit and is gone after a save.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: typecheck and lint exit 0; 5 test files and 157 tests pass; `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: 33 passed and 3 skipped, in Chromium, WebKit and iPhone, with the CI fake origin (`VITE_SUPABASE_URL=https://pilot-e2e.supabase.co`).
  - The full-flow spec ran real Tesseract on the OCR copy.
  - `large-photo.spec.ts` shows the OCR copy decoded at 4729 × 3547, within `MAX_PIXELS`. It also shows the worker loading after the copy was built, and exactly one upload.
- [ ] The reviewer and security-reviewer subagents have checked the diff. Both reviewed the tree before their fixes. Every finding is fixed or listed under "Open for the owner", but the fixes have not been re-reviewed.
- [x] Nothing new in `console.*` or in error messages carries OCR text, a vendor, an amount or card details. Evidence: grepping the diff and the new files for `console.` finds nothing (exit 1). OCR errors are swallowed in `captureReceipt`.
- [x] The OCR text and the OCR copy are never stored. Evidence:
  - The security reviewer traced the PNG Blob: it is used only inside `readReceipt`, with no storage, browser storage or module reference.
  - The e2e test asserts exactly one upload.
- [ ] The CI `web` job and `lane-scope` pass on the PR. Not run yet.
- [ ] The owner checks on a real iPhone: OCR reads better, and a batch of 10 or more photos doesn't crash the tab. Not run yet.
