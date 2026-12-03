# Task: switch receipt OCR from Tesseract.js to PaddleOCR (PP-OCRv5 mobile on onnxruntime-web)

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02)
**Session:** owner session in the main checkout, branch `owner/paddle-ocr`, branched from `origin/main` after #23 (auto-crop) merges. A crinkl-bot PR can't hold the owner-only files below, because lane-scope rejects them.
**Risk:** high. It adds a runtime dependency and ~12 MiB of committed model binaries, and changes code that handles client receipt images in the browser. It touches the security headers file and the agent rules (`web/CLAUDE.md`). It can be reverted in one revert.

## Goal
Staff get better OCR prefill. In the 2026-12-02 spike, on one of the owner's receipts, PP-OCRv5 read 6 of 6 fields and the current Tesseract pipeline read 1 of 6. The six fields are vendor, date, total, payment method, card brand and last 4.

Done means all of the following:
- Receipt OCR runs PaddleOCR in the browser: onnxruntime-web 1.31.1 with the official PaddlePaddle PP-OCRv5 mobile detection model and English recognition model.
- The models are self-hosted, checked by SHA-256, and cached for a year.
- Tesseract is gone from code, dependencies and the current docs.
- The "Check this" cut-offs are recalibrated on PP-OCR scores.
- Nothing leaves the device for OCR, as before (ADR 0012, ADR 0015).

"Keep Tesseract removable but don't keep both" means:
- The engine stays behind the existing `readReceipt(file, crop): Promise<OcrResult>` and `stopOcr()` interface in `web/src/ocr/worker.ts`.
- `CapturePage` and the receipts code don't change.
- There's no runtime switch and no second engine. Going back to Tesseract means reverting this PR.

## Owner decisions (2026-12-02)
- **Runtime:** `onnxruntime-web` 1.31.1, exact, MIT, Microsoft. It was published 2026-10-26; install with `--before=2026-11-18`.
- **No wrapper packages:** no `@gutenye/*`, `paddleocr-browser`, `esearch-ocr`, `ppu-paddle-ocr` or OpenCV.
- **Models:** the official Apache-2.0 files from Hugging Face, `PaddlePaddle/PP-OCRv5_mobile_det_onnx` and `PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx`, as `inference.onnx` plus `inference.yml`.
  - Upstream SHA-256: detection `a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d`, recognition `b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f`.
  - Pin the Hugging Face commit revision in the README.
- **Models are committed**, not fetched at build time:
  - `web/public/models/`, with the first 12 hex characters of each file's SHA-256 in its name.
  - `SHA256SUMS`.
  - The Apache-2.0 `LICENSE`.
  - A `README.md` with the source URLs, revision, upstream hashes, retrieval date and how to update.
  - Builds and CI need no network for the models.
- **Colour input:** the OCR copy goes to PP-OCR in colour, with no black-and-white step.
  - Detection runs at the official `resize_long: 960`, with both sides rounded to multiples of 32.
  - Recognition crops come from the full-resolution colour copy, which stays capped at `MAX_PIXELS`, as the spike and the official pipeline do.
- **Official detection post-processing (DBPostProcess):**
  - bitmap at `> 0.3`
  - outline tracing (Suzuki–Abe border following, like `cv2.findContours` with `RETR_LIST`)
  - `max_candidates` 1000
  - minimum-area rectangle (convex hull plus rotating calipers)
  - min side < 3 dropped
  - `box_score_fast`: the mean probability inside the rectangle polygon, with `box_thresh` 0.6
  - unclip ratio 1.5 with distance `area × 1.5 / perimeter`. For a rectangle, offsetting and taking the minimum rectangle again equals growing each side by that distance, so no Clipper library is needed.
  - min side < 5 after unclip dropped
  - scale to the source and clip to its bounds
  - corners ordered the official way
- **Official crop and recognition:**
  - Rotated crop (`get_rotate_crop_image`), rotated 90° when height/width ≥ 1.5.
  - Recognition height 48 with official batching: 6 per batch, sorted by aspect ratio, padded to the batch's widest ratio, at least 320/48.
  - Normalize to `(x/255 − 0.5)/0.5` in BGR order.
  - CTC greedy decode: blank at index 0, the dictionary, then a space. The model must output dictionary length + 2 classes, or it throws.
- **Confidence:** each word gets its box's recognition score × 100, PP-OCR's own score.
  - `DROP_BELOW` and `CHECK_BELOW` in `web/src/ocr/parse.ts` are recalibrated on the local benchmark (rule under Verification).
  - The parser's other rules stay.
- **Cache header:** a `/models/*` rule in `web/public/_headers` with `Cache-Control: public, max-age=31536000, immutable`. This is safe because the file names carry their hashes. The CSP line is unchanged.
- **ADR:** `docs/decisions/0016-browser-ocr-paddleocr.md`.
  - It supersedes ADR 0015's OCR-engine lines only.
  - ADR 0015 gets a dated note pointing to it.
  - The README table gets the row.
  - Number 0013 stays reserved for Phase 0.3 PR E.
- **Benchmark only locally**, on the owner's receipts in `~/dev/crinkl-private` and on synthetic ones. No real receipt text, images or values go in the repo, the PR, logs or fixtures. Aggregate counts are allowed.
- **Owner-only files this PR may change** (no others):
  - `web/package.json`, `web/package-lock.json`
  - `web/public/_headers`
  - `docs/decisions/` (0016, a note on 0015, the README table)
  - `web/CLAUDE.md`, the root `.gitignore`, `web/eslint.config.js`
  - `docs/tasks/2026-11-29-pilot-contracts.md`
- **Also updated so no current doc describes Tesseract:** `docs/brief.md`, `docs/roadmap.md`, `docs/STATUS.md`.
  - Dated history stays as written: journals, earlier task specs and ADR 0015's body.
- **Reviewers:** `reviewer` and `security-reviewer` run once, after all edits.
- **One PR.** Never push to main.

## Context
- `web/src/ocr/worker.ts`: the Tesseract worker, `readReceipt` and `stopOcr`, with retry after a failed start. It becomes the PP-OCR front end with the same exports.
- `web/src/ocr/parse.ts`
  - Cut-offs at lines 12–14, used at 275, 338, 404 and 406.
  - The Tesseract-only `TesseractBlock` and `linesFromBlocks` at 426–438 are removed.
  - `parseOcr(OcrLine[], today)` stays the entry point.
- `web/src/ocr/parse.test.ts`: the cut-off tests (211–218, 270, 332–341) move to the new values. The `linesFromBlocks` helper tests go.
- `web/src/photo/ocrImage.ts`: `prepareOcrImage` (grayscale, `OCR_ADAPTIVE_THRESHOLD`, PNG). It becomes a colour crop handed over as pixels, with no PNG encode.
- `web/src/photo/math.ts`
  - `adaptiveThreshold` (line 101) is removed if nothing else uses it, along with its tests in `photo.test.ts:183`.
  - `decodeSize`, `cropToRect` and `MAX_PIXELS` are reused.
  - `grayscaleWithContrast` stays if the stored photo uses it.
- `web/src/photo/canvas.ts`: `loadImage`, `decodeAt`, `newCanvas` and `release` are reused.
- `web/src/capture/CapturePage.tsx` (lines 6, 36, 39, 72, 103) and `web/src/photo/autoCrop.ts` / `detect.ts` (from #23): callers. They don't change.
- `web/scripts/copy-tesseract-assets.mjs` is replaced by `web/scripts/copy-ort-assets.mjs`.
  - It copies `ort-wasm-simd-threaded.mjs` and `.wasm` from `onnxruntime-web/dist` into `public/ort/`, which is gitignored.
  - The JavaScript API is bundled through `import * as ort from 'onnxruntime-web/wasm'`, with `env.wasm.wasmPaths = '/ort/'`, `numThreads = 1` (no COEP, so no threads) and `proxy = false`.
  - `package.json` `assets` points at the new script.
- **New modules under `web/src/ocr/ppocr/`.** All are pure TypeScript with no canvas or ORT, so they can be unit tested:
  - `preprocess.ts`: detection resize dimensions, BGR normalization, recognition widths and batching.
  - `det.ts`: DBPostProcess.
  - `geometry.ts`: contours, convex hull, minimum rectangle, point order.
  - `rec.ts`: the dictionary and CTC decode.
  - `layout.ts`: the official `sorted_boxes`, then rows as `OcrLine[]`.
- **New `web/src/ocr/ppocr.worker.ts`:** a module Web Worker, started with `new Worker(new URL(..., import.meta.url), { type: 'module' })`.
  - It holds the ORT sessions, uses OffscreenCanvas for resizing and rotated crops, and is started lazily on the first receipt.
  - It receives the OCR copy as `ImageData` with its buffer transferred.
  - This keeps a 2–8 s OCR off the UI thread, as Tesseract's worker did. Safari needs 16.4 or later for OffscreenCanvas 2D in a worker.
- **New `web/scripts/ocr-bench.mjs`:** a local benchmark.
  - It uses Playwright, already a dev dependency, against `npm run dev`, and imports the app's own `autoCrop` and `readReceipt` in the page.
  - It reads images and `truth.json` from a folder given on the command line. Bytes are served only by `page.route`, from memory.
  - It also generates `--synthetic N` receipts in the page.
  - It prints aggregate counts only, and exits non-zero if its output contains any truth value from the private set.
- `web/e2e/`
  - `crop`, `heic`, `exif` and `large-photo` route-abort `**/tesseract/**`; that becomes `**/models/**`.
  - `large-photo.spec.ts:57-59` waits for a `/tesseract/` request; that becomes the first `/models/` request.
  - `auto-crop.spec.ts` counts PNG encodes to find the OCR copy. It moves to a hook on `getImageData` or the worker message.
  - `no-other-origin.spec.ts:62-65` asserts the Tesseract asset requests. It moves to `/models/` and `/ort/` and also asserts the prefilled fields.
- `web/public/_headers`: the CSP already has `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`, so it needs no change.
- Root `.gitignore:16` and `web/eslint.config.js:7`: `public/tesseract` becomes `public/ort`.
- Docs to update:
  - `web/CLAUDE.md:17-27,39`: the Tesseract rule becomes an onnxruntime-web and self-hosted-models rule (same-origin assets, `numThreads 1`, hashed models, no CDN, no `blob:` workers).
  - `docs/tasks/2026-11-29-pilot-contracts.md:163`
  - `docs/brief.md:57`
  - `docs/roadmap.md:30,40`
  - `docs/STATUS.md:53,81-84`: close the "better on-device OCR" decision.
  - `docs/decisions/0015-pilot-stack.md` (note only), `docs/decisions/README.md`
- Constraints:
  - The CSP isn't loosened.
  - No `console.*` of OCR text, images or values.
  - Cloudflare Pages has a 25 MiB per-file limit; the largest file is the 14 MiB ORT wasm.
  - The repo is AGPL-3.0, and Apache-2.0 is compatible with it.

## Out of scope
- `src/crinkl/` (library extraction), `evals/`, `supabase/`, `.github/`, `lanes.toml`, `vite.config.*`, `vitest.config.*`, `playwright.config.*`.
  - If Vite or Playwright config turns out to be needed (for example for the worker or the ORT dynamic import), stop and propose.
- The stored-photo pipeline (`processPhoto`), the upload, storage and the review UI.
- Parser rules other than the cut-offs.
- WebGPU or multi-threaded ORT (COEP), a Service Worker or Cache API, and cache headers for `/ort/*` or `/assets/*` (a follow-up).
- Per-character word confidence: it isn't official, and it's noted as a possible later improvement.

## Verification
**Setup and dependencies**
- [x] The branch contains #23: `git merge-base --is-ancestor <#23 merge commit> HEAD` exits 0. The branch is `owner/paddle-ocr`. ✅ `git merge-base --is-ancestor 41723d3 HEAD` exits 0; `git branch --show-current` is `owner/paddle-ocr`.
- [x] onnxruntime-web was added with `npm install --save-exact onnxruntime-web@1.31.1 --before=2026-11-18` (install scripts off, from `web/.npmrc`). ✅ `package.json` has `"onnxruntime-web": "1.31.1"`; the lock resolves onnxruntime-web and onnxruntime-common 1.31.1 (MIT); `web/.npmrc` has `ignore-scripts=true`.
- [x] `npm ls --all` output is in the PR. Every newly added package is listed with its version, publish date (all on or before 2026-11-18), license and maintainer, each MIT, ISC, BSD or Apache-2.0. The packages: ✅ PR #29 lists all 18 packages with version, publish date (2017-01-25 to 2026-10-28), license and npm maintainers.
  - `onnxruntime-common`
  - `flatbuffers`
  - `guid-typescript`
  - `long`
  - `platform`
  - `protobufjs` and `@protobufjs/*`
  - `@types/node`
  - `undici-types`
- [x] Tesseract is gone from the web app: ✅ `npm ls tesseract.js @tesseract.js-data/eng` prints `(empty)`; the grep exits 1; `find dist -iname '*tesseract*'` prints nothing.
  - `npm ls tesseract.js @tesseract.js-data/eng` finds nothing.
  - `grep -rIni tesseract web --exclude-dir=node_modules --exclude-dir=dist` finds nothing.
  - After `npm run build`, `dist/` has no `tesseract` path.
- [x] Tesseract is gone from the current docs: `git grep -ni tesseract` matches only: ✅ With those paths (and the new ADR and this spec) excluded, `git grep -ni tesseract` exits 1.
  - `docs/journal/**`
  - `docs/tasks/` specs dated before 2026-12-02 (not the pilot contract)
  - this spec
  - ADR 0015's body
  - ADR 0016

**Models**
- [x] **Departure D2:** the checks live in `web/e2e/models.spec.ts`, not a unit test: they need Node's `crypto` and `fs`, which the app's tsconfig leaves out. All pass (Chromium, 6 tests); the spec also checks that the built app serves the same bytes. Original item: `web/src/ocr/ppocr/models.test.ts` checks the model files. Mutation check: a one-byte change to a temp copy fails the hash function in the test. The test passes when:
  - each file in `web/public/models/` hashes to its `SHA256SUMS` line;
  - the 12-character prefix in each file name matches;
  - the `.onnx` hashes equal the upstream values above;
  - the model URLs in the code are exactly these files.
- [x] The dictionary is extracted from upstream `inference.yml` and has 436 entries, checked by a test. Loading the recognition model asserts 438 output classes; it throws otherwise, and e2e runs the real model. ✅ `scripts/fetch-models.mjs` extracts it; `e2e/models.spec.ts` checks 436 entries; `ppocr.worker.ts` throws unless classes = dictionary + 2; `no-other-origin.spec.ts` runs the real model and prefills.
- [x] `web/public/models/LICENSE` is the Apache-2.0 text, and `README.md` names the source repos, revision and hashes. ✅ LICENSE starts "Apache License, Version 2.0"; README has both repos, the pinned revisions and the hashes.

**Detection post-processing** (`det.test.ts`, `geometry.test.ts`, synthetic probability maps)
- [x] An upright rectangle with p = 0.9 gives one box: the rectangle grown on each side by `area × 1.5 / perimeter` (±1 px), corners in the official order. ✅ `det.test.ts`.
- [x] **Departure D3:** the official DBPostProcess itself gives this box's long side 1.325 px off the "grown by d" estimate (whole-pixel corners), so the test checks the official corners exactly (`[[17,28],[113,40],[110,67],[14,55]]`, from the reference run) and the angle within 0.5°. Passes. A rectangle turned 7° gives a box at 7° ± 0.5°, with sides within ±1 px.
- [x] Two blobs 2 px apart give two boxes; touching blobs give one. ✅ `det.test.ts`.
- [x] A blob with mean probability 0.5 is dropped; 0.65 is kept. The score is the mean inside the rectangle, not the bounding box: a tilted thin line at 0.7 is kept. ✅ `det.test.ts`.
- [x] A component under 3 px is dropped, and so is a box under 5 px after unclip. The 1001st contour is ignored. Boxes are clipped to the image after scaling. ✅ `det.test.ts` (under 3 px, the 1000-contour cap, clipping); the under-5 px case is in the parity maps ("tiny blobs").
- [x] A ring (a blob with a hole) behaves as `RETR_LIST`: the inner contour is traced, then dropped by its score. ✅ `det.test.ts`: 2 contours, 0 boxes.
- [x] **Departure D3:** compared with `cv2.minAreaRect` itself instead of a grid search: center, size and angle match cv2 to 3 decimals on all 200 sets (largest difference 0 in the reference run); cv2's results are in `fixtures/min-area-rect-golden.json`. The minimum rectangle of 200 seeded random point sets has an area within 0.1% of a brute-force search over 0–90° in 0.05° steps.
- [x] **Parity with the official code.** `db-golden.test.ts` gets the same boxes, within 1 px per corner, as the official `DBPostProcess` (PaddleOCR's Python, OpenCV and pyclipper) on 20 seeded synthetic probability maps. ✅ 21/21 pass (OpenCV 5.1.0, numpy 2.5.5, pyclipper). The venv was deleted on 2026-12-02, after both cases were settled against it.
  - The reference runs once, in a throwaway venv in `/private/tmp`: `numpy`, `opencv-python-headless` and `pyclipper`, each version published at least 14 days earlier. This spec approves those as local tools only.
  - Only the generated JSON of synthetic numbers is committed, as `web/src/ocr/ppocr/fixtures/db-golden.json`. The venv is deleted.

**Recognition, layout and input**
- [x] `rec.test.ts`: CTC collapses repeats, drops blanks, and maps the last index to a space. The score is the mean of the kept characters' probabilities; empty gives 0. Batching gives 6 per batch, sorted by ratio, padded to the batch's widest ratio and at least 320/48. ✅ 5 tests pass.
- [x] `layout.test.ts`: ✅ 6 tests pass, plus a 3° tilt case.
  - The official `sorted_boxes` order holds.
  - A label box and an amount box on one row become one line (`TOTAL 13.00`).
  - Two item rows overlapping by less than half the smaller height stay separate lines; this repeats the spike's merged rows.
  - Each word's confidence is `round(box score × 100)`.
- [x] **Departure D1:** the official `resize_long` rounds up to multiples of 128 (`max_stride`), not 32, so 1845 × 3347 gives 640 × 1024 and the minimum is 128. Implemented and tested that way; BGR order and normalization pass. `preprocess.test.ts`: detection sizes for 1845 × 3347 come out at long side 960 with both sides multiples of 32, and the minimum is 32 for tiny inputs. BGR order and normalization are checked on a single pixel.
- [x] `photo.test.ts`: the OCR copy keeps colour (a red pixel stays R > G, B), stays at full crop resolution within `MAX_PIXELS`, and has no PNG encode. If `adaptiveThreshold` has no other caller, `git grep -n "adaptiveThreshold\|OCR_ADAPTIVE_THRESHOLD"` finds nothing. ✅ `src/photo/ocrImage.test.ts` (canvas mocked: red stays red, crop size at full resolution, no `toBlob`) and the `photo.test.ts` size tests; the grep over `web/` finds nothing.

**Calibration and accuracy** (local only, nothing committed)
- [x] Baseline first. On `main` (Tesseract), `node web/scripts/ocr-bench.mjs --private ~/dev/crinkl-private --synthetic 40` prints these per engine and per field: correct, wrong, empty, and how many of each were marked "Check this". It writes no files. ✅ Run on a temporary `main` worktree (removed) with `--synthetic 80`; table in Results.
- [x] The benchmark's self-check fails the run if its output contains any truth value. Shown by passing it a truth file whose value appears in the output on purpose. ✅ `--leak-test` exits 2 with 0 bytes on stdout and "Leak check failed: 1 private value(s) in the report. Nothing printed."
- [x] The same benchmark on the branch: no field has fewer correct results than the Tesseract baseline, on the synthetic set and on the private set. Counts only go in the PR. If any field regresses, stop and report. ✅ Every field, both sets, both browsers (Results).
- [x] The cut-offs are chosen by this rule and recorded, with the aggregate table, in this spec's Results section and in ADR 0016: ✅ The rule hit the 25% stop; the owner chose drop < 60, check < 95 (Results).
  - `DROP_BELOW` is the highest value that drops no correct field in the benchmark.
  - `CHECK_BELOW` is the lowest value that marks every wrong prefill, unless that marks more than 25% of correct fields. In that case, stop and ask the owner.
  - `parse.test.ts` boundary tests use the new values, at value − 1 and at value.
- [x] Speed and size, from the benchmark and `du`: median warm time per receipt in Chromium and in WebKit on the dev Mac, at most 3 s. The bytes a first visit downloads (`dist/models` + `dist/ort`) are listed, raw and gzip. ✅ 2.68 s / 2.68 s on the private photo; sizes in Results (the runtime is in `dist/assets/`, not `dist/ort`: D4).

**App, CSP and e2e**
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. ✅ 13 files, 256 tests; build OK.
- [x] `npm run test:e2e` passes in chromium, webkit and iphone. ✅ 43 passed, 17 skipped (per-browser skips); then `--repeat-each=2`: 86 passed, 0 failed.
- [x] `no-other-origin.spec.ts` runs real PP-OCR on the synthetic receipt: ✅ All 3 projects: the three `MODEL_FILES`, `/assets/ort-wasm-simd-threaded-*.wasm` and `/assets/ppocr.worker-*.js` from the app origin (D4); no CSP violations or other origins; vendor `SAMPLE STORE`, date `2026-11-20`, total `13.00` asserted.
  - Both `/models/*.onnx` files and `/ort/ort-wasm-simd-threaded.wasm` load from the app origin.
  - There are no CSP violations and no requests to other origins.
  - The review screen shows vendor `SAMPLE STORE`, date `2026-11-20` and total `13.00`. Screenshot saved to the test output (not committed).
- [x] **Departure D5:** they abort the OCR worker script (`OCR_WORKER` in `e2e/support.ts`) instead: in WebKit a worker's requests skip `page.route`, so aborting `/models/` let the real model and wasm downloads run past the end of a test ("route.fetch: Test ended" in heic). `large-photo` and `auto-crop` wait for the worker request, which is made only after the copy is built; `auto-crop` reads the copy's size from `Worker.prototype.postMessage`. All pass. `crop`, `heic`, `exif` and `large-photo` abort `**/models/**` and still pass:
  - `large-photo` still shows the OCR copy is decoded before the first model request.
  - `auto-crop` still shows the OCR copy is the receipt plus margin (±20 px).
- [x] OCR runs in a same-origin module worker (unit test with a fake `Worker`). In Chromium e2e, no long task over 200 ms runs on the page's main thread while OCR runs (`PerformanceObserver('longtask')`). ✅ `src/ocr/worker.test.ts`; `e2e/ocr-main-thread.spec.ts` passes.
- [x] Edge cases: ✅ `worker.test.ts` (an error reply, as from a failed model load, rejects and replaces the worker, and the next receipt gets a fresh worker and succeeds; a crashed worker is replaced; `stopOcr` terminates; no console calls), `parse.test.ts` (`parseOcr([])` gives nulls and no marks), and the e2e specs that abort OCR still upload.
  - Unit, fake worker: a failed model load leaves the fields empty with no marks, and the next receipt retries and succeeds.
  - E2E with models aborted: the receipt still uploads.
  - Unit: `stopOcr()` terminates the worker.
  - Unit: a receipt with no text gives all fields null.
  - Unit: no `console.*` call contains OCR text.
- [x] `web/public/_headers`: ✅ for the diff (adds only the block, no line removed); the post-merge curl is the owner's check.
  - The diff only adds the `/models/*` block with `Cache-Control: public, max-age=31536000, immutable`; the CSP line is byte-identical.
  - After merge, as an owner check, `curl -sI https://crinkl.pages.dev/models/<det file>` shows the header, and `/` still has the CSP.

**Must not change**
- [x] `git diff origin/main --stat` shows no changes to `CapturePage.tsx`, `CropView.tsx`, `receipts/**`, `photo/process.ts`, `photo/detect.ts` or `photo/autoCrop.ts`. ✅ Empty stat for those paths.
- [x] The stored-photo e2e checks (upload sizes, EXIF stripping) pass unchanged. ✅ `exif` and `large-photo` assertions are unchanged and pass.
- [x] Every `parse.test.ts` case except the cut-off boundaries passes unchanged. ✅ The diff changes only the boundary tests and the removed `linesFromBlocks` test, and adds the empty case.
- [x] No real data: ✅ No images in the diff; fixtures are seeded synthetic numbers; pre-commit (gitleaks) passed on the staged files; CI `data-files` and `gitleaks` passed on PR #29.
  - The diff adds no images.
  - Fixtures are synthetic numbers only.
  - `uv run pre-commit run --all-files` passes, as does the CI `data-files` job.

**Docs, review, PR**
- [x] ADR 0016 is written, covering: ✅ `docs/decisions/0016-browser-ocr-paddleocr.md`; measured about 2× slower, not 1.7×.
  - context;
  - the options: keep Tesseract, wrapper packages (an extra 10 MB of OpenCV, unverified model provenance), official PP-OCR on ORT, and server OCR (rejected by 0015 and 0012);
  - the decision, with the spike summary (fields per engine, timing, sizes, no receipt values);
  - the consequences: about 15 MiB gzip on a first visit then cached, about 1.7× slower on desktop, Safari 16.4 or later, box-level confidence;
  - when to revisit: real-iPhone time or memory, or an MVP server extraction path.
- [x] ADR 0015 has a dated note pointing to 0016, and the README table has the 0016 row. ✅
- [x] `web/CLAUDE.md`, the pilot contract (line 163), the brief, the roadmap and STATUS are updated. `.gitignore` and the ESLint ignore name `public/ort`. ✅ for the docs. There is no `public/ort` (D4), so `.gitignore` and the ESLint ignores just drop `public/tesseract`.
- [x] `reviewer` and `security-reviewer` run once, after all edits. Their findings are fixed or answered in the PR. ✅ Both ran once (2026-12-02). Fixed: an error reply now replaces the worker; a `postMessage` throw no longer leaves a pending entry; the benchmark prints no error text or paths, accepts only a localhost `--base`, and sweeps only drop values at or above the built-in one; stale `models.test.ts` names. Answered in the PR: a `stopOcr` during `prepareOcrImage` can still start a worker (as before); `TEXT_CONFIDENCE` 95 sits on the check boundary (unchanged from `main`, same behaviour).
- [ ] One PR, `owner/paddle-ocr` → `main`, with what, why, how tested and the benchmark counts. CI is green, including lane-scope. Nothing is pushed to main, and the owner merges. PR #29 is open with every CI check green, including lane-scope; nothing was pushed to main. Tick when the owner merges.
- [ ] After merge, as an owner check, a real iPhone in Safari: OCR prefill works, and the time per receipt is noted in the journal.

## Open questions
None. Settled at approval (owner, 2026-12-02): 960 px is the detection size; recognition crops come from the full-resolution colour copy, as in the spike.

## Results
Local benchmark, 2026-12-02: 1 of the owner's receipts plus 80 synthetic receipts (45 plain, 35 hard), cut-offs as on `main` (drop < 50, check < 80). Counts only. Format: correct / wrong / empty.

| Field | Private, Tesseract | Private, PP-OCR | Plain, Tesseract | Plain, PP-OCR | Hard, Tesseract | Hard, PP-OCR |
|---|---|---|---|---|---|---|
| vendor | 1/0/0 | 1/0/0 | 30/11/4 | 45/0/0 | 9/13/13 | 29/6/0 |
| date | 0/1/0 | 1/0/0 | 39/0/6 | 45/0/0 | 0/0/35 | 1/1/33 |
| total | 1/0/0 | 1/0/0 | 45/0/0 | 45/0/0 | 8/7/20 | 20/14/1 |
| method | 1/0/0 | 1/0/0 | 36/0/9 | 44/0/1 | 1/0/34 | 6/0/29 |
| brand | 1/0/0 | 1/0/0 | 27/0/6 | 32/0/1 | 1/0/24 | 3/0/22 |
| last 4 | 0/0/1 | 1/0/0 | 4/0/29 | 26/0/7 | 0/0/25 | 1/2/22 |

- **Browsers:** Chromium is shown. In WebKit, PP-OCR leaves last 4 empty on the private receipt (5 of 6 right), and the synthetic counts differ by a few because canvas resampling differs. No field has fewer correct results than Tesseract in either browser.
- **More wrong totals on hard receipts:** PP-OCR prefills more wrong totals there (14 vs 7), because it reads text that Tesseract leaves empty.
- **Cut-offs:**
  - The spec's rule gave drop < 67 and check < 100 in Chromium, which marks 43% of correct fields, over the 25% stop.
  - The owner chose **drop < 60, check < 95**.
  - At those values in Chromium, no correct field is dropped, 27 of 303 correct fields are marked, and 6 of 22 wrong ones are not marked. In WebKit the figures are 0, 21 of 301, and 4 of 22.
- **Speed:** median per receipt on the dev Mac.
  - Chromium: private 2,684 ms, synthetic 797 ms.
  - WebKit: private 2,681 ms, synthetic 792 ms.
  - The first receipt takes about 1.1 s more to load the models.
  - Tesseract on `main`: 1.1–1.5 s and 0.2 s.
- **First-visit download, raw / gzip:**

  | File | Raw | Gzip |
  |---|---|---|
  | Recognition model | 7,848,423 | 7,231,626 |
  | Detection model | 4,826,518 | 4,532,949 |
  | Dictionary | 2,292 | 1,087 |
  | ORT wasm | 14,848,852 | 3,792,516 |
  | Worker script | 88,358 | 29,621 |
  | **Total** | **27,614,443 bytes** | **15,587,799 bytes** (about 14.9 MiB) |

  ORT's JavaScript is only in the worker bundle; the main bundle has none.

**Departures from this spec** (each marked on its item above; accepted by the owner on 2026-12-02, also recorded in ADR 0016. None loosens the CSP, adds an outside request, or skips the model hash checks: the CSP line is unchanged, `no-other-origin.spec.ts` passes, and CI runs `e2e/models.spec.ts`):
- **D1:** detection rounds up to multiples of 128, as the official `resize_long` does (`max_stride` 128), not 32. 1845 × 3347 gives 640 × 1024. A comparison against rounding to 32 is a STATUS follow-up.
- **D2:** the model-file checks are in `e2e/models.spec.ts`, not a unit test.
- **D3:** two det tests compare against the official output, as the owner asked on 2026-12-02. The 7° box matches the official corners exactly. The official code is itself 1.3 px off the "±1 px" estimate, so that bound was too strict, not a bug in the port. minAreaRect is compared with cv2 directly on 200 sets and matches exactly.
- **D4:** there is no copy script and no `public/ort/`. The ORT wasm is imported with Vite's `?url`, so it is served hashed from `/assets/`, and `npm run dev` and `build` need no extra step.
- **D5:** specs that don't test OCR abort the worker script, not `/models/`. WebKit doesn't route a worker's requests through `page.route`.
- **Reference run:** it needed small import shims for PaddleOCR's `db_postprocess.py` (for `shapely` and `paddle`, which aren't used on this path). The official code was run unmodified.
- **Cache rule:** `/models/*` also covers `README.md`, `LICENSE` and `SHA256SUMS`, which don't have hashed names. They are docs and don't affect the app.
