# 0015. Pilot stack

- Status: Accepted
- Departs from (pilot only): 0001 (database host), 0005 (app-level encryption), 0007 (R2, keeping the untouched original, audit pack). Those records stay accepted for the MVP and carry notes pointing here.
- Date: 2026-11-29
- Decider: Aayush Rai

## Context
The firm needs to start capturing receipts now, by Tue 2026-12-01, long before matching (v0.1) is ready. The earlier "first release" plan built that on the custom platform: FastAPI, custom auth and MFA, a Postgres job queue, R2 storage and app-level envelope encryption (Phases 5–7). That is weeks of generic plumbing before the firm can use anything.

Naming used from here on:
- **Pilot:** capture and archive for the firm now. Sign in with MFA → pick a client → photograph receipts on a phone → OCR prefill plus manual entry → find them in a searchable, organized archive.
- **MVP:** v0.1 with card and cash matching (ADR 0014). Unchanged by this record.

Principle: buy generic plumbing (auth, database hosting, storage), build what differentiates Crinkl (extraction, matching, evals, agent guardrails).

Constraints: free tiers only; the firm is a business client, so the host's terms must allow commercial use; real client receipts, so tenant isolation and MFA are required from day one; no client data to third-party processors beyond what hosting needs (CLAUDE.md rule 2, ADR 0012).

## Options considered
1. **Custom backend now (FastAPI + Postgres + R2, Phases 5–7):** rejected for the pilot. Full control and the MVP's planned shape, but auth, MFA, encryption and storage plumbing would take weeks and miss the date.
2. **Supabase (auth, Postgres, storage) with a static frontend:** auth with TOTP MFA, Postgres with RLS and private storage on a free plan. The browser talks to Supabase directly, so RLS is the only server-side guard.
3. **Hosting: Vercel Hobby:** rejected. The Hobby plan is for non-commercial use only.
4. **Hosting: Cloudflare Pages free plan:** static hosting, commercial use allowed.
5. **Frontend: Next.js:** rejected. Server rendering isn't needed for a signed-in app, and it pulls toward a server runtime host.
6. **Frontend: Vite + React + TypeScript single-page app:** static build, fits Cloudflare Pages, smallest moving parts.
7. **OCR on a server or a third-party API:** rejected. Better accuracy, but receipt images would leave Supabase and Cloudflare.
8. **OCR in the browser (Tesseract.js):** weaker on faded thermal paper, but nothing leaves the device for OCR.

## Decision
Options 2, 4, 6 and 8.

**Frontend and hosting**
- A Vite + React + TypeScript single-page app in `web/`, hosted on the Cloudflare Pages free plan.

**Auth (Supabase)**
- Email and password login, invite-only: public sign-ups are disabled; the owner invites staff.
- TOTP MFA is required. RLS policies require the `aal2` assurance level, so a session without MFA can't read or write tenant data even if the UI is bypassed.
- Anonymous sign-ins and all OAuth providers are off.
- Only the owner writes firm and staff membership rows (dashboard or migration). No insert, update or delete policy exists on membership tables for `authenticated`, and a test proves an invited user can't add themselves to another firm.
- Offboarding: delete the user and revoke their sessions.

**Data (Supabase Postgres)**
- RLS on every table, and every table has a test that proves its policy (including that one firm can't reach another's data and that an `aal1` session is denied). Migrations, policies and tests live in `supabase/` (api lane).
- ADR 0002 and ADR 0008 apply in this form: tables carry the firm and client keys, and the policies check firm membership through `auth.uid()`. There is no API layer setting `app.business_id` in the pilot.
- Receipt images go in a **private** storage bucket. No public URLs.
- `storage.objects` has its own policies: they require `aal2` and tie the object path prefix to a firm and client the user belongs to. They get the same cross-firm and `aal1` denial tests as tables.
- Signed URLs are short-lived (minutes). The bucket allows image types only (JPEG or WebP) and sets a file size limit.

**Database API surface**
- No `SECURITY DEFINER` functions and no views without `security_invoker` in exposed schemas, unless they check `aal2` and membership themselves.
- `EXECUTE` on functions is revoked from `anon` and `public` by default. GraphQL is off unless used.
- A test proves the `anon` role can read and write nothing.
- Only the owner applies migrations to the project, from `main`, after merge.

**Photos (in the browser)**
- Shrink, black and white, contrast, manual crop, and many-photo upload, all done in the browser before upload.
- Re-encoding the image strips EXIF and GPS metadata. The raw photo is never uploaded: if processing fails (for example an undecodable HEIC), the upload is rejected. A test proves an uploaded fixture with EXIF comes out without it.
- Only the processed image is stored. The firm keeps the paper receipts, which are the originals.
- Stretch goal: cropping several receipts out of one photo.

**OCR and fields**
- Tesseract.js runs in the browser to prefill vendor, date and total. Staff fix the fields by hand.
- No receipt data (images, text or fields) goes to any outside processor beyond Supabase and Cloudflare.

**Browser controls**
- Tesseract.js's worker, core (wasm) and language data are self-hosted in the app, not loaded from a CDN.
- A strict Content-Security-Policy through Cloudflare `_headers`: `script-src 'self' 'wasm-unsafe-eval'`; `connect-src` limited to `'self'` and the Supabase project origin; no third-party origins.
- A Playwright check proves the app makes no requests to other origins.

**Write audit**
- An append-only `audit_log` table, filled by database triggers on every insert, update and delete of clients and receipts: who (`auth.uid()`), what (table, row, action) and when. No update or delete policy exists on it, and a test proves rows can't be changed or removed. It never stores receipt text, amounts or vendor names.
- Read auditing (who viewed what) is not in the pilot; it is revisited before the MVP.

**Encryption (departs from ADR 0005 for the pilot)**
- No app-level envelope encryption in the pilot. Protection is Supabase's encryption at rest, RLS with `aal2`, and the private bucket.
- ADR 0005 and ADR 0007's rule on keeping the untouched original are **revisited before the MVP**; they are not automatically applied again.

**Environments**
- One Supabase project, `crinkl-pilot`. No separate staging before real firm data exists: the usability test runs on `crinkl-pilot` with synthetic or printed sample receipts before any firm user is invited, and that test data is deleted before the invite.
- Once real firm data exists, a separate staging project (its own free project, synthetic data only) is required before any change is tested.

**Backups and limits**
- No backups during the pilot. The firm keeps the paper receipts, so a lost image can be re-photographed.
- Free-plan limits: the project pauses after 1 week inactive; 1 GB file storage; 500 MB database.

**Keys**
- The publishable (anon) key may live in the web app; RLS is what protects data.
- The service-role key and the database password never go to agents, the repo or the app. Only the owner holds them.
- **Agent credentials gate:** before the first web or api lane session, there is no Supabase or Cloudflare CLI login on the owner's Mac, or lane sessions are isolated from those credentials. Lane sessions run as the owner's macOS user, and Bash is not a boundary, so a CLI login would let an agent fetch the service-role key.

**Out of the pilot:** matching, the eval harness, the yearly audit pack, quotas, the job queue (ADR 0003), the LLM extraction path, read auditing and app-level encryption.

## Consequences
- The firm can start by the deadline. Most generic plumbing is bought, not built.
- RLS is the only server-side guard, so every table and storage policy needs a test, and a missing policy is a data leak. The `aal2` check must be in every policy, not only in the UI. The session token sits in browser storage, so the CSP is what keeps third-party script away from it.
- The operator (owner) can read every receipt through the Supabase dashboard, which bypasses RLS. Supabase and Cloudflare are processors too. The privacy statement must say so plainly and name both; no "zero-access" claims.
- Tesseract.js accuracy on faded thermal receipts will be modest. Manual fixes are part of the flow, not an error path.
- A paused project (1 week inactive) makes the app unavailable until the owner restores it. No backups means a Supabase-side loss costs re-photographing from paper.
- Storage limits: about 1 GB at roughly 100–300 KB per processed image is several thousand receipts. Watch usage.
- The MVP backend (custom `api/` per Phases 5–7, or extending Supabase) is revisited before Phase 5. ADRs 0001, 0005 and 0007 carry notes pointing here.
- Widening ADR 0012 from LLMs to all outside data processors stays a deferred follow-up; this record states the rule for the pilot.
- **Revisit** if the firm outgrows the free plan, if pausing disrupts work, or before any client data beyond receipts (statements) enters the pilot.

## Notes
- **2026-11-29:** How the owner "invites staff" in the pilot. The owner creates each staff account in the Supabase dashboard with a temporary password and marks it confirmed. The pilot sends no auth emails: Supabase's default SMTP only delivers to the project's org team members. There are no invite, magic-link, sign-up or password-reset email flows. On first login the app requires TOTP enrollment, then a password change; a signed-in user can also change their password later. The owner adds the user's firm membership only after witnessing their TOTP enrollment and checking that exactly one factor exists, so someone who saw the temporary password can't enroll their own factor and reach firm data. A lost device or password is reset the same way: membership removed, all factors deleted, re-enrolled, membership re-added. The contract is in `docs/tasks/2026-11-29-pilot-contracts.md`.
- **2026-12-02:** The OCR engine is superseded by [ADR 0016](0016-browser-ocr-paddleocr.md): PP-OCRv5 mobile on onnxruntime-web, in the browser, self-hosted. Option 8, the OCR bullets under Decision and the OCR accuracy line under Consequences describe the pilot's first engine. Nothing still leaves the device for OCR.
- **2026-12-03:** Backups are decided in [ADR 0018](0018-record-retention-backups-archive.md). It departs from this record's "No backups during the pilot" line: a weekly encrypted backup of files and data to Cloudflare R2 and a daily keep-alive, both as Cloudflare Worker cron jobs, plus a storage watch. R2 and Workers are Cloudflare services, so the rule "no processor beyond Supabase and Cloudflare" still holds. The backup Worker holds the service-role key as a secret only the owner sets, which departs from the Keys rule that only the owner holds it. A follow-up replaces the key with read-only credentials. The yearly audit pack, which is out of the pilot here, comes back in a new form: a firm-owned yearly archive per client. ADR 0018 also crops the stored photo to the detected receipt and records the firm's retention policy.
