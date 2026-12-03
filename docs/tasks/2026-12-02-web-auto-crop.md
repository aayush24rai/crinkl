# Task: find the receipt in each photo and read only that area

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02, plan in chat, with the change that the detected box applies only to the OCR copy)
**Lane:** web (`web/src/photo/`, `web/src/capture/`, `web/src/styles.css`, `web/src/receipts/receipts.test.tsx`, `web/e2e/`)
**Risk:** medium. Several files and the capture flow change, and it is in the photo path. The stored photo's path is unchanged: the detected box never reaches `processPhoto`. No auth, RLS, storage or dependency changes.

## Goal
The 2026-12-01 diagnostic ([journal](../journal/2026-12-01.md)) found that an uncropped photo on a busy or patterned background makes OCR read noise. Cropped to the receipt, OCR worked. Staff rarely crop by hand.

Done means:
1. **Detection:** when a photo is added, the app finds the receipt on its own. Receipts are bright paper, so it thresholds a small copy of the photo, takes the largest bright region's bounding box (joined with sizeable pieces right next to it, so a fold doesn't cut it in two), and adds a small margin.
2. **The reading area:** the detected box is used only for the OCR copy. The stored photo stays whole unless staff crop it by hand. A manual crop applies to both the stored photo and the OCR copy, as today, and replaces the reading area.
3. **Shown on the card:** the thumbnail shows the reading area as an outline, and the card says so, so staff can see what will be read.
4. **Fallback:** when detection is unsure (low contrast, region too small, region nearly the whole photo, region too patchy) or fails (for example HEIC in Chrome), the reading area is the whole photo.
5. **Clearing it:** staff open Crop, choose "Use whole photo", then Done. That is a manual crop of the whole photo, so the reading area no longer applies and OCR reads the whole photo.
6. **Limits:** no new dependencies. The detection copy is at most 256 px on the long side, far below the iOS Safari canvas limit, and is freed right away. Photos are checked one at a time. Nothing from detection is uploaded or logged; the raw photo is never uploaded.

## Decisions
- Owner, 2026-12-02: the detected box applies only to the OCR copy. The stored photo stays whole unless staff crop it.
- Agent default, from that decision: the crop screen opens at the current manual crop, or the whole photo if there is none (as today), not at the detected box. So pressing Done without moving anything never crops the stored photo to a guess.
- The cut-offs for "unsure": the light and dark brightness groups differ by less than 40 levels; the region is under 10% of the photo; its box (before the margin) covers over 90% of the photo; or the region fills under 40% of its box. The margin is 2% of the photo's width or height on each side.
- Crop and Remove, and the Upload button, wait while photos are being checked ("Finding the receipt…"). So a late result can't race a manual crop or an upload.
- A check that takes over 10 seconds, fails or throws gives the whole photo, so one stuck photo can't hold up the batch (reviewers, 2026-12-02).
- A thin dark line across the receipt (a fold, a dashed separator) splits the bright region in two. Pieces of at least 2% of the photo whose boxes come within 4 px (in the 256 px copy) of the largest region are joined to it (reviewer, 2026-12-02).
- The 3 x 3 cleanup step (an opening) removes bright lines and specks up to 2 px wide in the 256 px copy, so fine texture can't join the receipt.

## Context
- `web/src/capture/CapturePage.tsx`: the capture screen. Items hold the file, preview URL, crop and status. `CaptureServices` holds the injectable `process` and `ocr`; `detect` joins them.
- `web/src/capture/CropView.tsx`: manual crop screen with "Use whole photo". Its box-to-percent style moves into an exported `cropBoxStyle`, shared with the card outline; behavior unchanged.
- `web/src/photo/math.ts`: pure image math, `CropBox`, `FULL_CROP`, `MAX_PIXELS`, `fitSize`.
- `web/src/photo/canvas.ts`: `loadImage`, `decodeAt` (upright decode at a size), `newCanvas`, `release`.
- `web/src/photo/process.ts`: the stored photo. Unchanged.
- `web/src/photo/ocrImage.ts`, `web/src/ocr/worker.ts`: the OCR copy takes a `CropBox`. Unchanged; it gets the reading area.
- New: `web/src/photo/detect.ts` (pure `detectReceipt(rgba, width, height)`), `web/src/photo/autoCrop.ts` (`findReceipt(file)`, the canvas wrapper), `web/src/photo/detect.test.ts`, `web/e2e/auto-crop.spec.ts`.
- `web/e2e/support.ts`: synthetic image helpers for Playwright.
- [web/CLAUDE.md](../../web/CLAUDE.md): photo, log and test rules.
- The earlier specs: [safari-photo-strip](2026-12-01-safari-photo-strip.md), [web-ocr-quality](2026-12-01-web-ocr-quality.md), [web-ocr-parser-fixes](2026-12-01-web-ocr-parser-fixes.md).

## Out of scope
- `OCR_ADAPTIVE_THRESHOLD`, the parser, `processPhoto`, `prepareOcrImage`.
- Straightening a tilted receipt (the box stays upright).
- Any owner-only file, `docs/STATUS.md` and the journal (proposed at the end).

## Known limits
- A bright background (a white desk) or big bright tiles touching the receipt usually gives "unsure" (whole photo) or a box that is too big. Bright patterns 3 px or wider in the 256 px copy (about 1.2% of the photo's long side) that touch the receipt join it: 3 px stripes give a box the full height of the photo. The unit and e2e patterns are finer than that.
- A sizeable bright object within 4 px (in the 256 px copy) of the receipt is joined to it, so the box grows to cover both.
- Thumbnails now keep the photo's shape (no fixed height, no `object-fit: cover`) so the outline lines up. A very tall photo makes a tall card, and a lazy-loaded card has no height until its image loads.
- The timeout does not stop a stuck decode; it only stops waiting for it. The next photo's check then starts while the stuck decode may still run, so for that moment checks are not one at a time and memory use on a phone can briefly double.
- A fold near one end of the receipt can still cut that end off: the piece past the fold must be at least 2% of the photo to be joined (about 11 rows of a 90 px-wide receipt in the 256 px copy). A dark band wider than about 4 px after cleanup is not bridged either. The outline on the card shows this, and staff can crop.
- A tilted receipt gets an upright box with some background in its corners.
- Two receipts in one photo: only the larger is read.
- Detection decodes each photo once more, small. The wait per photo on a real iPhone is not measured here.

## Verification
- [x] `detect.test.ts`, synthetic RGBA arrays built in the test: a bright rectangle on dark gives its box plus the margin; the same on stripes, a checkerboard and seeded random noise; a receipt with dark text lines gives the whole receipt; a tilted (diamond) receipt gives its bounding box; of two bright regions the larger wins; the margin stays inside the photo at the edges. Evidence: the `detectReceipt finds the receipt` block passes. With the cleanup step turned off, `on stripes` and `on random noise` fail.
- [x] A 1 px and a 3 px dark line across the whole receipt still give the whole receipt; a sizeable bright region 20 px away is not joined. Evidence: the two fold tests and `of two bright regions far apart` pass. With joining turned off, both fold tests fail.
- [x] Edge cases give `null`: an all-bright photo, a small bright patch, low contrast, a background brighter than the receipt, scattered bright speckle, an empty image. Evidence: the `detectReceipt is unsure and returns null` block passes (8 tests).
- [x] Capture component tests: a detected box goes to `ocr` while `process` gets the whole photo; the card shows the reading area; `null` gives the whole photo to both; a dragged manual crop goes to both and replaces the reading area; "Use whole photo" clears it; the crop screen opens at the whole photo; Upload, Crop and Remove wait while checking, one photo at a time; a detection that rejects, throws, or never finishes (timeout) gives the whole photo and the queue goes on. Evidence: the `capture page` block passes (10 tests). Mutation checks: reading the reading area before the manual crop fails the two manual-crop tests; removing the timeout fails the timeout test; removing the throw guard fails the reject and throw tests.
- [x] Must not change: the existing "three photos with no crop" test passes with `process` getting the whole photo. Evidence: passes; it now also checks that `ocr` gets the whole photo when nothing is found.
- [x] `web/e2e/auto-crop.spec.ts`, Chromium and WebKit: a canvas-made photo of a light receipt on a striped background shows the reading area on the card, the uploaded JPEG is the whole photo's size, and the OCR copy is the receipt's size plus margin. Evidence: passes in chromium, webkit and iphone. The upload is 1200 x 1600 and the only PNG (the OCR copy) is within 20 px of 648 x 1264. Screenshot: `web/test-results/.../reading-area.png` (not committed), checked by eye: the outline sits on the receipt.
- [x] Must not change: `web/e2e/crop.spec.ts` (manual crop crops the upload) and the other e2e specs pass. Evidence: passes in all three projects. `large-photo.spec.ts` now expects the 256 x 192 detection bitmap first (100 x 75 in its wrong-size mode); its stored-size and no-Exif checks are unchanged.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0; 205 tests pass; `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: 36 passed, 3 skipped (the Chromium-only HEIC test in webkit and iphone, as before).
- [x] Nothing new logs: `grep -n "console\." web/src/photo/detect.ts web/src/photo/autoCrop.ts web/src/capture/CapturePage.tsx` finds nothing. Evidence: the grep exits 1 (no matches).
- [x] The reviewer and security-reviewer subagents have checked the diff; every finding is fixed or listed under Known limits. Evidence: the security reviewer passed the first diff (low: a stuck check could block uploads, now fixed with the timeout). The reviewer's first round (changes needed): must-fix fold split, should-fix timeout, synchronous throw and a missing dragged-crop test, and 3 nits. All are fixed with tests or recorded under Known limits. A scoped re-review approved the fixes, and its 3 spec nits are applied. The security reviewer did not re-review the fixes; they add no upload, storage, logging or network path.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Open questions
None.
