# 0020. Receipt photos in a private R2 bucket behind an authenticated photo service

- Status: Proposed (draft, 2026-12-08)
- Departs from (pilot only): 0015 (receipt photos in the Supabase Storage bucket); 0018 (its 2026-12-08 follow-ups: photos on the Supabase free plan, the storage watch reading Supabase file storage, and where the backup reads photos from). Related: 0005 and 0007 (unchanged, revisited before the MVP).
- Date: 2026-12-08
- Decider: Aayush Rai

## Context
**The firm's volume** (owner, 2026-12-08): 60 to 80 clients with hundreds of receipts each, about 20,000+ receipts a year.

**Supabase's free plan holds 1 GB of files** (ADR 0015), so the photos won't last one tax season at either size estimate:

| Stored photo | Per year (20,000 receipts) | Source |
|---|---|---|
| about 150 KB (target, see "Smaller photos" below) | about 3 GB | owner estimate |
| about 784 KB (WebKit, iPhone) / 332 KB (Chromium) | about 15.7 GB / 6.6 GB | #38's synthetic photos, measured 2026-12-03 |

#38's synthetic photos add noise on purpose, "so JPEG sizes are not flattering" (`web/e2e/legibility.spec.ts`), so they're likely pessimistic. Real photos haven't been measured yet.

**The owner approves adding a card to Cloudflare for R2** (2026-12-08), with a usage alert. This pulls R2 photo storage forward from the MVP (roadmap Phase 5.5) to before the firm's heavy use. ADR 0018 assumed the Supabase free plan would hold the photos, with R2 only for backups (moved to the MVP on 2026-12-08). That assumption no longer holds.

**What protects photos today** (`supabase/migrations/20261129120000_pilot_schema.sql`):
- The bucket is private, JPEG only, with a 2 MB limit. Paths are `{firm_id}/{client_id}/{receipt_id}.jpg`.
- Storage policies tie every upload and delete to a draft receipt row in the user's firm, with `aal2`. Only the draft's creator may upload its photo (`created_by = auth.uid()`); any member of the firm may delete a draft's photo.
- A trigger blocks any change to a confirmed receipt's photo.
- Two `receipts` policies look at `storage.objects`:
  - a receipt can be **confirmed only once its photo exists**;
  - a draft **row can be deleted only after its photo is gone**.
- The browser reads photos through Supabase signed URLs that expire within 300 s.

Postgres can't see R2. Moving the photos therefore loses those two database checks unless something trusted tells the database that a photo is stored.

**Cloudflare facts**, checked 2026-12-08 on developers.cloudflare.com:
- **R2 prices** (`r2/pricing`):
  - Free each month: 10 GB-month of storage, 1 million Class A operations and 10 million Class B operations. Egress is free.
  - Above that, Standard storage costs $0.0185 per GB-month. The page says it's "changing from $0.015 / GB-month to $0.0185 / GB-month", and existing subscriptions keep $0.015 until 2027-03-15.
  - Operations cost $4.50 per million Class A and $0.36 per million Class B.
- **Private by default** (`r2/buckets/public-buckets`): "By default, buckets are never publicly accessible." Public access is a separate switch, either the `r2.dev` URL or a custom domain.
- **Pages Functions** (`pages/functions/bindings`, `pages/functions/pricing`):
  - They can bind an R2 bucket: Settings → Bindings → Add → R2 bucket.
  - "Requests to your Pages Functions count towards your quota for the Workers Free plan."
- **Workers free plan** (`workers/platform/limits`): 100,000 requests a day, 10 ms of CPU per request, 50 subrequests per request.
- **Writes that never overwrite** (`r2/api/workers/workers-api-reference`): `put()` takes `onlyIf` conditions. If a precondition fails, "`put()` returns `null`, and the object will not be stored."
- **Encryption at rest** (`r2/reference/data-security`): "All objects stored in R2, including their metadata, are encrypted at rest" (AES-256, Cloudflare-managed keys).
- **No versioning documented.** None of the pages read documents object versioning. Bucket locks "prevent the deletion and overwriting of objects ... for a specified period — or indefinitely" (`r2/buckets/bucket-locks`).
- **Usage alert** (`notifications/notification-available`): the "Usage Based Billing" notification needs "Professional plans or higher" and a pay-as-you-go account, and the page doesn't name R2. **A ready-made R2 usage alert is probably not available** on this account. See decision 7.
- **Not confirmed in the docs read:** whether a payment method is required for R2's free tier. The owner adds a card either way.

**Constraints:**
- free or near-free;
- no receipt data to any processor beyond Supabase and Cloudflare (ADR 0015; R2 is Cloudflare);
- the service-role key never goes to the app, agents or the repo (CLAUDE.md rule 8);
- no Cloudflare or Supabase CLI login on the owner's Mac while lane sessions can reach it (ADR 0015's agent credentials gate);
- synthetic data only in tests.

## Options considered
**Where photos live:**
- **Stay on Supabase Storage and pay** for the Pro plan (100 GB). Rejected for now: a monthly fee that is far above R2's cost at this volume.
- **R2.** Chosen.

**How browsers reach R2 (D1):**
- **(a) A Pages Function on the app's own origin, with an R2 binding.** Chosen.
  - No R2 credential exists anywhere: the binding is the access.
  - No CSP change is needed: `connect-src 'self'` covers it, and photos are shown through `blob:` URLs, which `img-src` already allows.
  - It deploys with each Pages build.
  - Its code lives in `web/functions/`, which is already owner-only.
  - The catch: any code deployed to Pages with that binding can read and delete the whole bucket. So the binding and the secret are set on Production only, and preview builds stay off (decision 2).
- **(b) A separate Worker on its own origin.** Same access model, but its origin goes into the CSP's `connect-src`, and it deploys separately.
- **(c) Presigned R2 URLs**, made by a Worker that holds an R2 API token. Not chosen:
  - the token is a new credential that can reach the whole bucket;
  - the R2 endpoint goes into `connect-src` and `img-src`;
  - the bucket needs CORS;
  - a signed URL works for anyone who has it until it expires.

**How the database learns a photo is stored (D2):**
- **(a) A `photo_stored_at` column that only the photo service can set.** Chosen. The photo service calls a narrow security definer function with the user's own token plus a dedicated secret (below).
- **(b) The photo service performs confirm and delete itself,** and RLS stops clients from doing them directly. Same secret, more code in the photo service, and more of the app's logic moves out of RLS.
- **(c) Enforce it only in the web app,** plus a reconciliation report. Simplest, but a confirmed receipt without a photo becomes possible. That weakens the integrity the yearly archive describes (Rev. Proc. 97-22 §4.01).
- **Rejected:** giving the photo service the service-role key or the JWT secret. Either would let it act as anyone.

**Moving existing photos (D3):**
- **(a) The owner copies them by hand** between the two dashboards and checks hashes. Chosen, at pilot volume (tens of photos, mostly the owner's tests).
- **(b) A one-time copy page in the app,** running under RLS as a firm member.
- **(c) A one-time Worker holding the service-role key.** Not chosen: it adds a credential for a one-off job.

## Decision
**1. One private R2 bucket holds the receipt photos.**
- Name it `crinkl-receipts`. The public `r2.dev` URL stays off, and there's no custom domain.
- Object keys are the receipts' existing `storage_path` values (`{firm_id}/{client_id}/{receipt_id}.jpg`), so the `receipts_storage_path_check` constraint and the path layout don't change.
- Pick a location hint near the Supabase project (us-east-2) when creating the bucket; check the options then.
- Photos are encrypted at rest by Cloudflare. App-level encryption stays out of the pilot (ADR 0005, revisited before the MVP).

**2. A photo service reaches the bucket: a Pages Function on the app's own origin** (D1a).
- **Routes:**
  - `PUT /api/photos/:receiptId` uploads;
  - `GET /api/photos/:receiptId` downloads;
  - `DELETE /api/photos/:receiptId` deletes.
- The code lives in `web/functions/` (owner-only). The bucket comes through an R2 binding set in the Pages dashboard. Only `/api/*` invokes the Function, so static files don't count against the request quota; check that Pages generates its routes that way, or add a `_routes.json` and make it owner-only.
- **Production only:** the R2 binding and `PHOTO_SERVICE_TOKEN` are set on the Pages Production environment only. The Preview environment has neither, and preview builds stay off (manual-config). Otherwise an unreviewed branch that touches `web/functions/` could run with the bucket before the `lane-scope` check fails.
- **Checks on every request:**
  - **RLS stays the guard.** The service doesn't decide access itself. It forwards the browser's Supabase access token to PostgREST and reads the receipt row (`id`, `storage_path`, `status`, `photo_stored_at`, `created_by`). If RLS returns the row, the caller has a valid session, `aal2`, membership of the receipt's firm and access to its client: the same read policy as today. No row means 404. The service never verifies or trusts the token any other way, and never uses a service-role key.
  - **The creator rule for uploads** has no read policy to lean on. So the service also learns the caller from the same token through Supabase Auth (`GET /auth/v1/user`) and requires `created_by` to match, and `set_photo_stored` checks it again in the database (decision 3).
  - **The R2 key is always the row's `storage_path`,** never a path or name from the request.
  - **Upload** (PUT):
    - only for a row that is `draft` with `photo_stored_at` null, created by the caller (today's storage insert policy);
    - the body must be JPEG (`image/jpeg` and JPEG magic bytes) and at most 2 MB, counted on the bytes actually received, never trusted from `Content-Length`;
    - `put()` uses an `onlyIf` condition, so it never overwrites an existing object, matching today's no-upsert. The build PR tests that the condition it picks (for example `If-None-Match: *`) refuses an existing key; if R2 doesn't honour it, the service checks with `head()` first and the PR notes the small race;
    - then the service sets `photo_stored_at` (decision 3).
  - **Download** (GET):
    - any row the caller can read, draft or confirmed;
    - streamed with `Content-Type: image/jpeg`, `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
  - **Delete** (DELETE): only for a `draft` row, by any member of its firm, as today. The service first clears `photo_stored_at`, then deletes the object. It succeeds when the column is already null or the object is already gone, so it can be retried. Clearing first means a failure part-way leaves an orphan object (decision 9), never a row that claims a photo it doesn't have.
  - **The confirmed-photo lock:** PUT and DELETE refuse a confirmed row, and no route replaces a stored photo.
- **Logging:** the service never logs the token, receipt fields or file contents. Errors carry fixed text.
- **The browser** sends `Authorization: Bearer <access token>` with `fetch`. It shows a photo by turning the response into a `blob:` URL; there is no `<img src>` pointing at `/api`.

**3. The database learns that a photo is stored only from the photo service** (D2a).
- **A new column:** `receipts.photo_stored_at timestamptz`. Clients get no insert or update grant on it.
- **A new security definer function** (an owner decision, as the api-lane rules require): `public.set_photo_stored(receipt_id uuid, stored boolean, service_token text)`.
  - **What it checks:**
    - `aal2`;
    - firm membership through `auth.uid()`;
    - that the receipt is a draft;
    - for `stored = true`, that the receipt's `created_by` is the caller;
    - that `sha256(service_token)` equals a hash held in a `private` table, which clients can't read.
  - **What it does:** sets or clears `photo_stored_at`, and nothing else.
  - **How it's called:** with POST to PostgREST's RPC endpoint, so the secret is in the request body, never in a URL or a gateway log.
  - **Who sets the hash:** the owner, in the SQL editor, never in a migration. The secret itself is a Pages secret (`PHOTO_SERVICE_TOKEN`).
  - **Leak blast radius:** with a leaked secret, a signed-in, `aal2` member of a firm can mark their own drafts as having a photo when none is stored, and then confirm a receipt with no photo. That defeats exactly the check this decision exists for. They can also clear the column on any of the firm's drafts and delete the row, leaving an orphan object. It reaches no other firm, no other column and no other table. It's a narrow stated exception next to CLAUDE.md rule 8 (a new secret, not the service-role key).
  - **Rotation:** the owner makes a new secret, then in one sitting sets its hash in the SQL editor and the new value as the Pages secret, and redeploys. Photo uploads and deletes fail for the minutes in between. The runbook gets the steps.
- **Policies:** confirming requires `photo_stored_at is not null`, and deleting a row requires it to be null. These replace the two `storage.objects` checks.
- **During the move** (rollout steps 4 to 9):
  - confirm accepts either check: a Supabase object exists, **or** `photo_stored_at` is set;
  - deleting a row needs both: no Supabase object, **and** `photo_stored_at` null, so neither store keeps an orphan;
  - rollout step 9 then keeps only the new checks.
- **The api-lane spec** settles the exact function, grants and pgTAP tests: member, creator and non-creator, cross-firm, `aal1`, `anon`, a wrong token, a confirmed row, plus the transitional confirm (either) and delete (both) rules.

**4. Upload and delete order** (the contract's Upload order, amended):
1. Process the photo in the browser, unchanged.
2. Insert the draft row.
3. `PUT /api/photos/:id`. The service stores the object and sets `photo_stored_at`.
4. OCR, review, then confirm. Confirm needs `photo_stored_at`.

**When things fail:**
- **Step 3 fails before the object is stored:** the browser deletes the row, as today.
- **The object is stored but setting `photo_stored_at` fails:** the service deletes the object and returns an error, and the browser deletes the row.
- **The object is stored but the column is null** (a crash in between):
  - a PUT then finds an object already there, and returns 409;
  - the browser calls DELETE, which clears the column (already null) and removes the object, and then deletes the row;
  - leftovers are listed in decision 9.

**Deleting a draft:** `DELETE /api/photos/:id`, then delete the row. That's photo first, as today. If DELETE fails, the browser keeps the row and staff try again.

The confirm/delete race already in the 2026-11-29 journal remains: a delete that has checked "draft" can still remove the photo of a receipt confirmed a moment later. It's no worse than today.

**5. CSP.** No change is needed for the photo service (`connect-src 'self'`). Once no photo comes from Supabase, the Supabase origin can leave `img-src`. That's an owner-only `web/public/_headers` change, made after the move.

**6. Moving existing photos** (D3a). The whole move (rollout steps 4 to 9) finishes **before the firm is onboarded**, while only the owner uses the app, so no one else uploads during it.
1. An api-lane migration (rollout step 4) adds `photo_stored_at`, backfills it from `storage.objects` (rows whose object exists), and adds the transitional policies.
2. The web switch (rollout step 7) deploys. From then on, new photos go to R2 only, and nothing new reaches the Supabase bucket. Older photos show "Photo unavailable" until step 3 is done.
3. The owner then copies every object in the `receipts` bucket to R2, with the same key, using the two dashboards:
   - Hashes: SHA-256 of each file as downloaded from Supabase, and again as downloaded back from R2. The object counts must match. Counts and hashes go in the journal, never file names or contents.
   - The copy happens on a computer or macOS user that no agent session can reach (as with the monthly export), and the local copies are deleted afterwards.
4. An api-lane migration (rollout step 9) runs a final backfill of `photo_stored_at` for every row whose object is in the Supabase bucket, now all copied. That covers photos uploaded after step 1's backfill. It then keeps only the new checks and closes the Supabase bucket to uploads.
5. **Deleting a draft between steps 2 and 4 here:** if its photo is still in the Supabase bucket, the web delete also removes that object (today's storage delete policy allows it) before deleting the row. That extra call is removed with the old bucket (rollout step 11).
6. If every existing photo is the owner's own test data, the owner may delete those receipts before step 2 instead, and skip the copy.
7. The Supabase bucket is emptied and retired once a yearly archive and the restore check have been done from R2. Until then, client deletions remove the client's prefix there too (decision 9).

**7. Usage and limits.**
- **The alert:** when adding the card, the owner checks the dashboard for any notification or budget alert offered for R2 on this account, and records it in manual-config. The docs suggest the "Usage Based Billing" notification isn't available below the Professional plan.
- **Until there is one:**
  - the monthly ops checklist reads R2 storage and operations in the dashboard, instead of Supabase file storage, and warns the firm at 7 GB (70% of the free 10 GB, ADR 0018's convention). The free 10 GB is per account, so a later R2 backup bucket in the same account (decision 11) counts against it too;
  - Supabase's own check becomes database size only.
- **Options for an automatic alert later:** a scheduled Worker with the same R2 binding (no credential) that sums object sizes and logs a warning. Real email would need Email Routing on a domain the owner controls.
- **Free-plan limits:**
  - 100,000 Function requests a day, shared with any other Function. One photo view, upload, delete or archive photo is one Function request. A view makes one PostgREST call, an upload three (the row, the caller, the function) and a delete two, well within 50 subrequests.
  - 10 ms of CPU per request: the service streams bytes and waits on subrequests, which shouldn't use much CPU. The build PR measures it.
  - The 2 MB photo limit stays, enforced by the service.

**8. Costs**, storage only (operations stay inside the free allowance at this volume: about 20,000 uploads a year against 1 million Class A operations a month). These are approximate R2 Standard prices at $0.0185 per GB-month after the free 10 GB, one firm at 20,000 receipts a year:

| Stored photo | End of year 1 | End of year 3 | End of year 5 |
|---|---|---|---|
| about 150 KB (3 GB a year) | 3 GB, $0 | 9 GB, $0 | 15 GB, about $0.09 a month |
| about 784 KB (15.7 GB a year) | 15.7 GB, about $0.11 a month | 47 GB, about $0.69 a month | 78 GB, about $1.27 a month |

The photo size task (below) is what moves the firm toward the first row. A full R2 backup copy in the same account (decision 11) would roughly double these figures.

**9. Deletion and retention** (ADR 0018).
- A draft's photo is deleted through the photo service before its row. A confirmed receipt and its photo can't be deleted by staff, as today.
- **Client deletion** (runbook, Deletion requests): the owner also deletes the client's R2 prefix `{firm_id}/{client_id}/` in the R2 dashboard, after the rows, and records the count. Until the Supabase bucket is retired (decision 6), the owner deletes the same prefix there too. The runbook gets these steps when the photo service ships.
- **Orphan objects** (an object with no row) can only come from the failure cases in decisions 2 and 4. A sweep that compares R2 keys with receipt rows is a follow-up. It needs either a firm member's session (in-app) or a new owner-approved credential.
- R2 keeps no deleted versions (no versioning documented). Deleted means gone, except from the owner's monthly exports, whose retention is an open owner question (STATUS).
- The firm's retention policy (ADR 0018 decision 7) names R2 as where its photos live.

**10. The yearly archive** gets each photo with `GET /api/photos/:id`, 5 at a time as today, instead of signed URLs. The bytes are the stored file byte for byte, so `SHA256SUMS` works as before. An archive of a few hundred receipts uses a few hundred Function requests.
- The README written into every archive describes the storage system for Rev. Proc. 97-22 §4.01(5) (`web/src/archive/buildArchive.ts`). Today it says the photo is in "a private storage bucket (Supabase Storage, encrypted at rest)", read "only through signed links that expire within 5 minutes". The web switch (rollout step 7) rewrites it to say: a private Cloudflare R2 bucket, encrypted at rest, read only through the app's photo service after the same access checks.

**11. Backups and the restore drill.**
- **Release 1 stays the monthly manual export** (ADR 0018 follow-up, 2026-12-08), now reading photos from R2 through the photo service. The restore check stays the same: retrieve, decrypt and verify an export.
- **The MVP backup** (ADR 0018 decision 3) is revisited, now that the photos already live in R2:
  - It was deferred because "R2 needs a card on file" (ADR 0018 follow-up, 2026-12-08). That reason goes away at rollout step 3. Meanwhile R2 becomes the only online copy of the photos, and the photo service's binding can delete anything in it. Whether to pull the backup forward is an open owner question when this record is accepted; it isn't decided here.
  - Options: a second bucket, ideally in another account (a same-account bucket shares the free 10 GB, decision 7), or the planned public-key-encrypted copy.
  - A bucket lock could guard against deletion, but it conflicts with deletion requests and the retention policy, so it isn't decided here.
  - The MVP restore drill then restores photos into R2.
- **The database rows** are still not backed up on the free plan, apart from the monthly export's `index.csv`. Unchanged.

**12. If R2 or the photo service is unavailable:**
- Uploads fail at upload step 3 (decision 4) and roll back as above, and staff try again later. The paper receipt stays the backstop, as in ADR 0015.
- Photos show a plain "Photo unavailable, try again later" message.
- Confirm stays blocked in practice, because the photo check before Confirm (#35) needs staff to see the photo. The database alone would still allow it, since `photo_stored_at` is set. The yearly archive stops and keeps no partial file, as today.
- After the move the app never reads from Supabase Storage, even while the old bucket waits to be retired (decision 6), so it never shows a copy that may have drifted.
- An outage that lasts beyond a day is noted in the journal. The firm is told to keep paper until it's over.

## Consequences
- **Gained:**
  - room for years of photos at near-zero cost;
  - no photo credentials anywhere;
  - RLS stays the single access check;
  - no CSP widening.
- **New parts to run:** the photo service, its secret and the R2 binding. A Pages deploy now ships server code too, from an owner-only path with its own tests and CI job.
- **Two stores to keep consistent:** `photo_stored_at` and R2. The service only ever sets the column after a successful put, and clears it before a delete. Orphans get a sweep later.
- **The database's photo checks** now rest on the service secret instead of on Postgres seeing the file. Narrower than the service-role key, but a new secret to guard.
- **Function requests are a daily cap.** Heavy browsing or archives near 100,000 requests a day would hit it; far above pilot use.
- **No ready-made usage alert** at this plan level. The monthly check is the alert until a scheduled Worker or a paid plan adds one.
- **Records to update when this is accepted:**
  - notes on ADR 0015 (photo storage), ADR 0018 (storage watch, backups) and ADR 0007;
  - the pilot contract (Storage, RLS, Upload order, the security definer list, grants), plus the sizing numbers if the photo size task changes them;
  - CLAUDE.md rule 8 (the photo service secret, owner-only file);
  - `supabase/CLAUDE.md` (storage rules, the security definer list) and `web/CLAUDE.md` (storage and signed-URL rules);
  - if a `_routes.json` is added: the owner-only lists in the root `CLAUDE.md`, `web/CLAUDE.md` and `lanes.toml`;
  - the runbook (deletion, monthly checklist, secret rotation);
  - manual-config (bucket; binding and secret on Production only; previews off; secret name; card; alert);
  - the privacy statement (R2 holds photos).
- **Revisit** if preview builds are ever turned on, if Function requests near the daily cap, R2 storage costs pass a few dollars a month, the firm needs app-level encryption (ADR 0005), or Cloudflare changes R2's free tier.

## Rollout, in order
Owner steps are done in dashboards, never with a CLI login. Lane tasks each get a spec and a PR.

| # | Who | Step |
|---|---|---|
| 1 | Owner | Accept this record (status Accepted), the pilot contract amendment, and notes on ADRs 0015 and 0018. |
| 2 | Web lane | Smaller stored photos task (`docs/tasks/2026-12-08-web-photo-size.md`). It can run now, in parallel with everything below. |
| 3 | Owner | In Cloudflare, with MFA on: add the card, enable R2, create the private `crinkl-receipts` bucket (`r2.dev` off, no custom domain, a location hint near us-east-2), and set up whatever usage alert is offered. Record names and settings in manual-config, never secrets. |
| 4 | Api lane | Migration: `photo_stored_at`, the `set_photo_stored` function and its private token-hash table, the first backfill from `storage.objects`, and the transitional policies (confirm: either check; delete: both). pgTAP tests. The owner applies it and sets the token hash in the SQL editor. |
| 5 | Owner PR | The photo service in `web/functions/` (owner-only), with unit tests on synthetic data and a CI job. Then, in the Pages dashboard, the R2 binding and the `PHOTO_SERVICE_TOKEN` secret, on Production only. Check routes (`/api/*` only) and CPU time after deploy. |
| 6 | Owner | If every existing photo is the owner's test data, delete those receipts now and skip step 8's copy (decision 6). |
| 7 | Web lane | Upload, view, delete and the yearly archive go through the photo service, with e2e tests against a mocked service. The archive README's storage text is rewritten (decision 10). Until the Supabase bucket is retired (step 11), a draft delete also removes a photo still in it. |
| 8 | Owner | Right after step 7 deploys: copy the remaining Supabase photos to R2, and check counts and hashes (decision 6). |
| 9 | Api lane | Final backfill from `storage.objects`, then policies use only `photo_stored_at`, and the Supabase bucket is closed to uploads. The owner applies it, and checks that no draft or confirmed receipt with a photo has `photo_stored_at` null. |
| 10 | Owner | Onboard the firm (Release 1) only after step 9. |
| 11 | Owner | The CSP drops the Supabase origin from `img-src`. Runbook (deletion with both prefixes, monthly checklist with R2 usage, secret rotation), manual-config, privacy statement, CLAUDE.md rule 8. After one yearly archive and a restore check from R2, empty and retire the Supabase bucket (api lane), and remove the extra Supabase delete call (web lane). |

## Smaller photos (separate task)
A stored photo of about 100–150 KB on iPhones, without losing readability, keeps the firm inside R2's free 10 GB for about three years, and cuts upload time on phones. It's a web-lane task on its own, independent of the move: `docs/tasks/2026-12-08-web-photo-size.md` (draft).
