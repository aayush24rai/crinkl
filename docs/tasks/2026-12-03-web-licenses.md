# Task: public Licenses page for the components shipped to the browser

**Date:** 2026-12-03
**Status:** approved (owner, 2026-12-03, with the decisions below)
**Lane:** web (`web/src/licenses/`, `web/src/help/`, `web/src/App.tsx`, `web/scripts/licenses.mjs`, `web/e2e/licenses.spec.ts`)
**Risk:** low. Static text only: no data access, no auth, RLS, storage or upload changes. `/licenses` opens without signing in, like `/help`, and shows no firm data.

## Context: why
The app ships third-party code and models to every browser. Several licenses need their text to go with the code:
- MIT, BSD-3-Clause and ISC need the copyright notice and permission text.
- Apache-2.0 needs its text.
- LGPL-3.0 needs the LGPL-3.0 and GPL-3.0 texts. It covers libheif and libde265 inside libheif-js (ADR 0017).

Today none of this is shown. Separately, #33 removed the Help page's "Most Compatible" tip. Firefox still can't open HEIC photos: only Chrome and Edge (through ADR 0017's decoder) and Safari (natively) can.

## Goal
- A public `/licenses` page, linked from Help. It lists every third-party component shipped to the browser, each with name, version, license and a link to its source:
  - Every production (non-dev) package in `web/package-lock.json`. That includes the type-only `@types/node` and `undici-types`, so the list matches the lockfile exactly.
  - The PaddleOCR PP-OCRv5 mobile models in `public/models/` (Apache-2.0).
  - libheif 1.23.5 and libde265 ("1.0.15, as bundled in libheif-js 1.23.5"), both LGPL-3.0.
  - The third-party code compiled into onnxruntime-web's wasm. The Emscripten runtime, LLVM libc++ and musl are linked into both wasm files.
- The full license texts the licenses require, at least LGPL-3.0, GPL-3.0, Apache-2.0 and MIT. They come from the installed packages or committed text files, and go into committed generated JSON. Nothing is fetched at runtime from another origin.
- A one-line "Most Compatible" tip on Help for browsers without HEIC support, like Firefox.

## Design
- `web/scripts/licenses.mjs` writes `web/src/licenses/licenses.generated.json`.
  - Run it by hand after a dependency change: `node scripts/licenses.mjs`. With `--check`, it exits non-zero when the committed file is out of date.
  - For each lockfile entry that isn't `dev` or `devOptional`, it reads the package's `package.json` (for the repository) and its `LICENSE*` file from `node_modules`. Identical texts are stored once.
  - It refuses a non-https source.
  - It stops if libheif-js or onnxruntime-web changes version, because the hand-written entries describe what those exact wasm files contain.
- Packages with no license file:
  - `onnxruntime-web` and `onnxruntime-common` (MIT) use onnxruntime's official `LICENSE` from the 1.31.1 PyPI wheel. It is byte-identical to the standard MIT text with "Microsoft Corporation".
  - `guid-typescript` (ISC) uses the standard ISC text. The holder is the author named in its `package.json` (`nicolas`).
  - Each of these says so in its list item.
- Hand-written entries:
  - The two models (with the dictionary) from `public/models/README.md`, using `public/models/LICENSE`.
  - libheif and libde265, using the LGPL-3.0 + GPL-3.0 text that libheif-js ships in `libheif-wasm/LICENSE`.
  - Ten components compiled into `ort-wasm-simd-threaded.wasm`, all using onnxruntime's ThirdPartyNotices:
    - abseil-cpp, ONNX, Protocol Buffers and RE2 (found as `_deps/*-src` build paths)
    - Eigen, FlatBuffers (C++), Microsoft GSL, MurmurHash3, nlohmann/json and SafeInt (found as symbols)
  - The Emscripten runtime, LLVM libc++/libc++abi and musl.
- **Source links:**
  - The LGPL parts link their exact tags: libheif `v1.23.5`, libde265 `v1.0.15` and libheif-js `1.23.5`. All three tags were confirmed on GitHub on 2026-12-03.
  - `onnxruntime-web` and `onnxruntime-common` link their npm pages for 1.31.1. `https://github.com/microsoft/onnxruntime`, the repository in their `package.json`, returned 404 on 2026-12-03, logged in or not.
- `/licenses` is lazy-loaded (`React.lazy`), so the text is a separate same-origin chunk and the main bundle doesn't grow.
  - If the chunk fails to load (offline, or after a redeploy), an error boundary shows "This page didn't load" instead of a blank app.
  - The page uses the same open-page wrapper as Help (`src/help/OpenPage.tsx`): inside the app header for signed-in, set-up users, otherwise with "Back to Crinkl".
- Help gets an "Open-source software" section linking to `/licenses`, and this tip: "In a browser that can't open iPhone (HEIC) photos, like Firefox, set the iPhone to Most Compatible: open the Settings app, then Camera, then Formats."

## Committed license texts (`web/src/licenses/vendor/`)
Fetched once on 2026-12-03 and committed as text. Line endings were converted from CRLF to LF, with no other change. The SHA-256 values are of the committed files.

| File | Source | SHA-256 (committed) |
|---|---|---|
| `onnxruntime-ThirdPartyNotices.txt` | `onnxruntime/ThirdPartyNotices.txt` in the official onnxruntime 1.31.1 wheel `https://files.pythonhosted.org/packages/c4/c6/1995e04cc964c6abac426f59525b41c31f766c9392cabfb1e67c51718823/onnxruntime-1.31.1-cp311-cp311-win_arm64.whl`. The wheel's SHA-256 is `93800007a7023b3ab26ad72e6463d0d57d84ead49a2f6341954d91438e046bc0`, matching PyPI's listed digest. | `143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3` |
| `onnxruntime-LICENSE` | `onnxruntime/LICENSE` in the same wheel | `2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c` |
| `emscripten-LICENSE` | `https://raw.githubusercontent.com/emscripten-core/emscripten/7.0.1/LICENSE` | `620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86` |
| `llvm-libcxx-LICENSE.TXT` | `https://raw.githubusercontent.com/llvm/llvm-project/llvmorg-23.1.7/libcxx/LICENSE.TXT` | `539dd7aed86e8a4f12cbdd0e6c50c189c7d74847e4fecc64ce2c6ee3a01da38b` |
| `musl-COPYRIGHT` | `https://raw.githubusercontent.com/emscripten-core/emscripten/7.0.1/system/lib/libc/musl/COPYRIGHT` (the musl that Emscripten bundles and links) | `b870108ec5e7790e9f9919064f1b9421d62d5f9b0e6c230c6adf7ea2da62e97b` |

## Owner decisions (2026-12-03)
- Keep the type-only packages, so the list equals the lockfile's production entries.
- Leave out Vite's and Rolldown's runtime helpers (dev tools).
- libde265's version is written "1.0.15, as bundled in libheif-js 1.23.5" (the version string in `libheif.wasm`).
- `package.json`, `vite.config.ts` and CI are owner-only, so the generator isn't wired into the build. The PR proposes a `"licenses": "node scripts/licenses.mjs"` script; the owner adds it.
- After the review found third-party code compiled into onnxruntime-web's wasm, it is covered in this PR, not a follow-up.
  - ThirdPartyNotices.txt comes from the official onnxruntime 1.31.1 PyPI wheel. It could not come from the v1.31.1 tag, because the GitHub repository returned 404.
- The Emscripten, libc++ and musl entries use those projects' standard license texts. The spec notes that the exact build version couldn't be confirmed.
- The onnxruntime packages link their npm pages, because their GitHub URL is dead.

## Verification
Evidence is from local runs on 2026-12-03 in the lane worktree.

- [x] `/licenses` renders signed out, without queries or redirect, and inside the header and nav for a signed-in user. Evidence: `licenses.test.tsx` "it loads signed out, without queries or redirect" (`fake.from` never called) and "a signed-in user sees it inside the header and nav" pass.
- [x] Help links to `/licenses`. Evidence: "Help links to it" passes (href `/licenses`, and clicking it opens the page).
- [x] The page has the full LGPL-3.0, GPL-3.0, Apache-2.0 and MIT texts. It lists the models, libheif and libde265 with their versions and exact-tag links, and the onnxruntime packages with npm links. Evidence: "it shows the full LGPL-3.0, GPL-3.0, Apache-2.0 and MIT texts" checks each text's start and end. "it lists the models, libheif and libde265, each with version and source" passes.
- [x] The wasm-embedded components and toolchain are listed, with onnxruntime's notices and the Emscripten, LLVM and musl texts. Evidence: "it lists what is compiled into the wasm files, with their notices" passes.
- [x] The listed npm packages (name and version) equal the production entries of `web/package-lock.json`. Evidence: "the npm components are exactly the production packages in package-lock.json" passes: 35 packages, plus 17 hand-written entries marked `extra`.
- [x] The committed JSON equals a fresh generation. Evidence: `node scripts/licenses.mjs --check` exits 0, and `e2e/licenses.spec.ts` runs it in Chromium. With one version edited in the JSON, it prints "out of date" and exits 1, and the lockfile unit test fails.
- [x] Help shows the "Most Compatible" tip, naming Firefox. Evidence: "it says iPhone photos work in Chrome, Edge and Safari, and what to do in Firefox" passes.
- [x] The new tests fail without the change. Evidence:
  - With `App.tsx` and `HelpPage.tsx` reverted (final run, after all review fixes), 10 tests fail: all 6 licenses page tests, the load-error test and 3 help tests.
  - With only the error boundary removed, the load-error test fails.
- [x] A Licenses chunk that fails to load shows a message, not a blank app. Evidence: `load-error.test.tsx` passes.
- [x] e2e in the production build, signed out: Help → Licenses shows the page, with no request to another origin, no CSP violation and no horizontal scroll. Evidence: `licenses.spec.ts` passes in chromium, webkit and iphone.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass, and the main bundle doesn't contain the license text. Evidence:
  - The chain exits 0, with 395 tests passing.
  - `LicensesPage-*.js` is 475.84 kB (73.08 kB gzipped). `index-*.js` is 538.71 kB, against 538.41 kB before the error boundary was added.
  - The e2e "not in the main bundle" test passes.
- [x] `npm run test:e2e` passes. Evidence: 55 passed, 29 skipped, 0 failed, with the mocked Supabase origin.
- [x] Screenshot at phone width (390 × 844) with no horizontal scroll (not committed). Evidence: `/licenses` (top, and the wasm entries) and `/help` (bottom) from the production build in Chromium, with `scrollWidth` 390.
- [x] The reviewer and security-reviewer subagents have checked the diff, and every finding is fixed or listed here. Evidence:
  - Security review: pass, with 2 nits, both fixed (https-only sources, unique list keys).
  - Review: 1 must-fix (wasm-embedded code), fixed after the owner's decision.
  - Its should-fix items were also fixed: exact-tag LGPL links, an error boundary for the lazy chunk, `devOptional` and a marker for hand-written entries, and the note shown per item.
  - Its nits were fixed too (optional packages, the intro wording).
  - Re-review of the final diff: both approve.
    - The two spec-accuracy items are fixed: the fail-without count is re-run, and the repo-root links for the wasm parts are added to Known limits.
    - Three nits are fixed: the labels come from `PINNED`, the test checks all 10 onnxruntime parts, and a "Loading…" fallback is shown.
    - Not done: a host allowlist in the generator (the unit test already allows only 5 hosts), and dev-only logging in the error boundary.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- A bump of any production package fails the `--check` e2e test until someone runs `node scripts/licenses.mjs`. That includes Dependabot PRs. A libheif-js or onnxruntime-web bump also needs the hand-written entries checked against the new wasm.
- npm packages' source links point to each repository, not the exact version's tag. The LGPL parts and onnxruntime are the exceptions.
- The 10 onnxruntime parts and the 3 toolchain entries also link repository roots, not the revisions that were built. This matters most for Eigen (MPL-2.0 §3.2(a) asks how to get the source of what is shipped). The revisions are pinned in onnxruntime's build files, which were unreachable while its repository returned 404.
- libde265's version comes from a version string in the wasm; libheif-js doesn't state it in the package.
- The exact Emscripten, LLVM and musl versions used to build the wasm files couldn't be confirmed: the wasm files don't record them, and onnxruntime's build files were unreachable. The texts are from Emscripten 7.0.1 and LLVM 23.1.7.
- musl's own git host (`git.musl-libc.org`) timed out twice, so musl's COPYRIGHT is the copy that Emscripten bundles. The source link is `https://musl.libc.org`, which was also unreachable from here.
- The wasm components were found from build paths and symbol names, not a build manifest. ThirdPartyNotices is included in full, so it also covers components that the web build doesn't use.
- The npm pages (`www.npmjs.com`) answered 403 to curl, which looks like bot blocking. They are the official package pages.
