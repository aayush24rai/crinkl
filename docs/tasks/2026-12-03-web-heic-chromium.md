# Task: HEIC photos upload in Chrome and Edge on desktop (self-hosted wasm decoder)

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03)
**Session:** an owner session in the main checkout on branch `owner/heic-chromium`, like #29. A crinkl-bot PR can't include `web/package.json` or the lockfile, because lane-scope rejects them.
**Risk:** high. It adds a runtime dependency that parses untrusted client images in the browser and touches the photo path that handles client receipts. One revert undoes it.

## Context: why
The pilot firm uploads from Chrome and Edge on computers. Neither browser decodes HEIC, which is the iPhone's default format, so today `processPhoto` rejects these photos with `UNSUPPORTED_FORMAT` (`web/src/photo/process.ts:40`). STATUS.md and roadmap.md list this as the top item in the MVP backlog. The workaround (use Safari, or set the iPhone to "Most Compatible") doesn't fit how the firm works.

## Goal
A HEIC selected in Chromium shows a preview, gets auto-crop and OCR prefill, and uploads as a clean JPEG, as any JPEG does today.
- The decoder runs in the browser, from the app's own origin.
- It loads only when a HEIC can't be decoded natively.
- Safari keeps its native decoding and never downloads the decoder for a HEIC it can open.
- The raw HEIC is never uploaded.

## Decoder options (checked on npm, 2026-12-03)

| | **libheif-js 1.23.5** (recommended) | heic-to 1.6.7 | heic2any 0.0.4 |
|---|---|---|---|
| License | LGPL-3.0. It is libheif plus libde265, both LGPL-3.0. Compatible with AGPL-3.0. | LGPL-3.0. Compatible. | Labeled MIT, but it bundles LGPL libheif, so the label is wrong. |
| Maintainer | Kiril Vatev (catdad-experiments). Tracks libheif releases; author of `heic-decode`. | hoppergee. Tracks libheif closely. | alexcorvi. Inactive. |
| Last publish | 2026-10-04: 60 days old ✓ | 2026-10-27: 37 days old ✓ | 2023-03-29 ✓ (but stale: old libheif) |
| libheif version | 1.23.x | 1.23.7 | about 1.6 (2020), with known CVEs since |
| Download | `libheif.js` glue 91 KB (29 KB gzip) + `libheif.wasm` 1.46 MB (484 KB gzip) | 3.2 MB JS with the wasm inlined (793 KB gzip) | 1.36 MB asm.js |
| Under our CSP | ✓ We import the glue lazily and the `.wasm` through Vite `?url` (the same pattern as onnxruntime). We fetch the wasm ourselves and pass it as `wasmBinary`. No eval and no blob workers (grep of the shipped file found no `eval`, `new Function`, `new Worker` or `createObjectURL`). `'wasm-unsafe-eval'` covers the instantiation. | ✗ Even the `heic-to/csp` build starts `new Worker(URL.createObjectURL(blob))`. `worker-src 'self'` blocks that, and web/CLAUDE.md forbids blob workers. | ✗ It uses `new Function` (needs `'unsafe-eval'`) and blob workers. |

**Recommendation: libheif-js.** It is the only option that loads under the current CSP unchanged. It is also the smallest download, and it keeps the wasm as a separate same-origin file, like onnxruntime-web. One fallback if Vite can't bundle the CommonJS glue (its Node branch calls `require("fs")`): use the package's own `libheif-wasm/libheif-bundle.mjs`. That is ESM with the wasm inlined, 2.0 MB, and passes the same CSP. If neither builds cleanly, stop and report.

**Risk to flag:** HEVC is patent-encumbered. A software HEVC decoder in a free, self-hosted tool is common practice (libheif and libde265 ship in many distributions), but it is a legal exposure the owner should know about. The ADR records it.

## Design
- **Where:** once, when a file is selected. `CapturePage.addFiles` passes each file to a new `toDecodable(file): Promise<Blob>` in `web/src/photo/heic.ts`, before the preview URL, auto-crop, OCR and `processPhoto` use it. Converting at selection time is necessary: OCR (`web/src/ocr/worker.ts`, off-limits) decodes `item.file` itself. Converting once means `web/src/ocr`, `autoCrop.ts`, `ocrImage.ts` and `CropView` stay unchanged.
- **`toDecodable` logic:**
  - If the file's first 12 bytes aren't HEIF (`isHeif`, `web/src/photo/jpeg.ts:13`), return the file unchanged. No decode happens.
  - If `loadImage` (`web/src/photo/canvas.ts:12`) decodes it natively, as Safari does, return it unchanged.
  - Otherwise, decode it in a **same-origin module worker** (owner decision, 2026-12-03), `web/src/photo/heic.worker.ts`:
    - Started lazily with `new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' })`. `worker-src 'self'` allows this, as it allows the OCR worker.
    - The worker imports `libheif-js/libheif-wasm/libheif.js` and the `libheif.wasm?url`, fetches the wasm, and passes it as `wasmBinary`.
    - It decodes the primary image to RGBA, with libheif's transforms applied (irot/imir orientation).
    - It encodes the pixels to an in-memory **PNG** with `OffscreenCanvas.convertToBlob`, so neither the decode nor the encode blocks the page.
    - It posts back the Blob, or a fixed error code; never file contents.
  - PNG is lossless (owner decision): the 2026-12-01 journal notes that small pixel differences flip OCR characters.
  - The PNG never leaves the browser. `processPhoto` still makes the only stored image: a JPEG, shrunk, with metadata stripped.
- **Worker lifetime:** one worker per capture page, started on the first HEIC that needs it.
  - If it fails to start, or its wasm fails to load, it is terminated and forgotten, so the next HEIC starts a fresh one.
  - `stopHeic()` terminates it when `CapturePage` unmounts, next to `stopOcr()`, which frees the wasm heap.
- **Failures:**
  - If the decoder can't load: the item fails with `UNSUPPORTED_FORMAT`, reworded to "This HEIC photo couldn't be opened. Try again, or save it as JPEG."
  - If the HEIC is corrupt: the item fails with `UNREADABLE`.
  - In both cases nothing is written or uploaded.
  - Neither the error message nor the console includes file contents.
- **Item state in CapturePage:** an item stays in `finding` while it converts. Its `file` and `previewUrl` are set once conversion finishes. A failed conversion puts the item in `failed` with the message, and it is not uploaded.
- **If a worker isn't feasible:** for example, if the Emscripten glue's environment detection breaks in a module worker even when `wasmBinary` is passed, or Vite can't bundle it into a worker. Try at most twice, then fall back to the same code on the main thread through a lazy `import()`. Record why in ADR 0017 and in the PR.
- **Help text:** `web/src/help/HelpPage.tsx:17` no longer needs to send people to Safari for HEIC. Update it to say HEIC works in Chrome, Edge and Safari.

## Files
- `web/package.json`, `web/package-lock.json` (owner-only, named by the owner): add `libheif-js` 1.23.5 exactly, with `npm install libheif-js@1.23.5 --before=2026-11-19`.
- `web/src/photo/heic.ts` (new): `toDecodable`.
- `web/src/photo/heic.ts` also has `stopHeic`, the worker client.
- `web/src/photo/heic.worker.ts` (new): the libheif glue, the wasm URL, the decode and the PNG encode.
- `web/src/photo/heic.test.ts` (new): unit tests, with the worker faked.
- `web/src/photo/process.ts`: the HEIF message changes, since it now applies only when the decoder fails.
- `web/src/capture/CapturePage.tsx`: call `toDecodable` in `addFiles`.
- `web/src/receipts/receipts.test.tsx`: the capture tests for converting, success and failure.
- `web/src/help/HelpPage.tsx` and `help.test.tsx`: the wording.
- `web/e2e/heic.spec.ts`: the Chromium test changes from "rejected" to "uploads as a clean JPEG". Add the edge cases listed under Verification. Reuse `heicWithSips`, `mockSupabase`, `jpegSize` and `EXIF_HEADER` from `web/e2e/support.ts`.
- `web/src/vite-env.d.ts`, only if typings for the deep import are needed: a local `declare module`.
- `docs/decisions/0017-browser-heic-decoder.md` and a row in `docs/decisions/README.md`. Number 0013 stays reserved. The ADR records:
  - the dependency
  - the LGPL notes
  - the HEVC patent note
  - why the other two options were rejected
  - decoding in a module worker, or why that wasn't feasible
- `docs/STATUS.md`, `docs/roadmap.md`, journal: proposed at the end of the session, as usual.

## Out of scope
- `web/src/ocr/**`, which another session is changing.
- `public/_headers` and the CSP. Nothing in this design needs a change to them.
- `vite.config.ts`, `playwright.config.ts`.
- HEIC on mobile Chromium, HEIC burst or sequence images (only the primary image is used), and AVIF.
- Moving any photo processing into a worker.

## Verification
Run in order. Each item is ticked only with its evidence on the line.
- [x] `npm ls libheif-js` shows 1.23.5. `npm view libheif-js@1.23.5 time` shows a publish date at least 14 days before the install. `npm view libheif-js@1.23.5 license` shows LGPL-3.0. ✓ `npm ls`: `libheif-js@1.23.5`; published 2026-10-04T22:04:30Z (60 days; installed with `--before=2026-11-19`); license `LGPL-3.0`.
- [x] `cd web && npm run typecheck && npm run lint && npm test && npm run build` all pass. ✓ typecheck and lint clean; vitest 16 files, 297 tests passed; build OK.
- [x] Lazy loading in the build: in `web/dist`, the libheif glue is only in the worker chunk, not in the entry chunk. `libheif-*.wasm` is emitted as a hashed asset. `grep` of the entry chunk finds no `libheif`. ✓ `heic.worker-*.js` (90 kB) holds the glue; `libheif-BfiPCEgt.wasm` (1.46 MB, 491 kB gzip); `grep -c libheif` on the entry chunk is 0.
- [x] **Worker:** in the Chromium HEIC upload, Playwright's `page.on('worker')` sees the HEIC worker, from the app origin. The page stays responsive during the decode: a `page.evaluate` timer check shows no main-thread stall longer than 500 ms. (If the main-thread fallback was taken, this item becomes: the ADR records why.) ✓ `heic.spec.ts` checks the worker URL is the app origin; on a 3024×4032 HEIC the longest main-thread gap was 28 ms.
- [x] **Chromium e2e (macOS, sips):** a sips-made HEIC (900×1200, `ftypheic` asserted) uploads. The stored file starts with `FF D8 FF`, `jpegSize` is 900×1200, there's no `Exif\0\0` in the file or the request body, and there's no `ftyp`. Screenshot of the uploaded state saved to the test output folder. ✓ passed locally on macOS; screenshot `heic-uploaded.png` in the test output folder (not committed).
- [x] **Chromium e2e, under the production CSP:** that upload records `state.cspViolations == []`, and every request goes to the app origin or the fake Supabase origin. ✓ same test: no CSP violations, nothing blocked, origins = app + fake Supabase.
- [x] **Lazy, Chromium JPEG:** uploading a JPEG starts no HEIC worker and makes no request for the worker chunk or the wasm (e2e network listener). ✓ `a JPEG never loads the HEIC decoder` passed.
- [x] **Must not change, Safari:** the existing WebKit HEIC test still passes, and WebKit starts no HEIC worker and makes no request for the worker chunk or the wasm. ✓ passed in webkit and iphone, with no decoder requests.
- [x] **Edge case, corrupt HEIF:** in Chromium, `MINIMAL_HEIF` (a bare `ftyp` box) is rejected with the "can't be read" message. `state.writes` and `state.uploads` are empty. ✓ passed (runs in CI too: no sips needed).
- [x] **Edge case, decoder fails to load:** in Chromium, with the wasm route aborted, a HEIC fails with the "couldn't be opened" message and nothing is written. Then, with the route restored, Upload converts it again with a fresh worker and uploads a clean JPEG. ✓ passed.
- [x] **Unit (`heic.test.ts`):**
  - A non-HEIF file is returned unchanged, and no worker is created.
  - A HEIF that decodes natively is returned unchanged, and no worker is created.
  - A HEIF that doesn't decode natively returns the worker's PNG Blob.
  - A worker error gives `PhotoRejected`, and the worker is terminated.
  - `stopHeic` terminates the worker. ✓ passed, plus a timeout test and an id-less abort test; the capture tests cover retry and `stopHeic` on unmount (both fail when their code is removed).
- [x] **Must not change:** every existing e2e spec passes in all three projects (chromium, webkit, iphone): exif, large-photo, crop, auto-crop, no-other-origin, models, ocr-main-thread. Existing unit tests pass. ✓ full run: 47 passed, 25 skipped (browser gates), 0 failed.
- [x] Decode time for the sips HEIC in Chromium is logged by the e2e run (a number only) and reported in the PR. ✓ synthetic 12 MP HEIC ready in 0.3 s (a flat synthetic image; real photos are slower).
- [x] `git diff --stat origin/main` touches no file under `web/src/ocr/`, `public/_headers` or any config. ✓ checked: none.
- [x] The `reviewer` and `security-reviewer` subagents run once, after all edits. Their findings are fixed, or listed in the PR. ✓ ran once; security PASS (2 low), reviewer 3 should-fix + 4 nits. All fixed except: the Safari pre-check loads the photo once more (kept; same as before for other steps) and one error code for all post-load failures.
- [x] One PR from `owner/heic-chromium`, not pushed to main. The PR description says what, why, how tested and docs updated, and includes the option table. ✓ #33, from `owner/heic-chromium`; main untouched.

CI note: Linux CI has no `sips`, so the Chromium success test skips there, as the WebKit test already does. The corrupt-HEIF and lazy-load tests run in CI. The success path is verified locally on macOS, and the PR says so.

## Review changes (2026-12-03)
The reviewer and security-reviewer ran once, after all edits. Their findings are fixed in the same PR:
- A decode times out after 60 s. The worker reports libheif's unhandled rejections, so a stuck decode can't hold up the batch.
- Image handles are freed after each decode.
- The worker queues requests.
- Files that claim more than 50 MP are rejected before allocating.
- Upload retries a failed conversion.
- The Goal's Safari line is accurate: Safari loads the decoder only for a HEIC it can't open itself.

## Owner decisions (2026-12-03)
- Decoder: libheif-js 1.23.5.
- Intermediate image: an in-memory PNG (lossless).
- ADR 0017: yes.
- Decode in a same-origin module worker if libheif-js supports it. If not, record why in the ADR.

## Open questions
None.

