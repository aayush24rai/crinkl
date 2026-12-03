# Task: store the photo cropped to the detected receipt

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03, plan in chat, decisions 1, 2 and 3 as recommended)
**Lane:** web (`web/src/photo/`, `web/src/capture/`, `web/src/help/`, `web/src/receipts/receipts.test.tsx`, `web/e2e/`)
**Risk:** high. It changes the only image of a client's receipt that is ever stored: a bad crop loses part of the record for good. No auth, RLS, schema, storage policy or dependency changes.

## Goal
Owner decision 2026-12-03, reversing 2026-12-02 ([auto-crop](2026-12-02-web-auto-crop.md)): now that the confirm check from [legibility](2026-12-03-web-legibility.md) ("The photo shows the whole receipt and every number is readable") lets staff catch a bad crop, the stored photo is cropped to the auto-detected receipt plus a safety margin, not kept whole.

Done means:
1. **Stored crop:** with no manual crop and a detected receipt, the stored photo is the receipt's box plus a 4% margin (of the photo's width or height) on each side, clamped to the photo. A manual crop still wins. When detection finds nothing, the whole photo is stored, as today.
2. **Density on the paper:** the 8 px/mm target (640 px across the receipt's short side) is measured on the detected paper box without any margin, so the paper itself gets the full target. With a manual crop, the crop is the region, as today. With no region, the 4000 px cap, as today.
3. **OCR unchanged:** OCR reads the paper box plus 2%, exactly the area it read before, or the manual crop, or the whole photo.
4. **Shown before upload:** the card outline is the area that will be stored. The card says "Only the outlined part is kept." when a receipt was found, and "Receipt not found: the whole photo is kept." when not. The page hint and the help page say the same.
5. **Crop screen:** opens at the manual crop, else the stored crop, else the whole photo. "Use whole photo" still clears it.
6. **Size report:** the PR lists stored size per synthetic receipt before and after, in Chromium and WebKit, and receipts per GB.

## Decisions
- **1 (owner):** the stored margin is 4% of the photo on each side, twice the OCR margin. Detection runs on a 256 px copy (1 px is about 0.4% of the photo), and a faded or torn thermal edge can fall below the threshold.
- **2 (owner):** the 1600 px floor stays for a cropped photo (Decision A of the legibility spec). A short receipt (about 100 mm or less) is stored above 8 px/mm.
- **3 (owner):** the crop screen opens at the stored crop, so staff adjust the outline rather than start from the whole photo. Pressing Done turns it into a manual crop; the density is then judged on that crop (margin included), as for any manual crop.
- Agent default (reviewer, 2026-12-03): `decodeSize` now steps the scale up by quarter pixels when `maxSide` sets the size, so the cropped part isn't 1 px short (1599) of the floor from rounding each crop edge on its own. Before this, only a manual crop could hit that.
- Agent default: `detectReceipt` returns the paper's box without margin; a pure `addMargin` in `math.ts` adds the 2% (OCR) or 4% (stored) margin. One pure helper, `photoAreas`, gives the stored crop, density region and OCR area, so the three rules are tested in one place.

## Context
- `web/src/photo/detect.ts`: `detectReceipt`, which added the 2% margin itself. Now returns the paper box only.
- `web/src/photo/math.ts`: `CropBox`, `FULL_CROP`, `storedLongSide`, `decodeSize`. New: `addMargin`, `photoAreas`, `OCR_MARGIN`, `STORED_MARGIN`.
- `web/src/photo/autoCrop.ts`: `findReceipt`, the canvas wrapper. Unchanged; it now passes on the paper box.
- `web/src/photo/process.ts`: `processPhoto(file, crop, region)`. Unchanged; it gets the new crop and region.
- `web/src/capture/CapturePage.tsx`: items hold `paper` (was `readArea`); calls `photoAreas`; the outline, wording and crop screen start.
- `web/src/capture/CropView.tsx`: `cropBoxStyle`. Unchanged.
- `web/src/help/HelpPage.tsx`: "The whole photo is kept" changes.
- `web/e2e/auto-crop.spec.ts`, `web/e2e/legibility.spec.ts`: assert the whole-photo upload and density on the box; updated here. `web/e2e/support.ts`: helpers.
- [Pilot contract](2026-11-29-pilot-contracts.md) (owner-only): the processed-image size line; new numbers proposed in the PR.

## Out of scope
- `web/src/ocr/` and the OCR copy (same area as before, so the OCR benchmark is not needed).
- The detection thresholds, the 1600 / 4000 px limits, the 2 MB ladder.
- Owner-only files, `docs/STATUS.md`, the journal and the contract (proposed in the PR).

## Verification
- [x] Unit, `addMargin`: adds the margin on each side and clamps at the photo's edges. `photoAreas`: a manual crop is crop, region and OCR area; a paper box gives crop = paper + 4%, region = paper, OCR = paper + 2%; no paper gives the whole photo, no region and OCR on the whole photo; a whole-photo manual crop ("Use whole photo") is crop and OCR area, and `storedLongSide` treats it as no region. Mutation check: using the margined box as the region fails a test. Evidence: the `addMargin` (2) and `photoAreas` (5) blocks in `photo.test.ts` pass; with the region set to paper + 4%, 3 tests fail (2 in `photoAreas`, 1 in `capture page`).
- [x] Unit, `decodeSize`: when the target sets the size, the cropped part is never 1 px short of it (sweep of 4 photo sizes x 40 crops x 3 targets, plus the e2e floor crop). Evidence: `a cropped part is never 1 px short…` passes; with the step-up loop turned off it fails.
- [x] Unit, `detect.test.ts`: the found cases expect the paper box without margin; the unsure cases still return `null`. Evidence: `detect.test.ts` passes unchanged apart from the expected box (no margin) and the edge test's name.
- [x] Unit, capture page: with a detected box, `process` gets paper + 4% as crop and the paper as region, `ocr` gets paper + 2%; the outline is at paper + 4% and the card says "Only the outlined part is kept."; nothing found gives the whole photo to both and "Receipt not found: the whole photo is kept."; a manual crop goes to both and replaces the outline; "Use whole photo" says "The whole photo is kept."; the crop screen opens at the manual crop, else the stored crop, else the whole photo. Evidence: the `capture page` block in `receipts.test.tsx` passes. Mutation check: opening Crop at the detected area even after a manual crop fails `a dragged crop goes to both…`.
- [x] e2e (Chromium, WebKit, iPhone), `auto-crop.spec.ts`: the upload has the shape and size of the receipt plus 4%, not the whole photo; the OCR copy is still the receipt plus about 2%. Evidence: passes in all three projects (upload within 20 px of 696 x 1328, not 1200 x 1600). Screenshot `kept-area.png` (WebKit, not committed), checked by eye: the outline sits just outside the receipt.
- [x] e2e, `legibility.spec.ts`: each case is ≤ 2 MB with no Exif and has the stored crop's aspect, and the receipt as drawn lies inside the kept area; 640 ± 3 px across the detected paper in the density cases; the floor case is 1600 px; the narrow case is cropped and at the 4000 px cap in Chromium and WebKit. Evidence: passes in all three projects. The density cases log 7.9 px/mm on the paper as drawn (7.0 before).
- [x] Edge case (e2e): a receipt touching the photo's edge is stored with the margin clamped (the crop stays inside the photo) and is not rejected. Evidence: `a receipt touching the photo's left edge…` passes in all three projects (outline left 0%, 703 x 1865).
- [x] Edge case (e2e): a photo of noise (no receipt found) is still stored whole, shrunk to fit 2 MB, and the card says "Receipt not found: the whole photo is kept." Evidence: passes; 1920 x 2560 in Chromium and 1536 x 2048 in WebKit, the same as before.
- [x] Must not change: `crop.spec.ts` (a manual crop crops the upload), `large-photo.spec.ts`, `exif.spec.ts`, `heic.spec.ts`, `no-other-origin.spec.ts` pass. Evidence: the full e2e run, 76 passed, 29 skipped (the existing browser-only skips; this diff adds none).
- [x] `npm run typecheck && npm run lint && npm test && npm run build` and `npm run test:e2e` pass locally. Evidence: the chain exits 0, 415 unit tests pass, `✓ built`; e2e 76 passed, 29 skipped. CI still to run on the PR.
- [x] The size report (before on `main` at 0ab22ea, after on this branch, same synthetic photos, Chromium and WebKit, with receipts per GB) is in the PR. Evidence: the "Stored size per receipt" and "Receipts per GB" tables in #38.
- [x] Nothing new logs receipt data: the only new `console.log` lines are size-only lines in e2e specs. Evidence: `git diff -- web/src | grep console` finds nothing; the one new `console.log` is in `legibility.spec.ts` (size and bytes).
- [x] The reviewer and security-reviewer subagents have checked the diff; every finding is fixed or listed under Known limits. Evidence: security reviewer: pass, no findings. Reviewer (changes needed): should-fix 1 (floor at 1599) is fixed in `decodeSize` with a test and the strict e2e check restored; should-fix 2 (crop-screen starts untested) has tests; nits fixed (the "Use whole photo" wording, the header comment) or recorded below (Decision 3's density drop) or proposed in the PR (stale owner-only docs). A scoped re-review approved the code fixes; its two spec nits and one comment nit are applied.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- A bad detection now crops the stored record. A wide fold or a bright background touching the receipt can cut off an end or give a box that is too big. The outline before upload and the confirm check after are the safeguards; a cut-off draft must be deleted and the photo taken again.
- A tilted receipt is stored with background in its corners (the box stays upright).
- Two receipts in one photo: only the larger is stored.
- Opening Crop and pressing Done without moving anything turns the kept area into a manual crop, so the density is judged on the margined box: the "long, 12 MP" case drops from 640 to about 505 px across the paper (about 6.3 px/mm). Decision 3 accepts this (reviewer, 2026-12-03).
- Detection can place the box's edge inside the paper: in the narrow 48 MP case WebKit's box was about 1% of the photo inside each side (Chromium about 0.1%), so the 4% margin had about 3% left. The e2e check that the drawn receipt is inside the kept area passes in all three projects, but a real photo with a faded edge may use more of it.
- The e2e density check measures across the paper the app detected (the outline less its margin), not the paper as drawn; the drawn-paper density is logged.

## Open questions
None.
