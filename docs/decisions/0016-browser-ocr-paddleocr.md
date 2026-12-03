# 0016. Browser OCR with PaddleOCR (PP-OCRv5 mobile on onnxruntime-web)

- Status: Accepted
- Supersedes: 0015's OCR-engine lines only (options 8, the OCR bullets under Decision, and the accuracy line under Consequences). The rest of 0015 stands.
- Date: 2026-12-02
- Decider: Aayush Rai

## Context
The pilot prefills receipt fields with OCR in the browser, so no receipt leaves the device for OCR (ADR 0012, ADR 0015). Tesseract.js read photographed thermal receipts poorly. Even after the parser fixes (#22) and auto-crop (#23), on one of the owner's receipts it got the date wrong and left last 4 empty. On faded or small synthetic receipts it often read nothing useful.

The constraints stay the same: nothing leaves the device, no CDN or third-party origin (the CSP enforces this), free, and open licenses compatible with AGPL-3.0.

## Options considered
1. **Keep Tesseract.js.** Small and already working, but its accuracy is the problem.
2. **A PaddleOCR wrapper package** (`@gutenye/ocr-browser`, `paddleocr-browser`, `esearch-ocr` or similar). Less code, but each is a small single-maintainer package. Several bundle OpenCV.js (about 10 MB more), and their model files have unverified provenance.
3. **Official PP-OCRv5 mobile models on onnxruntime-web, with our own pre- and post-processing.** Models straight from PaddlePaddle (Apache-2.0) and the runtime from Microsoft (MIT). We own about 900 lines that port PaddleOCR's pipeline, checked against the official Python.
4. **OCR on a server or a third-party API.** Rejected by 0015 and 0012: receipt images would leave Supabase and Cloudflare.

## Decision
Option 3.
- **Runtime:** `onnxruntime-web` 1.31.1, exact, the wasm build. It runs single-threaded, because the app is not cross-origin isolated, with no proxy worker. Its wasm is bundled and hashed by Vite and served from the app's origin.
- **Models:**
  - `PaddlePaddle/PP-OCRv5_mobile_det_onnx` and `PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx`, at pinned Hugging Face revisions.
  - Committed under `web/public/models/` with the SHA-256 prefix in each name, plus `SHA256SUMS`, the license and a README.
  - A test checks every hash against the upstream values. Builds need no network.
- **Where it runs:** a same-origin module worker, so OCR stays off the page's main thread.
- **Pipeline:** PaddleOCR 3.7.0's own steps, ported to TypeScript:
  - **Detection:** the colour OCR copy, resized so its long side is 960 and both sides round up to multiples of 128 (`resize_long`).
  - **Post-processing:** DBPostProcess, with ports of OpenCV's contour tracing, convex hull, minimum-area rectangle and polygon fill. It gives the same boxes, within 1 px, as the official Python on 20 synthetic probability maps.
  - **Crops:** rotated crops from the full-resolution colour copy.
  - **Recognition:** batched, with a CTC greedy decode.
- **Confidence:** each word's confidence is its box's recognition score × 100. The cut-offs were recalibrated on a local benchmark: fields under 60 are left empty, and fields under 95 are marked "Check this".

**Benchmark, 2026-12-02** (local only; counts only, no receipt values). The set was 1 of the owner's receipts and 80 synthetic receipts (45 plain, 35 hard: faded, small, tilted, low resolution), in Chromium.
- **Owner's receipt** (6 fields): Tesseract 4 right, PP-OCR 6 right. In WebKit, PP-OCR got 5: last 4 was empty.
- **Plain synthetic:** PP-OCR got as many or more right on every field. For example, vendor 45 vs 30 and last 4 26 vs 4.
- **Hard synthetic:** PP-OCR got as many or more right on every field. For example, total 20 vs 8 and vendor 29 vs 9. It also prefilled more wrong totals (14 vs 7), half of them marked at the old cut-offs.
- **At the chosen cut-offs (60 and 95):** no correct field was dropped. 27 of 303 correct fields were marked, and 6 of 22 wrong ones were not.
- **Time per receipt** (median, dev Mac): PP-OCR about 2.7 s on the owner's photo and 0.8 s on synthetic receipts. Tesseract took 1.1–1.5 s and 0.2 s.

## Departures from the task spec (accepted by the owner, 2026-12-02)
Each is recorded with its evidence in [the task spec](../tasks/2026-12-02-web-paddle-ocr.md#results). None loosens the CSP, adds an outside request, or skips the model hash checks.
- **D1, detection size:** sides round up to multiples of 128, not 32. The official `resize_long` uses `max_stride` 128, and matching it is the point of the port.
- **D2, where the hash checks run:** in `web/e2e/models.spec.ts`, not a unit test. They need Node's `crypto` and `fs`, and adding Node types to the app's type check would weaken it. CI runs it (`npm run test:e2e`), and it also checks that the built app serves the same bytes.
- **D3, two detection tests:** they compare against the official output. The official code is itself 1.3 px off the test's own "±1 px" estimate, and minAreaRect is compared with `cv2.minAreaRect` instead of a hand-written search. Both match exactly.
- **D4, where the runtime's wasm lives:** there is no `public/ort/` and no copy script. The wasm is imported through Vite, so it is served hashed from the app's `/assets/`, and builds need no extra step.
- **D5, specs that don't test OCR:** they block the OCR worker script, not `/models/`. In WebKit a worker's requests get past a page-level block, so the real downloads kept running after those tests ended.

## Consequences
- **Download:** the first visit that runs OCR downloads about 27.6 MB, or 15.6 MB gzip. That is 12.7 MB of models plus the 14.8 MB runtime. The models are then cached for a year (`/models/*` in `_headers`), and the runtime by the browser's normal caching.
- **Speed:** about 2× slower per receipt on a desktop. It runs in a worker, so the page stays responsive.
- **Browsers:** OCR needs OffscreenCanvas 2D in workers: Safari 16.4 or later.
- **Confidence is per box, not per character.** A misread box can still score 95 or more, so staff still check every field.
- **Our code:** we maintain the pipeline port. A new model version means rerunning the parity check and the benchmark.
- **Accuracy:** Chromium and WebKit results differ slightly, because their canvas resampling differs.
- **Revisit:**
  - if a real iPhone is too slow or runs out of memory;
  - when the MVP adds a server extraction path;
  - when PaddlePaddle ships a model that is better on receipts.
