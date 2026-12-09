# Task: smaller stored receipt photos, about 100–150 KB, still readable

**Date:** 2026-12-08
**Status:** draft (proposed with [ADR 0020](../decisions/0020-receipt-photos-r2.md); needs the owner's answers to the open questions)
**Risk:** medium. It changes what is kept as the record (Rev. Proc. 97-22 §4.01(3) legibility). It touches no auth, RLS or storage access, and is easy to revert, but photos stored while it's live can't be made sharper later.

## Goal
Today a stored photo averages about 784 KB in WebKit (the firm uses iPhones) and 332 KB in Chromium, on #38's synthetic photos ([journal](../journal/2026-12-03.md)). At 20,000 receipts a year that's up to about 15.7 GB a year, which uses up R2's free 10 GB within the first year ([ADR 0020](../decisions/0020-receipt-photos-r2.md) decision 8).

Done means:
- **Hard checks:** every digit on the synthetic receipts, including a new line of small print, is still read correctly from the **stored** JPEG, and the owner's visual check of the smallest print passes.
- **Size target:** the WebKit **average** stored size (storage cost follows the average, and the baseline is an average) falls to about 100–150 KB. The synthetic photos are noisy on purpose, so this number is reported, not gated. Don't lower density further just to hit it on synthetic photos. The owner's measurement on real photos decides whether the target is met.

## Context
- `web/src/photo/math.ts:105-124`: the sizing.
  - `RECEIPT_SIDE = 640` (8 px/mm across an assumed 80 mm receipt).
  - `MIN_STORED_SIDE = 1600`, a floor on the long side.
  - `MAX_STORED_SIDE = 4000`, which is also used whenever no receipt is found or the region is the whole photo (`storedLongSide`).
- `web/src/photo/process.ts:9-11, 43-80`: grayscale with contrast, then JPEG at `QUALITIES = [0.8, 0.7, 0.6, 0.5]`, then shrinking by 0.8 down to the floor, within the 2 MB limit.
- `web/e2e/legibility.spec.ts`: the synthetic photos. They're generated in the browser, with noise "so JPEG sizes are not flattering", and nothing is committed. They cover short, long 12 MP, long 48 MP and narrow 48 MP receipts, plus noise only. The test asserts 640 ± 3 px across the reading area.
- Specs:
  - [legibility (#35)](2026-12-03-web-legibility.md): why 8 px/mm, and the photo check before Confirm;
  - [crop-stored (#38)](2026-12-03-web-crop-stored.md): the box plus 4%, and the size table.
- Earlier owner decisions this task must not reverse on its own:
  - the 8 px/mm density (`RECEIPT_SIDE = 640`; [pilot contract](2026-11-29-pilot-contracts.md), owner-only);
  - the 1600 floor and the 4000 cap (#35, choices A and C; #38, decision 2);
  - the stored photo is the detected box plus 4% (#38).
- OCR reads its own full-resolution copy in memory (#18), so smaller stored photos don't change OCR prefill.
- [ADR 0020](../decisions/0020-receipt-photos-r2.md): why this matters now.

## Design (levers, measured in this order)
1. **Starting JPEG quality:** try 0.7 or 0.6 first, instead of 0.8. Grayscale, high-contrast text holds up well at lower quality.
2. **Density** (owner decision, Q3): `RECEIPT_SIDE` 640 → 480 (6 px/mm). Small receipt print is about 2 mm tall, so that's about 12 px per digit.
3. **The floor** (owner decision, Q1): 1600 makes a short receipt bigger than its density needs. Lowering it to, say, 1200 lets density decide.
4. **The whole-photo cap** (owner decision, Q2): when no receipt is found, the photo is stored at up to 4000 px. A lower cap there, say 2400, would cut the biggest files.

Report a table for each step, in Chromium and WebKit: each synthetic case's stored size, pixel size and px/mm, and the average and median. Keep the first combination that meets the goal. Don't apply levers that aren't needed.

**Readability checks:**
- Add a line of small print (2 mm digits) to the synthetic receipts.
- Run the real PP-OCR worker on the stored JPEG in a test (not the mocked worker), and require every line's code to be read exactly, at the old settings and the new ones.
- Save screenshots of the smallest print at 100% from both settings for the owner's visual check.

If 640, 1600 or 4000 change, the owner amends the pilot contract (owner-only) in the same release. Measuring real photos is the owner's job, on the owner's own receipts only, outside the repo: counts and sizes go in the journal, never images.

## Out of scope
- New dependencies or encoders (WebP, AVIF, mozjpeg in wasm). Propose them instead.
- The upload path, storage, the 2 MB limit, the crop margins, detection, OCR and its cut-offs.
- Re-encoding photos already stored.
- Any change to density, the floor or the whole-photo cap without the owner's answer to Q3, Q1 or Q2.
- The pilot contract, which is owner-only.

## Verification
- [ ] Before and after tables, Chromium and WebKit, in the PR, with each case, the average and the median. The WebKit average is reported against the 100–150 KB target (not gated).
- [ ] Every synthetic line, including the 2 mm line, is read exactly by the real OCR worker from the stored JPEG, in Chromium and WebKit. The test name and its output go in the PR.
- [ ] The owner has looked at the small-print screenshots (paths in the PR) and accepted them.
- [ ] The owner's measurement on their own real receipts (sizes and counts only, in the journal) shows the average size after the change.
- [ ] Edge case: a photo of noise only is still stored whole and fits 2 MB, at the cap Q2 sets.
- [ ] Edge case: a photo that never fits 2 MB is still rejected with "too large even after shrinking", with the step list updated for any changed floor or qualities.
- [ ] Must not change: no Exif in the stored file; a manual crop wins over detection; the 4% margin. `legibility.spec.ts` and the crop-stored tests pass, with only the density, floor or quality numbers changed.
- [ ] `npm run typecheck && npm run lint && npm test && npm run build` and `npm run test:e2e` pass.

## Open questions
- **Q1, the 1600 floor:** lower it if density alone doesn't reach the goal? Default: yes, to 1200, only if steps 1 and 2 aren't enough.
- **Q2, the whole-photo cap:** lower 4000 for photos with no detected receipt? Default: yes, to 2400.
- **Q3, density:** is 6 px/mm (about 12 px for a 2 mm digit) acceptable if OCR and the visual check pass? Default: yes.
