# Task: payment fields in the web app

**Date:** 2026-12-01
**Status:** approved (owner, 2026-12-01, in the web lane session)
**Lane:** web (`web/`)
**Risk:** medium. It changes the confirm path and the OCR prefill write. No auth, RLS or storage changes.

## Goal
Build the web side of the payment fields from the [pilot contract](2026-11-29-pilot-contracts.md#payment-fields) ("Payment fields" and "Who builds what"): `payment_method`, `card_brand` and `card_last4` on receipts.

Done means:
- The review screen has a payment method select. Confirm is disabled while it's empty. Brand and last 4 show only for `credit_card` and `debit_card`, and are hidden and cleared for `cash`, `check`, `other` and `unknown`. Last 4 accepts exactly 4 digits.
- OCR prefills the method, brand and last 4 by the contract's rules. When it finds a brand or last 4 but no card method, the review screen shows them and asks staff to choose credit or debit. They are saved only with a card method.
- The archive filters by payment method, card brand and card last 4.
- The hand-written types in `web/src/lib/types.ts` have the three columns.
- Unit tests use synthetic strings only, with Supabase mocked.

## Merge order
The api lane's payment-fields migration doesn't exist yet. The order is **the api PR, then the owner applies its migration to `crinkl-pilot`, then this PR.** If this PR deploys first, every Confirm fails (the column doesn't exist) and prefill stops saving.

## Owner decisions (2026-12-01)
- **Card hints with no method** are kept in an in-memory map keyed by receipt id (`web/src/receipts/cardHints.ts`). The review screen reads a receipt's hint once. The map is never written to localStorage, sessionStorage or `history.state`. A reload loses the hint, and staff type the details in.
- **Masked last 4:**
  - At least 4 mask characters (`X`, `x`, `*`, `#`, with optional spaces or dashes between them), then exactly 4 digits with no digit after.
  - Exception: when `VISA`, `MASTERCARD`, `MC`, `AMEX`, `AMERICAN EXPRESS`, `DISCOVER`, `CARD` or `ACCT` appears on the same line, 2 or more mask characters are enough, and so are `...` or `…`.
  - Two different last 4s on one receipt give null.
- **Method:** whole words `CASH`, `CREDIT` and `DEBIT`, case-insensitive (`CASHIER` doesn't count). More than one method found gives null.
- **Brand:** whole words. More than one brand found gives null. A brand never chooses the method.

## Context
- `web/src/ocr/parse.ts`: `parseReceipt` returns `ReceiptFields`. `web/src/ocr/worker.ts` keeps the OCR text inside `readReceipt`.
- `web/src/receipts/api.ts`: `captureReceipt` writes the prefill as one update, and `saveDraft` saves the fields and confirms.
- `web/src/receipts/ReceiptPage.tsx`: `DraftForm` and `ConfirmedDetails`.
- `web/src/archive/ArchivePage.tsx`: filters live in the URL and go into the query in `ReceiptList`.
- `web/e2e/no-other-origin.spec.ts`: the full flow clicks Confirm, so it must choose a method first.

## Verification
- [ ] `parse.test.ts`:
  - CASH, CREDIT and DEBIT map to their methods. `CASHIER` doesn't match, and conflicting methods give null.
  - Each brand and alias is recognised, and a brand alone leaves the method null.
  - Accepted: `XXXX1234`, `************1234`, `#### #### #### 1234`, `xxxx-1234`, `VISA **1234`, `CARD ...1234`.
  - Rejected: `#1234`, `ORDER **1234`, a bare `1234`, an unmasked 16-digit number, `XXXX12345`.
  - The existing sample still parses.
- [ ] `receipts.test.tsx`:
  - Confirm is disabled with no method.
  - Switching from card to cash hides the brand and last 4 and leaves them out of the update.
  - An invalid last 4 blocks saving.
  - The confirm payload has the method, brand and last 4.
  - The prefill update leaves out the brand and last 4 without a card method and keeps them as a hint, which the review screen shows.
  - The confirmed view shows the payment fields.
- [ ] `archive.test.tsx`:
  - The method, brand and last 4 filters go into the query and the URL.
  - Invalid URL values are ignored.
  - An invalid last 4 shows an error and doesn't search.
- [ ] `npm run typecheck && npm run lint && npm test && npm run build` pass.
- [ ] `npm run test:e2e` passes, or the PR says why it couldn't run.
- [ ] The reviewer and security-reviewer subagents have checked the diff.
- [ ] Nothing new in `console.*` or in error messages carries OCR text, a vendor, an amount or card details.
