# Task: Safari rejects every photo ("could not be cleaned up safely")

**Date:** 2026-12-01
**Status:** approved
**Risk:** high. It changes the code that strips metadata from client photos before upload, the guard that backs it up, and CI.

## Goal
In Safari (macOS and iOS), every photo is rejected with "This photo could not be cleaned up safely". Chromium works. The owner confirmed this on Mac Safari and iPhone Safari with a plain JPEG.

Likely cause: WebKit's `canvas.toBlob('image/jpeg')` goes through Apple ImageIO, which writes its own benign APP1 Exif segment. The guard rejects any APP1.

Done means:
- Safari and iPhone users can upload photos.
- Every upload still has no Exif, XMP, GPS or comment.
- An 8064x6048 iPhone-size photo works without any canvas or decoded bitmap above iOS Safari's 16.7 MP limit.
- CI runs Playwright in Chromium and WebKit.
- HEIC (the owner's iPhone photo was HEIC; added to scope 2026-12-01): Safari decodes it and uploads a clean JPEG. Chromium rejects it with "This photo format isn't supported in this browser. Use Safari, or save the photo as JPEG." and writes nothing. The raw file is never uploaded.

## Findings (reproduction, 2026-12-01)
- Confirmed: WebKit's canvas JPEG (Apple ImageIO) writes `APP1 Exif` (76 bytes: ColorSpace and the pixel size only) and `APP13 Photoshop 3.0` (empty IPTC). Chromium writes `APP2 ICC_PROFILE`, which the strip also removes.
- The specs first failed in WebKit for harness reasons, fixed in `web/e2e/` only:
  - WebKit routes the page's `blob:` URLs, so the mock skips non-http(s) URLs.
  - WebKit leaves file parts out of a request's post data, so the mock records uploaded files in the page, through an init script that wraps `fetch`. Where the browser does expose the file part (Chromium), the handler checks that it matches the recorded file.
  - Playwright injects a stylesheet to take any WebKit screenshot, and the strict CSP reports it. The full-flow spec takes its screenshots in Chromium only; without screenshots, WebKit has no CSP violations.
- `createImageBitmap` resize options are honoured, orientation included, in both Playwright WebKit and Chromium. The canvas fallback is exercised by stubbing `createImageBitmap` in a test-only init script. The decoded size is checked through the upload's dimensions plus the `decodeSize` unit tests; no test hook was added to the app.
- Evidence:
  - Before the fix, `exif.spec.ts` and `crop.spec.ts` failed in `webkit` and `iphone`. The page showed `alert: This photo could not be cleaned up safely, so it was not uploaded.`
  - Segments from WebKit's 64x64 canvas JPEG: `FFE0 JFIF | FFE1 len=76 Exif | FFED len=56 Photoshop | FFC0 | FFC4 x4 | FFDB x2 | FFDD | SOS`.
  - Chromium's: `FFE0 JFIF | FFE2 len=472 ICC_PROFILE | FFDB x2 | FFC0 | FFC4 x4 | SOS`.
- Mutation check: with the bitmap size check in `decodeAt` removed, all 6 `wrong-size` tests fail.
- The fallback draws the `<img>` onto one canvas at the decode size (at most 16.7 MP), then crops to the working canvas, rather than in halving steps. Receipts are grayscale and contrast-stretched, so the halving steps would add code without a visible gain.

## Context
- `web/src/photo/process.ts`: `processPhoto`.
  - It decodes the full-resolution bitmap at line 230, draws it to a canvas of at most 1600 px, converts to grayscale, and re-encodes at quality 0.8, then 0.6.
  - The guard runs at line 251 and throws the Safari error at line 252.
- `web/src/photo/jpeg.ts`: `isJpeg`, `hasMetadataSegment` (APP1 only, fails closed) and `isCleanJpeg`. The strip goes here.
- `web/src/photo/math.ts`: `fitSize`, `MAX_SIDE = 1600`, `cropToRect`. Reuse these for the resize-on-decode math.
- `web/src/photo/photo.test.ts`: Vitest unit tests (jsdom). The synthetic header byte arrays (`SOI`, `APP0_JFIF`, `APP1_EXIF`, `SOS`) are already there to reuse.
- `web/src/capture/CapturePage.tsx` calls `processPhoto`. `CropView.tsx` shows the photo in an `<img>`; the crop is stored as fractions.
- `web/e2e/exif.spec.ts`: checks that EXIF and GPS are stripped (uses a canary) and that an unreadable photo is rejected.
- `web/e2e/crop.spec.ts`: checks the size of a cropped upload.
- `web/e2e/no-other-origin.spec.ts`: the full flow, checking that no other origin is requested.
- `web/e2e/support.ts`: `syntheticReceiptJpeg` (900x1200 in-page canvas), `withExif`, `mockSupabase`, `jpegFromMultipart`.
- `web/playwright.config.ts` (**owner-only, named by this task**): currently a Chromium project only.
- `.github/workflows/ci.yml` (**owner-only, named by this task**): the `web` job runs typecheck, lint, test and build, with no Playwright.
- `web/CLAUDE.md` (Photos rule) and the pilot contract at `docs/tasks/2026-11-29-pilot-contracts.md`, lines 100 and 114: re-encode, strip EXIF and GPS, reject on failure, never upload the raw photo. ADR 0015.
- Constraints:
  - No new dependencies.
  - No images committed; fixtures are generated in tests.
  - No receipt data in logs.
  - Playwright browsers are a tool download (`npx playwright install webkit`), not a package change.
  - Linux WebKit in CI does not use Apple ImageIO, so only the unit test proves the Safari-style case on every platform.

## Plan
1. **Reproduce.** Add the `webkit` (Desktop Safari) and `iphone` (`devices['iPhone 15']`) projects to `web/playwright.config.ts`. Run the photo specs in WebKit on this Mac:
   ```sh
   VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npx playwright test --project=webkit --project=iphone
   ```
   They should fail with the "cleaned up safely" alert.
   - Dump the marker list of the re-encoded bytes (from the failed upload path or a page.evaluate) to confirm there is an APP1 Exif.
   - If the cause is different (for example `imageOrientation` or a `toBlob` quirk), fix the real cause and update this spec.
2. **Strip, then guard** (`jpeg.ts`):
   - `stripMetadata(bytes): Uint8Array | null` walks the segments from SOI to SOS. It drops APP1–APP15 (0xE1–0xEF) and COM (0xFE), and keeps APP0, DQT, SOFn, DHT, DRI and the rest, then copies SOS and everything after it unchanged. It returns `null` if the walk goes off track (fails closed).
   - Strict guard (`isCleanJpeg`): it is a JPEG, the walk reaches SOS cleanly, there is no APP1–APP15 and no COM before SOS, and the header bytes before SOS contain no `Exif\0\0`. Bytes after SOS are not checked, so the existing test that allows Exif-looking bytes inside the image data stays as it is.
   - `processPhoto`: re-encode, then strip. If the strip returns `null`, reject. Run the guard on the stripped bytes; if it fails, reject with the same message as today. The size check uses the stripped size. Upload `new Blob([stripped], { type: 'image/jpeg' })`.
3. **Large photos** (`process.ts`):
   - Get the upright size from an `<img>` loaded from an object URL (`decode()`, then `naturalWidth` and `naturalHeight`). Revoke the URL when done.
   - Compute the decode scale `s = min(1, 1600 / max(crop width px, crop height px))`, then cap it so that `w*s * h*s ≤ 16,777,216`.
   - Call `createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth, resizeHeight, resizeQuality: 'high' })`. Apply `cropToRect` on the decoded bitmap.
   - **Check that the resize took effect** by comparing `bitmap.width` and `bitmap.height` to the requested size. If the decode fails or the bitmap comes back at another size, close the bitmap and fall back: draw the `<img>` onto one canvas at the decode size (never over 16.7 MP), then crop from it to the ≤1600 px working canvas. Release every bitmap and canvas once it has been used (iOS Safari caps total canvas memory).
   - Put the scale and step math in `math.ts` as pure functions with unit tests.
   - Any failure rejects the photo. The raw file is never uploaded.
4. **Tests.**
   - Unit (`photo.test.ts`):
     - A Safari-style JPEG (SOI, APP0, a benign APP1 Exif in the style ImageIO writes, the rest of the header, SOS, data) goes through the strip and comes out clean.
     - The output matches the input with the APP1 removed, and the bytes from SOS on are unchanged.
     - The strip also drops APP2 (ICC), APP13 and COM.
     - A broken walk returns `null`.
     - The strict guard rejects APP2 and COM.
     - Decode-scale math tests.
   - e2e: generate an 8064x6048 synthetic JPEG in the page (extend `syntheticReceiptJpeg` with a size parameter and return it as base64, not a number array). Add a spec that uploads it in the `webkit` and `iphone` projects and asserts:
     - it uploads,
     - the upload's long side is 1600,
     - there is no Exif.

     The spec also records the decoded bitmap size: expose it through a test-only `data-` attribute or assert on the upload's dimensions. Pick the least invasive option and say which.
5. **CI** (`ci.yml`, `web` job). After the build, add `npx playwright install --with-deps chromium webkit`, then `npm run test:e2e` with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co` and `VITE_SUPABASE_ANON_KEY=e2e-anon`. On failure, upload the test results as an artifact using the SHA-pinned `actions/upload-artifact`, matching how the other actions are pinned.
6. Run `/simplify`, then the `reviewer` and `security-reviewer` agents **once, after all edits**. Then propose the STATUS.md and `docs/journal/2026-12-01.md` updates.

## Out of scope
- OCR, crop UI behaviour, the upload or RLS flow, the bucket size limit, `MAX_SIDE` and `QUALITIES`.
- Any `package.json` or lockfile change.
- Any other owner-only file besides the two named above.

## Verification
- [x] **Repro:** before the fix, `npx playwright test --project=webkit --project=iphone e2e/exif.spec.ts e2e/crop.spec.ts` fails with "could not be cleaned up safely". Paste the output, plus the marker dump showing an APP1 `Exif` in WebKit's re-encoded JPEG. If the cause is different, record the real one here.
- [x] `cd web && npm run typecheck && npm run lint && npm test && npm run build` passes.
- [x] Unit: the Safari-style JPEG with a benign APP1 Exif comes out of `stripMetadata` with no APP1, passes `isCleanJpeg`, and keeps the bytes from SOS on byte-for-byte.
- [x] Unit, edge case: a JPEG whose APP0 length points at a non-marker byte, hiding an APP1, makes the strip return `null` and the guard return `false`. Truncated data does the same.
- [x] Unit, edge case: APP2, APP13 and COM are stripped, and the guard rejects each of them if left in.
- [x] e2e: with the fix, `exif.spec.ts`, `crop.spec.ts` and `no-other-origin.spec.ts` pass in the `chromium`, `webkit` and `iphone` projects (all of `npm run test:e2e`).
- [x] e2e: the 8064x6048 spec passes in `webkit` and `iphone`. The upload's long side is 1600, it has no `Exif\0\0`, and the decoded bitmap was at or under 16.7 MP (evidence: the asserted upload size, plus the bitmap sizes the app got back, recorded by a test-only `createImageBitmap` wrapper in three modes: resize honoured, wrong size, and rejected).
- [x] HEIC, WebKit: in the `webkit` and `iphone` projects, `e2e/heic.spec.ts` makes a HEIC at runtime with `/usr/bin/sips` in the test's output folder, and asserts that it uploads as a 900x1200 JPEG with no `Exif\0\0` and no `ftyp` in the request. It skips where sips is missing (Linux CI). No image file is committed.
- [x] HEIC, Chromium: the same spec in `chromium` (a sips HEIC, or a minimal HEIF `ftyp` header without sips) shows "This photo format isn't supported in this browser. Use Safari, or save the photo as JPEG." with `writes` and `uploads` both empty.
- [x] Unit, edge case (hardening the owner approved 2026-12-01, from the security review): a marker without a length (TEM, RST0–7, SOI, EOI) before SOS makes the strip return `null` and the guard return `false`.
- [x] Unit: `isHeif` recognises the HEIF brands and rejects MP4, JPEG, garbage and empty bytes.
- [x] e2e: the large and rotated (EXIF orientation 6) photo specs pass through both the resize path and the canvas fallback.
- [x] Browser (evidence: the `iphone` and `webkit` e2e screenshots `large-photo.png` under `web/test-results/`, showing "Uploaded" for the 8064x6048 photo; the Playwright MCP was not used; the owner still re-checks on a real iPhone after merge): in the Playwright MCP's WebKit session, or on Mac Safari, upload a plain JPEG against `npm run preview` with the mock, and save a screenshot of "Uploaded". Note: the MCP may only drive Chromium; if so, the e2e screenshots from `testInfo.outputPath` in the webkit project are the evidence, and the owner re-checks on a real iPhone after merge.
- [x] Must not change:
  - An unreadable file (`photo.heic` spec) is still rejected with "can't be read" and nothing is written.
  - The EXIF/GPS canary photo still uploads with no Exif and no canary in Chromium.
  - The 900x1200 crop to about 450x600 is unchanged.
- [x] Must not change: no code path uploads the original `File`. Check with `grep -n "upload" web/src/capture/CapturePage.tsx`, which must show only the processed blob.
- [x] CI: the PR's `web` job runs Playwright in Chromium and WebKit and is green. Run 46775646531, job `web` (https://github.com/aayush24rai/crinkl/actions/runs/46775646531/job/143100283997): `npx playwright install --with-deps chromium webkit`, then "Playwright (chromium, webkit, iphone)": 31 passed, 5 skipped.
- [x] `lane-scope` passes (https://github.com/aayush24rai/crinkl/actions/runs/46775646531/job/143100284055) and the diff touches only `web/src/photo/*`, `web/e2e/*`, `web/playwright.config.ts`, `.github/workflows/ci.yml` and this spec, plus the owner's `docs/STATUS.md` and `docs/journal/2026-12-01.md` updates (`gh pr view 12 --json files`).

## Open questions
None. Decided with the owner on 2026-12-01:
- strict segment-walk guard;
- resize-on-decode, with a verified fallback to one canvas of at most 16.7 MP (one step rather than halving steps; see Findings);
- owner branch, not a lane session.
