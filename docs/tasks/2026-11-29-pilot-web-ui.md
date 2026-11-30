# Task: Pilot web app: sign-in, first login, clients, capture, OCR prefill, review, archive

**Date:** 2026-11-29
**Status:** approved (plan approved in chat by the owner on 2026-11-29; the owner reviews this spec in the PR)
**Risk:** high. It is the auth flow (MFA, password change), handles client receipt photos, and is the only code between staff and Supabase. RLS is the server-side guard (ADR 0015), but the UI must not leak data to logs or other origins or upload raw photos.

## Goal
Firm staff can use the pilot on a phone without a walkthrough: sign in, finish first login (authenticator app, then a new password), pick or add a client, photograph many receipts at once, see vendor, date and total prefilled by OCR, fix and confirm them, and find any receipt later in an archive searchable by client, vendor, date and status. Done means one PR from `web/pilot-ui` with typecheck, lint, test and build green, the Playwright specs passing locally, and both reviewers run.

## Context
- `docs/tasks/2026-11-29-pilot-contracts.md`: tables, columns, grants, storage layout, upload order, staff accounts. The source for the hand-written types and every flow below. Owner-only.
- `docs/decisions/0015-pilot-stack.md`: photos, OCR, CSP, keys.
- `web/CLAUDE.md`: web lane rules (keys, MFA, accounts, receipts locked once confirmed, no outside requests, Tesseract options, photos, signed URLs of 300 s or less, no receipt data in logs).
- `web/public/_headers`: the CSP. `script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'` (no inline `<style>` or `style=""` in HTML; React's CSSOM style properties are allowed), `img-src 'self' blob: <supabase>` (no `data:`), `connect-src 'self' <supabase>`, `worker-src 'self'`. Owner-only; this task does not change it.
- `web/scripts/copy-tesseract-assets.mjs`: copies the worker, LSTM cores and `eng.traineddata` into `web/public/tesseract/` (gitignored).
- `web/src/App.tsx`, `web/src/main.tsx`, `web/src/App.test.tsx`: the scaffold, replaced by the app.
- `web/vitest.config.ts` (jsdom, `src/**/*.test.{ts,tsx}`), `web/playwright.config.ts` (`testDir: 'e2e'`, builds and serves on port 4173): owner-only, used as they are.
- `.github/workflows/ci.yml` `web` job: runs typecheck, lint, test and build, **not** Playwright.
- Installed versions: `@supabase/supabase-js` 2.119.0 (`updateUser` accepts `current_password`; TOTP enroll returns `totp.qr_code` as a `data:image/svg+xml` URL), `tesseract.js` 7.0.0, `react-router-dom` 7.18.5, React 19.3.

## Design

### Files (all under `web/`, none owner-only)
- `src/lib/types.ts`: a hand-written `Database` type in the `supabase gen types` shape. `Insert` and `Update` types list only the columns the contract grants (`clients`: insert `id, firm_id, name`, update `name`; `receipts`: insert `id, firm_id, client_id, vendor, receipt_date, total_cents, status, storage_path`, update `vendor, receipt_date, total_cents, status`). Replaced by generated types once the api lane's migrations can run.
- `src/lib/supabase.ts`: `createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)`. Components get the client from a React context so tests pass a fake.
- `src/auth/`: session state, route guards, sign-in, authenticator setup, code check, password pages, "waiting for setup" screen.
- `src/clients/`, `src/capture/`, `src/receipts/`, `src/archive/`: pages.
- `src/photo/`: decode, optional crop, shrink, grayscale, contrast, JPEG re-encode, EXIF guard.
- `src/ocr/`: Tesseract worker and `parseReceipt(text)`.
- `src/styles.css`: plain mobile-first CSS, system fonts, no external assets.
- `e2e/`: Playwright specs and a mocked Supabase.

### Session state and routes
One hook computes the state from `getSession`, `mfa.getAuthenticatorAssuranceLevel`, `mfa.listFactors`, `user.user_metadata.password_changed_at` and a `firm_members` select (RLS returns the user's own rows). It recomputes on `onAuthStateChange` (token refresh, tab shown again after the camera). Only the newest result applies. A network error during a background check leaves a `ready` user where they are, so a capture batch isn't lost; a real change (signed out, `aal1`, no membership) still applies at once.

| State | Condition | Route |
|---|---|---|
| `signed-out` | no session | `/sign-in` |
| `needs-enroll` | no verified TOTP factor | `/setup/authenticator` |
| `needs-verify` | verified factor, session `aal1` | `/verify` |
| `needs-password` | `aal2`, no `password_changed_at` | `/setup/password` |
| `no-firm` | `aal2`, password changed, no `firm_members` row | `/waiting` ("Ask the owner to finish setting up your account") |
| `ready` | all of the above passed | tenant routes |

Tenant routes (`/clients`, `/clients/:clientId/capture`, `/receipts/:receiptId`, `/archive`) and `/account/password` render only in `ready` (the password page also in `needs-password`). Any other state redirects to that state's route. If a query fails (for example an RLS denial after an `aal1` downgrade), the page shows the error. It never shows an empty list in its place.

**`password_changed_at` is a usability gate only.** Users can write their own `user_metadata`, so anyone with a session can set the flag without changing the password. Server-side enforcement is the owner's witnessed onboarding: the owner adds the `firm_members` row only after watching the TOTP enrollment, checking that exactly one factor exists, and signing out the user's other sessions (contract, "Staff accounts"). RLS with `aal2` and membership is the security boundary. The UI gate only makes sure an honest user replaces the temporary password before reaching any data.

### First login and passwords
- `/sign-in`: email and password, `signInWithPassword`. No sign-up, magic link or reset links.
- `/setup/authenticator`: unenroll any leftover **unverified** TOTP factor (an abandoned attempt; `max_enrolled_factors = 1`), then `mfa.enroll({ factorType: 'totp' })`. The QR code is turned into a `blob:` URL from the SVG text (the CSP forbids `data:` images), and the secret is shown for typing in by hand. The 6-digit code goes to `mfa.challengeAndVerify`.
- `/verify`: a 6-digit code for the user's verified factor.
- `/setup/password` and `/account/password`: current password, new password, repeat. Needs at least 12 characters, a match, and a value different from the current one. `auth.updateUser({ password, current_password })`, then `auth.signOut({ scope: 'others' })`, then `auth.updateUser({ data: { password_changed_at: <ISO now> } })`. The flag goes last because setting it moves a first-login user on to the app: if signing out other sessions fails, the user stays on the page with "Try again" (security review finding). Errors are shown in plain words (for example "The current password is wrong").
- Sign out: `auth.signOut({ scope: 'local' })` (this device only; the library default is every device).

### Clients
`/clients`: a list sorted by name, with a search box once there are more than 5 clients, an "Add client" form (name; a firm picker only when the user belongs to more than one firm), and each client links to "Add receipts" and "See receipts". Insert: `{ id: crypto.randomUUID(), firm_id, name }`.

### Capture (`/clients/:clientId/capture`)
- "Take or choose photos" uses `<input type="file" accept="image/*" multiple>`. On phones this offers the camera or the library. It needs no camera permission, so `Permissions-Policy: camera=()` doesn't apply; to be confirmed on a real phone in the usability test.
- Selected photos appear as a list of cards with a preview (`blob:` URL).
- **Cropping is optional and defaults to the whole photo.** Each card has a "Crop" button that opens a crop view: drag the four corners of a rectangle with pointer events, then "Done" or "Reset". Twenty photos need no crop screens unless staff choose to crop some.
- "Upload N receipts" processes and uploads the photos one at a time, with progress on each card (Cleaning up → Uploading → Reading → Uploaded, or Not uploaded with the reason, a Crop and a Remove). Failed photos stay in the list, and the same button uploads them again. Leaving the page stops the batch.
- Each uploaded card links to "Check details", and a link opens this client's receipts to check in the archive.

### Photo processing (`src/photo/`)
1. Decode with `createImageBitmap(file, { imageOrientation: 'from-image' })` so the photo is upright. If it fails (an undecodable HEIC, not an image), reject: "This photo can't be read. Try taking it again, or set the camera to save JPEG."
2. Apply the crop rectangle (default: the whole image).
3. Shrink so the longest side is at most 1600 px (never enlarge).
4. Grayscale (luma) and a contrast stretch (2nd–98th percentile to 0–255).
5. Re-encode with `canvas.toBlob('image/jpeg', 0.8)`. If the result is over 2 MB, try 0.6. If it is still over, reject.
6. Guard: the output must start with the JPEG SOI marker and have no APP1 segment (EXIF or XMP) before the image data, or it is rejected. The check fails closed: if the segments can't be walked cleanly to the start of scan, the photo is rejected. Re-encoding through a canvas is what strips EXIF and GPS. The guard catches any regression.
7. The raw file is never uploaded or kept after processing. Only the processed blob goes on.

### Upload order (contract "Upload order")
1. Process (above). A failure stops here: nothing is written.
2. `receipt_id = crypto.randomUUID()`, `storage_path = firm_id/client_id/receipt_id.jpg`.
3. Insert the `receipts` row (`status: 'draft'`).
4. Upload the JPEG to `receipts/<storage_path>` with `upsert: false` and `contentType: 'image/jpeg'`.
5. OCR the processed image and update `vendor`, `receipt_date`, `total_cents`. An OCR failure leaves the fields empty for staff to fill in. It is not an upload failure.
6. If the upload fails: remove the object (in case the write landed before the error), then delete the row. If the cleanup fails, the card says so, and the draft can be deleted later from its review page.

### OCR (`src/ocr/`)
- One lazily created worker: `createWorker('eng', 1, { workerPath: '/tesseract/worker.min.js', corePath: '/tesseract/', langPath: '/tesseract', gzip: false, workerBlobURL: false })`, reused for the batch and terminated when the capture page unmounts. If it fails to start, the next receipt tries again.
- `parseReceipt(text) → { vendor, receiptDate, totalCents }`, all nullable. Pure and unit-tested:
  - Total: the last non-zero amount on the last line matching `total`, `amount due` or `balance due` that isn't `subtotal`, `tax`, `tip` or `change` (a paid receipt's "BALANCE DUE 0.00" is skipped). Otherwise the largest amount on the receipt. A dotted date isn't an amount.
  - Date: `MM/DD/YYYY`, `MM/DD/YY`, `YYYY-MM-DD`, `Mon D, YYYY` (month abbreviated or in full, any case). Checked as a real calendar date, returned as `YYYY-MM-DD`.
  - Vendor: the first line with at least 3 letters that isn't mostly digits, a phone number, a date, a price line or a street address (a number followed by a street word). Trimmed to 80 characters.
- OCR text never leaves the function and is never logged.

### Review (`/receipts/:receiptId`)
- Shows the photo through a signed URL (300 s) and the fields: Vendor (text), Date (`<input type="date">`), Total (dollars and cents, stored as integer cents).
- **Draft:** "Save" updates the fields. "Confirm" saves the fields and `status: 'confirmed'` in one update, after a plain warning that confirmed receipts can't be changed. Confirm is only offered when the photo loaded (the signed URL succeeded). If the photo is missing, the page says so and offers only "Delete". "Delete" asks for confirmation, then removes the photo, then deletes the row.
- **Confirmed:** read-only, labeled "Confirmed. It can't be changed. Ask the owner if something is wrong." No edit, confirm or delete controls.

### Archive (`/archive`)
- Filters: client (select), vendor (contains, `ilike` with `%`, `_` and `\` escaped and `*` dropped, since PostgREST reads it as a wildcard), date from and to, status (all, to check, confirmed). Sorted by date, newest first (then created time and id, so paging is stable). Pages of 50 with "Show more"; a new search or Back starts from the first page.
- Thumbnails through one `createSignedUrls(paths, SIGNED_URL_SECONDS)` call per page, where `SIGNED_URL_SECONDS = 300`. A thumbnail that fails to load shows "Photo unavailable".
- Each row links to its review page. The filters live in the URL query string, so the back button keeps them.
- `getPublicUrl` is never used anywhere.

### Logging
No `console.*` calls carry receipt data. Errors shown to staff use fixed messages plus Supabase's error message, which carries no receipt content.

## Out of scope
- Owner-only files: `package.json`, `package-lock.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `eslint.config.js`, `public/_headers`, `web/CLAUDE.md`, `.github/`, the pilot contract. Needed changes are proposed in the PR.
- No new dependencies.
- No migrations or RLS (api lane).
- Rotation, auto-crop, several receipts in one photo (the ADR stretch goal), offline queueing, edits to confirmed receipts, client rename or delete UI.
- Email flows of any kind.

## Verification
- [ ] `cd web && npm run typecheck && npm run lint && npm test && npm run build` passes.
- [ ] Vitest, background checks: a network error keeps a `ready` user on the page; a drop to `aal1` sends them to the code step.
- [ ] Vitest, gates: each session state (`signed-out`, `needs-enroll`, `needs-verify`, `needs-password`, `no-firm`, `ready`) redirects a tenant route to the route in the table, with a mocked Supabase.
- [ ] Vitest, a tenant route with an `aal1` session never renders tenant content.
- [ ] Vitest, password change calls `updateUser` with `password` and `current_password`, then `signOut({ scope: 'others' })`, then `updateUser` with `data.password_changed_at`. If the sign-out fails, the flag isn't set and "Try again" finishes it. A new password under 12 characters or not matching makes no call.
- [ ] Vitest, authenticator setup unenrolls an unverified factor before enrolling, and the QR image `src` is a `blob:` URL, not `data:`.
- [ ] Vitest, upload order: insert row → upload (`upsert: false`) → update fields. On upload failure: remove the object, then delete the row; if the remove fails or the delete affects no rows, the error says a draft was left behind. On a processing failure: no insert, no upload.
- [ ] Vitest, delete draft: storage `remove` is called before the row `delete`.
- [ ] Vitest, a confirmed receipt renders no Save, Confirm or Delete control, and a draft whose photo is missing offers Delete only.
- [ ] Vitest, archive: "Show more" appends the next page, a new search starts over, and a thumbnail that fails to load says "Photo unavailable".
- [ ] Vitest, archive and review request signed URLs with an expiry of 300 or less, and `getPublicUrl` is never called.
- [ ] Vitest, `parseReceipt` on synthetic receipt texts: total line beats subtotal and tax, fallback to the largest amount, the four date formats, invalid dates rejected, vendor skips phone, address and date lines, empty text gives all nulls.
- [ ] Vitest, photo math: the output size keeps the aspect ratio, has a longest side of 1600 or less and is never enlarged; the default crop is the whole image; crop clamping stays inside the image; the contrast stretch maps percentiles to 0–255.
- [ ] Vitest, EXIF guard: synthetic bytes with an APP1 `Exif` segment are rejected, a plain JPEG header is accepted, non-JPEG bytes and a segment walk that goes off track are rejected.
- [ ] Playwright `e2e/no-other-origin.spec.ts`: with Supabase mocked at a fake project origin, sign in → reach `aal2` → clients → capture one generated photo (OCR runs, so the Tesseract worker, core and data load) → confirm → archive. Every request's origin is the app's or the Supabase origin, and the Tesseract assets come from `/tesseract/`. The spec serves every app response with the CSP from `public/_headers` (Supabase origin swapped for the fake one) and fails on any CSP violation. Run with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npm run test:e2e`. Screenshots saved to `web/test-results/`.
- [ ] Playwright `e2e/exif.spec.ts`: a JPEG generated during the test, with an added APP1 Exif segment holding GPS tags and a canary string (no image file is committed), goes through capture. The intercepted storage upload body starts with `FF D8`, has no `Exif\0\0` segment and doesn't contain the canary.
- [ ] Edge case: a file that isn't a decodable image (Playwright, synthetic bytes named `.heic`) is rejected with the plain message, and no insert or upload request is made.
- [ ] Edge case: selecting 3 photos and cropping none uploads all 3 with no crop screen shown (Vitest).
- [ ] Playwright `e2e/crop.spec.ts`: dragging the bottom-right corner of a 900 × 1200 photo to the middle uploads an image of about 450 × 600.
- [ ] Must not change: no owner-only file is modified (`git diff --name-only main` lists only `web/src/**`, `web/e2e/**` and `docs/tasks/2026-11-29-pilot-web-ui.md`), and `web/public/_headers` is identical to `main`.
- [ ] Must not change: `grep -rn "console\.\|getPublicUrl\|data:image" web/src` shows no receipt data logged, no public URLs and no `data:` image use.
- [ ] Reviewer and security-reviewer subagents run once after all edits. Real findings fixed, the rest listed in the PR.

## Open questions
None blocking. Proposals for the owner, in the PR description:
1. Add `npm run test:e2e` (with `npx playwright install --with-deps chromium` and the fake env values above) to the CI `web` job, so the EXIF and no-other-origin specs run on every PR.
2. `vite preview` doesn't serve `_headers`, so the Playwright specs add the CSP themselves. A check on the Cloudflare Pages preview deploy that the real headers arrive is still worth doing once.
