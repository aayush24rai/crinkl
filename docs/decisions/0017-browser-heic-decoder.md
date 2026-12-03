# 0017. Browser HEIC decoding with libheif-js in a same-origin worker

- Status: Accepted
- Date: 2026-12-03
- Decider: Aayush Rai

## Context
iPhones save photos as HEIC by default. Safari decodes HEIC natively. Chrome and Edge on desktop don't, so the pilot rejected those photos and told staff to use Safari or switch the iPhone to "Most Compatible". The pilot firm uploads from Chrome and Edge on computers, so this was the top MVP backlog item.

Constraints:
- No photo leaves the device before it is processed, and the raw file is never uploaded (ADR 0015).
- Nothing loads from a CDN or third-party origin. The CSP is `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self'`.
- Free, with a license compatible with AGPL-3.0 (ADR 0009).
- A dependency version must be at least 14 days old.

## Options considered
Checked on npm on 2026-12-03:

1. **libheif-js 1.23.5** (Kiril Vatev, catdad-experiments; published 2026-10-04).
   - LGPL-3.0: libheif and libde265 compiled with Emscripten.
   - The wasm build is a 91 KB glue script plus a 1.46 MB `.wasm` (about 0.5 MB gzipped), so the wasm can be served as a separate same-origin asset.
   - The glue has no `eval`, no `new Function` and no blob workers.
2. **heic-to 1.6.7** (hoppergee; published 2026-10-27).
   - LGPL-3.0, also libheif-based, and kept current with libheif.
   - 3.2 MB of JavaScript with the wasm inlined.
   - Even its `heic-to/csp` build starts its worker from a `blob:` URL. `worker-src 'self'` blocks that, and web/CLAUDE.md forbids it.
3. **heic2any 0.0.4** (alexcorvi; published 2023-03-29).
   - Labeled MIT, but it bundles LGPL libheif from about 2020, which has known CVEs since.
   - Uses `new Function` (would need `'unsafe-eval'`) and blob workers. Inactive.
4. **Convert on a server.** Rejected: the HEIC would leave the device unprocessed, against ADR 0015.

## Decision
Option 1, `libheif-js` 1.23.5, exact.

- **Only when needed:** the app reads the first 12 bytes of each photo. It uses the decoder only for a HEIF file that the browser can't load as an image. Non-HEIC photos never load it. Neither does a HEIC that Safari opens, which is any valid one.
- **Same-origin module worker:** `web/src/photo/heic.worker.ts` decodes off the main thread.
  - Vite bundles the glue into the worker chunk and emits the wasm as a hashed asset (`?url`). The worker fetches the wasm and passes it to Emscripten as `wasmBinary`. `'wasm-unsafe-eval'` covers instantiating it.
  - The CSP and `public/_headers` are unchanged.
  - Emscripten's environment detection needs no browser loader when the wasm is passed in, so a module worker works.
  - Measured in Chromium: a synthetic 3024×4032 HEIC was ready in about 0.3 s, and the main thread's longest stall was about 20 ms. Real photos have more detail and decode more slowly.
- **Output:** the primary image is decoded to RGBA with the file's rotation and mirroring applied. It is encoded to a **PNG** that stays in memory. PNG is lossless because small pixel differences change OCR results (2026-12-01 journal).
  - The capture page uses that PNG for the preview, auto-crop, OCR and `processPhoto`.
  - The only stored image is still the JPEG that `processPhoto` makes, with metadata stripped. The HEIC is never uploaded.
- **Limits:**
  - A file that claims more than 50 MP is rejected before any pixels are allocated.
  - The worker decodes one file at a time and frees each file's libheif handles afterwards.
  - A decode that doesn't answer within 60 s is given up. libheif can throw inside its own timer and never call back, so the worker also reports unhandled rejections.
- **Failures:**
  - A file the decoder can't read is rejected as unreadable.
  - A decoder that fails to load, or times out, rejects the photo with what to do, and Upload tries the conversion again.
  - In every case nothing is written.
  - The worker is replaced after any failure and stopped when the capture page closes.

## Consequences
- Staff can upload iPhone photos from Chrome and Edge as they are.
- Chromium downloads about 0.5 MB (gzipped) the first time it meets a HEIC.
- **New untrusted-input parser:** libheif parses client files.
  - It runs as wasm in a dedicated worker, with no DOM or session storage. A memory-safety bug stays inside the wasm sandbox; the realistic worst case is a crash, a hang (cut short by the timeout), or wrong pixels.
  - Keep `libheif-js` current with libheif security releases, under the 14-day rule.
- **LGPL-3.0:** the library is used unmodified from npm, and the whole app's source, with the exact pin, is public under AGPL-3.0, so anyone can rebuild it with a modified libheif. The app doesn't yet serve the license texts or notices of its bundled third-party code (this library, or onnxruntime-web's MIT notice). The owner decides whether to add a licenses page.
- **HEVC patents:** HEIC images are HEVC-coded, and HEVC is covered by patent pools. Shipping a free software HEVC decoder (libde265) is common practice in open-source software, but it is a legal exposure that a commercial deployment would need to review.
- **Revisit** if Chrome and Edge add native HEIC decoding (then the decoder simply stops loading), if libheif-js stops tracking libheif, or if decode times on real photos are too slow.
