# Task: stored receipt photos sized for legibility, and a photo check before confirming

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03, plan in chat, decisions A, B and C as recommended)
**Lane:** web (`web/src/photo/`, `web/src/capture/`, `web/src/receipts/`, `web/e2e/`)
**Risk:** high. It changes the only image of a client's receipt that is ever stored, and how much of the free plan's 1 GB of storage each receipt uses. No auth, RLS, schema, storage policy or dependency changes.

## Goal
Rev. Proc. 97-22 §4.01(3) asks that a stored record let every letter and digit be identified "positively and quickly". Today the stored JPEG is capped at 1600 px on the long side (`web/src/photo/math.ts`), so on a long receipt small digits end up about 7 px tall.

Done means:
1. **Density-based size:** the stored photo is sized so the receipt region comes out at about 8 px per mm. Assuming an 80 mm wide thermal receipt, the region's short side is at least 640 px. The short side is used so a receipt photographed sideways still counts.
2. **The region:** the manual crop if staff cropped, else the auto-detected box. Only the size is judged from it: the stored photo stays the whole photo unless staff crop by hand, as today.
3. **Caps:** the stored image's long side is at most 4000 px, the decoded photo stays within iOS Safari's 4096 x 4096 canvas limit (`MAX_PIXELS`), and nothing is enlarged.
4. **Bucket limit:** every stored file is at most 2 MB (the bucket's `file_size_limit`). Quality drops first (0.8, 0.7, 0.6, 0.5). If that's not enough, the image shrinks in steps of x0.8, never below 1600 px on the long side. Only then is the photo rejected, as today.
5. **Confirm check:** the review screen has a required checkbox, "The photo shows the whole receipt and every number is readable." Confirm stays disabled until it is ticked. It starts unticked on every visit and is not stored.
6. **Size report:** the PR lists the stored size per synthetic receipt before and after.

## Decisions
- **A (owner):** never smaller than today. The long side is max(1600, what the density needs), then capped. A short receipt that fills the frame keeps today's size, so storage grows only where small text needs it.
- **B (owner):** no region known (no manual crop, detection unsure or failed) means the density can't be judged, so the photo is stored at the 4000 px cap, best effort within 2 MB. A manual crop of the whole photo ("Use whole photo") tells nothing about where the receipt is either, so it counts as no region.
- **C (owner):** the 4000 px cap stays. A receipt longer than about 500 mm (4000 / 8) gets less than 8 px per mm: an 80 x 600 mm receipt gets about 6.7. The confirm checkbox covers that case.
- The checkbox is UI only. Recording it would change the pilot contract and the api lane, so that is proposed separately if the owner wants it.

## Context
- `web/src/photo/math.ts`: `MAX_SIDE` (1600), `fitSize`, `cropToRect`, `MAX_PIXELS`, `decodeSize`. The new pure `storedLongSide` lives here.
- `web/src/photo/process.ts`: `processPhoto`, the stored photo: decode, crop, grayscale with contrast, JPEG, strip metadata, size ladder.
- `web/src/photo/ocrImage.ts`: the OCR copy calls `decodeSize(…, Infinity)`. Behavior unchanged.
- `web/src/photo/autoCrop.ts`: `findReceipt`, which gives the detected box (`readArea`). Unchanged.
- `web/src/capture/CapturePage.tsx`: calls `process` and `ocr`. It now passes the region to `process`.
- `web/src/receipts/ReceiptPage.tsx`: `DraftForm`, which holds the Confirm button.
- `web/e2e/large-photo.spec.ts`, `web/e2e/auto-crop.spec.ts`: assert today's 1600 px sizes, updated here. `web/e2e/support.ts`: synthetic image helpers.
- [Pilot contract](2026-11-29-pilot-contracts.md) (owner-only): bucket `file_size_limit = 2097152`, "Processed images are about 100–300 KB". That line needs new numbers; proposed in the PR.
- Earlier specs: [auto-crop](2026-12-02-web-auto-crop.md), [safari-photo-strip](2026-12-01-safari-photo-strip.md).

## Out of scope
- `web/src/ocr/` and the OCR copy's size.
- The bucket limit, migrations, the contract, `docs/STATUS.md` and the journal (proposed in the PR).
- Recording the checkbox in the database.
- Telling the receipt's real width (it is assumed to be 80 mm). A wider document (a letter-size invoice) gets less than 8 px per mm, still never less than today.

## Verification
- [x] Unit, `storedLongSide`: a long receipt region asks for 640 px on its short side; a short frame-filling receipt gets the 1600 floor; a region that would need more than 4000 gets 4000; no region and a whole-photo region get 4000; a sideways receipt uses its short side. Evidence: the `storedLongSide` block in `photo.test.ts` passes (6 tests). With the floor removed, the two floor tests fail.
- [x] Unit, `decodeSize` with that long side: never enlarges a small photo; stays within `MAX_PIXELS` for any size and crop; with a manual crop the stored long side is judged on the crop. Evidence: the `stored photo size` block passes (7 tests, including 6 sizes x 3 crops x 4 regions).
- [x] Unit, review screen: Confirm is disabled until a payment method is chosen **and** the photo check is ticked; the checkbox starts unticked; the existing confirm tests pass after ticking it. Evidence: `Confirm is disabled until the photo check is ticked, which starts unticked` and `the photo check is not saved with the receipt` pass; the missing-photo test checks that the box is absent. With the check removed from the button, the first test fails. Screenshot: the review step of `no-other-origin.spec.ts` (`3-review.png`).
- [x] Unit, capture: `process` gets the manual crop as both crop and region; with only a detected box it gets the whole photo as crop and the box as region; with neither it gets no region. Evidence: the `capture page` block passes with the region asserted in 6 tests.
- [x] e2e (Chromium, WebKit, iPhone), synthetic photos built in the browser: short, long 12 MP, long 48 MP and narrow 48 MP receipts. Each is ≤ 2 MB with no Exif; the floor case is 1600 px; the density cases have 640 ± 3 px across the reading area; the narrow case is at the cap in Chromium (shrunk to 3200 in WebKit by the 2 MB limit). Evidence: `legibility.spec.ts` passes in all three projects.
- [x] Edge case (e2e): a photo of noise with no region found, too large at quality 0.5 at 4000 px, is stored shrunk (long side between 1600 and 4000) within 2 MB, not rejected. Evidence: 1920 x 2560 in Chromium, 1536 x 2048 in WebKit.
- [x] Edge case (e2e): a photo that never fits 2 MB (each encode padded by 3 MB in the test) is rejected with "too large even after shrinking", after exactly the cap, then x0.8 steps down to 1600 (4000, 3200, 2560, 2048, 1638, 1600), each at qualities 0.8, 0.7, 0.6, 0.5; nothing is uploaded and no row is written. Evidence: the `rejected, after every step` test in `legibility.spec.ts` passes in all three projects (reviewer, 2026-12-03).
- [x] Must not change: `large-photo.spec.ts` still checks the upright decode paths (resize, wrong-size, reject), the OCR copy's size, no Exif, and one upload; `exif.spec.ts`, `crop.spec.ts`, `auto-crop.spec.ts` and `heic.spec.ts` pass. Evidence: the full e2e run, 68 passed, 25 skipped (the existing browser-only skips).
- [x] `npm run typecheck && npm run lint && npm test && npm run build` and `npm run test:e2e` pass locally. Evidence: all clean; unit tests 397 passed; e2e 68 passed, 25 skipped. CI still to run on the PR.
- [x] The size report (before on `main` at 8b68965, after on this branch, the same synthetic photos) is in the PR.

## Known limits
- The detected box includes a 2% margin on each side, so the paper itself gets about 7 px per mm when the box gets 640 px. A follow-up could judge density on the box without its margin.
- The whole photo is stored, so the background takes most of the bytes on a small-in-frame receipt.
- Peak canvas memory per photo is about twice what it was (a 4000 x 3000 working canvas beside the decoded photo). Playwright's WebKit doesn't enforce iOS memory limits, so a batch of 48 MP photos on a real iPhone is still to be checked. If the limit is hit, the photo is rejected (fails closed).
- The stored photo is the whole frame at higher resolution, so anything else in it is more readable too. The help page now says to keep cards and other papers out of the photo (security reviewer, 2026-12-03).
- WebKit's JPEG encoder writes about twice Chromium's bytes for the same image, so on iPhones the 2 MB limit binds sooner and may shrink a capped photo.

## Open questions
None.
