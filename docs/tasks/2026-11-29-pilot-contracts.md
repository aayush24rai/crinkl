# Pilot contract: tables, storage, RLS, accounts, lanes

**Date:** 2026-11-29
**Status:** approved (owner scaffold PR, `docs/tasks/2026-11-29-pilot-scaffold.md`). Amended 2026-11-29 (#10 departures), 2026-12-01 (payment fields), 2026-12-02 (text limits, blank vendor, edit conflict, auto-crop, Help page) and 2026-12-03 (the Amex prefill rule as built in #18; stored-photo sizing and the photo check, #35; the public Licenses page, #36; the stored photo cropped to the detected receipt, #38), owner-approved.
**Applies to:** the api lane (`supabase/migrations/`, `supabase/tests/`) and the web lane (`web/`). Source: [ADR 0015](../decisions/0015-pilot-stack.md).

This is the shared contract both lanes build against. It is owner-only (`lanes.toml`, CODEOWNERS): a lane that needs it changed proposes the change in its PR description, and the owner edits this file.

## Amendments

- **2026-11-29, owner-approved:** #10's four departures, built in PR #10 ([spec](2026-11-29-pilot-schema.md), "Owner decisions during the session"): two indexes; the confirmed-photo lock trigger; its function, a second security definer function; versioning pinned off and archived objects ignored. See [Indexes](#indexes), [Storage](#storage) and the audit and lock triggers under [RLS and grants](#rls-and-grants).
- **2026-12-01, owner decision:** the payment fields `payment_method`, `card_last4` and `card_brand` on `receipts`. See [Payment fields](#payment-fields). Built in #16 (api lane: migration and pgTAP tests) and #15 (web lane); the migration was applied to the hosted project on 2026-12-01.
- **2026-12-01, owner decision:** two more OCR prefill rules for the payment fields: the last 4 right after a brand name, and `AMEX` or `AMERICAN EXPRESS` prefilling `credit_card`. See OCR prefill under [Who builds what](#who-builds-what). Built in #18, where Amex with `DEBIT` leaves the method null (owner, 2026-12-01, [spec](2026-12-01-web-ocr-quality.md)); the rule below now says so.
- **2026-12-02, owner decision (#25):** text limits. Firm and client names need a non-whitespace character and at most 200 characters; vendor at most 200. See [Tables](#tables). Migration `20261202120000_text_limits.sql`, applied to the hosted project on 2026-12-02 ([spec](2026-12-02-api-text-limits.md)).
- **2026-12-02, owner decision (#28):** a blank vendor is rejected: `vendor` is null or contains a non-whitespace character. Existing blank vendors, confirmed ones included, became null. See [Tables](#tables). Migration `20261202130000_vendor_not_blank.sql`, applied on 2026-12-02 after #26's web build was live ([spec](2026-12-02-api-empty-vendor.md)).
- **2026-12-02, owner decision (#27):** edit conflict on receipts, an optimistic check on `updated_at` in the client. No database change. See the web lane under [Who builds what](#who-builds-what) ([spec](2026-12-02-web-edit-conflict.md)).
- **2026-12-02, owner decision (#23):** auto-crop sets the area OCR reads only; the uploaded photo stays whole unless staff crop by hand. See [Upload order](#upload-order-web-lane) and the web lane ([spec](2026-12-02-web-auto-crop.md)). _Superseded 2026-12-03 by #38 (below): the stored photo is cropped to the detected receipt._
- **2026-12-02, owner decision (#24):** a public Help page at `/help`, the only page open in every sign-in state. See the web lane ([spec](2026-12-02-web-help-page.md)). _Since 2026-12-03, `/licenses` is open too (#36, below)._
- **2026-12-03, owner decision (#35):** the stored photo is sized for about 8 px per mm on the receipt (640 px across an assumed 80 mm receipt), with a 1600 px floor and a 4000 px cap on the long side, within the 2 MB bucket limit. Confirm needs a ticked "The photo shows the whole receipt and every number is readable" check, which is UI only and not stored. See [Storage](#storage) and the web lane ([spec](2026-12-03-web-legibility.md)).
- **2026-12-03, owner decision (#36):** a public Licenses page at `/licenses`, open in every sign-in state like `/help`, listing the third-party components shipped to the browser with their license texts. See the web lane ([spec](2026-12-03-web-licenses.md)).
- **2026-12-03, owner decision (#38, reversing the #23 entry above):** when the app finds the receipt and staff haven't cropped by hand, the stored photo is the detected paper box plus 4% of the photo on each side, clamped to the photo. A manual crop wins. The whole photo is stored only when nothing is found or staff choose "Use whole photo". Density is judged on the paper alone. OCR still reads the paper box plus 2%. See [Storage](#storage), [Upload order](#upload-order-web-lane) and the web lane ([spec](2026-12-03-web-crop-stored.md)).

## Tables

All in `public`. Every id is `uuid primary key default gen_random_uuid()` unless stated. Every table has `created_at timestamptz not null default now()`.

| Table | Columns | Notes |
|---|---|---|
| `firms` | `id`, `name text not null` | Written by the owner only. `firms_name_length_check`: `name ~ '[^[:space:]]' and char_length(name) <= 200` (#25). |
| `firm_members` | `firm_id uuid not null → firms`, `user_id uuid not null → auth.users on delete cascade`; PK `(firm_id, user_id)` | Written by the owner only (dashboard or migration). No role column: staff roles are an open question in the brief. |
| `clients` | `id`, `firm_id uuid not null → firms`, `name text not null`, `created_by uuid not null default auth.uid()`; `unique (id, firm_id)` | `clients_name_length_check`: `name ~ '[^[:space:]]' and char_length(name) <= 200`, on the raw value, so padding counts (#25). |
| `receipts` | `id`, `firm_id uuid not null`, `client_id uuid not null`, `vendor text`, `receipt_date date`, `total_cents bigint check (total_cents >= 0)`, `payment_method text`, `card_last4 text`, `card_brand text` (checks in [Payment fields](#payment-fields)), `status text not null default 'draft' check (status in ('draft', 'confirmed'))`, `storage_path text not null unique`, `created_by uuid not null default auth.uid()`, `updated_at timestamptz not null default now()` (set by a `before update` trigger, `security invoker`) | FK `(client_id, firm_id) → clients (id, firm_id)`, so a receipt can't point at another firm's client. Check `storage_path = firm_id::text || '/' || client_id::text || '/' || id::text || '.jpg'`. `vendor`, `receipt_date`, `total_cents` and the payment fields are nullable: OCR may find nothing and staff fill them in. A receipt can't be confirmed while `payment_method` is null. `vendor` is null or contains a non-whitespace character (`receipts_vendor_not_blank_check`, #28) and is at most 200 characters (`receipts_vendor_length_check`, #25). What `[[:space:]]` matches follows the database locale (ICU `en_US.UTF-8`, hosted and local). `draft` = prefilled, not yet checked by staff; `confirmed` = staff checked the fields. **A confirmed receipt is locked:** staff can no longer change it, delete it or its photo; the owner fixes it in the dashboard if needed. |
| `audit_log` | `id bigint generated always as identity primary key`, `firm_id uuid not null`, `actor uuid`, `table_name text not null`, `row_id uuid not null`, `action text not null check (action in ('insert', 'update', 'delete'))`, `at timestamptz not null default now()` | Append-only. Never stores receipt text, amounts or vendor names. No `created_at` (it has `at`). |

Money is integer cents. Single currency (USD) in the pilot.

### Payment fields

Owner decision 2026-12-01. All three are nullable `text` columns on `receipts`, enforced by check constraints:

| Column | Allowed values | Checks |
|---|---|---|
| `payment_method` | null, `cash`, `credit_card`, `debit_card`, `check`, `other`, `unknown` | `payment_method in (...)`; `status = 'draft' or payment_method is not null` (a receipt can't be confirmed while it's null) |
| `card_last4` | null or exactly 4 ASCII digits | `card_last4 ~ '^[0-9]{4}$'` (use `[0-9]`, not `\d`); `card_last4 is null or coalesce(payment_method in ('credit_card', 'debit_card'), false)` |
| `card_brand` | null, `visa`, `mastercard`, `amex`, `discover` | `card_brand in (...)`; `card_brand is null or coalesce(payment_method in ('credit_card', 'debit_card'), false)` |

- **NULL in checks:** a check passes when its expression is NULL. Without the `coalesce`, `payment_method in (...)` is NULL for a null method, so a card field with no method would be accepted. Keep the `coalesce` (or an explicit `payment_method is not null and ...`).
- **Never a full card number** (CLAUDE.md rule 3, ADR 0005). The 4-digit check makes a longer value impossible to store.
- Column-level insert and update grants (below). Locked once the receipt is confirmed, like the other fields: the update policy already allows only drafts.
- Never written to `audit_log`; its columns don't change.
- **Existing rows:** the migration first sets `payment_method = 'unknown'` on every confirmed receipt where it's null (the owner's test receipts on the hosted project), then adds the checks. It runs as `postgres`, so the audit trigger writes one `update` row per backfilled receipt with a null actor, and the `updated_at` trigger sets `updated_at` on those rows. Both are expected; the lock applies to staff, not to the owner's migration.

## Indexes

Beyond primary keys and unique constraints:
- `firm_members (user_id)`: every membership check looks up the user's firms. (#10, 2026-11-29.)
- `receipts (client_id, firm_id)`: the composite foreign key to `clients`. (#10, 2026-11-29.)
- `receipts (firm_id, client_id, card_last4)`: archive search by card. (Payment fields, 2026-12-01.)

## Storage

- One **private** bucket, `receipts`, created in a migration: `public = false`, `allowed_mime_types = ['image/jpeg']`, `file_size_limit = 2097152` (2 MB). Processed images are about 0.2–2 MB; a detected receipt is stored cropped to its box plus 4%, sized for about 8 px/mm on the paper (see the [crop-stored spec](2026-12-03-web-crop-stored.md), 2026-12-03).
- Object name: `{firm_id}/{client_id}/{receipt_id}.jpg`, the same string as `receipts.storage_path`.
- Reads use signed URLs that expire in **300 seconds or less**. No public URLs.
- An object exists only for a `draft` or `confirmed` receipt row with the same `storage_path`, and a confirmed receipt always has its object (except through a rare race between confirming and deleting the photo, a known #10 gap; see the 2026-11-29 journal). The policies enforce it: uploads need the draft row first; a row can be deleted only once its photo is gone; a receipt can be confirmed only once its photo exists.
- **Versioning stays off** (#10, 2026-11-29): the migration pins `versioning_status = 'DISABLED'` on the bucket. Every photo-exists check (`exists (select 1 from storage.objects o ...)`) also requires `o.archived_at is null and not o.is_delete_marker`, so an archived object or a delete marker never counts as a photo.
- **A confirmed receipt's photo is locked for every role** (#10, 2026-11-29). RLS alone can't do it: the Storage API checks an upsert against RLS before the photo exists, then writes later as `service_role`, which bypasses RLS (for example through a signed upload URL, valid for 2 hours). So a `before update` trigger on `storage.objects`, `receipts_lock_confirmed_photo`, rejects the update when the matching receipt (by old or new name) is confirmed. Drafts are untouched. Its function is described under "Security definer functions" below.
- Realtime is not used in the pilot (the CSP has no `wss:` origin).

## RLS and grants

Shared expressions (inline them, or put them in SQL functions that are `security invoker`):
- **aal2:** `(select auth.jwt() ->> 'aal') = 'aal2'`
- **member of firm F:** `F in (select firm_id from public.firm_members where user_id = (select auth.uid()))`

Every policy is `to authenticated` and includes **aal2**. RLS is enabled on every table.

| Table | select | insert | update | delete |
|---|---|---|---|---|
| `firms` | member of `id` | none | none | none |
| `firm_members` | `user_id = (select auth.uid())` (own rows only) | none | none | none |
| `clients` | member of `firm_id` | member of `firm_id` and `created_by = (select auth.uid())` | member of `firm_id` (using and with check); only `name` is updatable (column grant) | none in the pilot |
| `receipts` | member of `firm_id` | member of `firm_id`, `created_by = (select auth.uid())` and `status = 'draft'` | using: member of `firm_id` and `status = 'draft'`; with check: member of `firm_id` and (`status = 'draft'` or `exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = receipts.storage_path and o.archived_at is null and not o.is_delete_marker)`), so a receipt is confirmed only once its photo exists. Only `vendor`, `receipt_date`, `total_cents`, `payment_method`, `card_last4`, `card_brand`, `status` are updatable (column grant). Setting `confirmed` is the last edit. | member of `firm_id`, `status = 'draft'` and `not exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = receipts.storage_path and o.archived_at is null and not o.is_delete_marker)` (photo first, then row) |
| `audit_log` | none (the owner reads it in the dashboard) | none | none | none |
| `storage.objects`, bucket `receipts` | path segment 1 is a member firm and segment 2 is a client of that firm | a `receipts` row exists with `storage_path = name`, `status = 'draft'`, `created_by = (select auth.uid())`, in a member firm | none (no overwrite) | a `receipts` row exists with `storage_path = name` and `status = 'draft'`, in a member firm |

For storage, check `bucket_id = 'receipts'` in every policy and compare path segments as text, never by casting to uuid (Postgres doesn't promise to evaluate `bucket_id` first, and a bad cast raises an error). Always qualify the object's name as `objects.name` inside storage policies: `clients` and `firms` also have a `name` column, and an unqualified `name` in a subquery on them means *their* name. Example: `exists (select 1 from public.clients c where c.firm_id::text = (storage.foldername(objects.name))[1] and c.id::text = (storage.foldername(objects.name))[2])`. The `exists` checks on `receipts` and `storage.objects` run under the user's own RLS.

**Audit triggers:** `after insert or update or delete` row triggers on `clients` and `receipts` call one function, `private.audit_write()`. It is `security definer`, owned by `postgres`, `set search_path = ''`, lives in the `private` schema (not exposed through the Data API), and writes only `firm_id`, `auth.uid()`, the table name, the row id and the action. `EXECUTE` on it is revoked from `public`, `anon` and `authenticated`.

**Security definer functions:** there are exactly two (the second added by #10, 2026-11-29): `private.audit_write()` and `private.block_confirmed_photo_update()`, the confirmed-photo lock trigger's function. The lock function needs `security definer` because `service_role` has no `select` on `public.receipts`. It follows the same rules: owned by `postgres`, `set search_path = ''`, in `private`, `EXECUTE` revoked from `public`, `anon` and `authenticated`. Any further one needs an owner decision. The `updated_at` trigger function is `security invoker`, in `private`, with `EXECUTE` revoked the same way.

**Grants:** automatic grants are off in `crinkl-pilot`, so migrations grant explicitly:
- The local stack matches this: `supabase/config.toml` sets `auto_expose_new_tables = false`. Even with that setting, a fresh local database still grants `TRUNCATE`, `REFERENCES` and `TRIGGER` on new tables to `anon` and `authenticated` (checked 2026-11-29; `TRUNCATE` ignores RLS). So migrations `revoke all` on each new table from `anon` and `authenticated` before granting, which makes them correct whatever the setting.
- `authenticated`, the complete list for `public` tables: `select` on `firms` and `firm_members`; `select`, `insert (id, firm_id, name)` and `update (name)` on `clients`; `select`, `insert (id, firm_id, client_id, vendor, receipt_date, total_cents, payment_method, card_last4, card_brand, status, storage_path)`, `delete` and `update (vendor, receipt_date, total_cents, payment_method, card_last4, card_brand, status)` on `receipts`. Insert grants leave out `created_by`, `created_at` and `updated_at`, so their defaults always apply and can't be backdated or forged. Nothing on `audit_log`.
- `storage.objects` grants belong to the Supabase platform (they include `update` for `anon` and `authenticated`). Migrations don't change them; the RLS policies above are the only control there.
- `anon`: nothing on any `public` table or sequence. Migrations revoke all on `audit_log`'s identity sequence from `anon` and `authenticated`.
- Functions: `revoke execute on all functions in schema public from public, anon`, and for future functions `alter default privileges for role postgres revoke execute on functions from public` (no `in schema`: schema-level defaults can only add to the global ones) plus `alter default privileges for role postgres in schema public revoke execute on functions from anon`.
- No views. If one is ever added, it must be `with (security_invoker = true)`.
- GraphQL is not exposed (`supabase/config.toml` locally; the dashboard for the hosted project).

## Required tests (pgTAP, `supabase/tests/`)

Each table and the storage bucket:
- A member of firm A with an `aal2` session can do what the policy allows on firm A's rows.
- **Cross-firm:** that user can't read, insert, update or delete firm B's rows or objects.
- **aal1:** the same user with an `aal1` session is denied everything.
- **anon:** the `anon` role can read and write nothing in any table or in the bucket.

Plus:
- A user can't insert into `firm_members`, neither for their own firm nor for another firm.
- Grants are exactly the list above: pgTAP `table_privs_are` and `column_privs_are` for `anon` and `authenticated` on every `public` table, and `sequence_privs_are` on `audit_log`'s sequence. No grant tests on `storage.objects` (platform grants); its storage tests cover update/upsert and `anon` being denied.
- Inserting a `created_by`, `created_at` or `updated_at` value is denied.
- Updating `id`, `firm_id`, `client_id`, `storage_path`, `created_by` or `created_at` on receipts, or anything but `name` on clients, is denied.
- A `confirmed` receipt can't be updated (including back to `draft`) or deleted, and its photo can't be deleted or re-uploaded. The photo can't be updated even as `service_role` (the lock trigger), while a draft's photo still can.
- An archived object or a delete marker at a receipt's path doesn't count as its photo (confirm denied; row delete allowed). The bucket's `versioning_status` is `DISABLED`.
- Exactly two security definer functions exist outside the platform schemas: `private.audit_write()` and `private.block_confirmed_photo_update()`.
- An upload to a path with no matching draft row, or to another user's draft, is denied; deleting a draft's photo, then its row, works; deleting a draft row while its photo exists is denied.
- Confirming a receipt that has no photo is denied.
- A receipt can't reference another firm's client (FK), and a mismatched `storage_path` is rejected (check).
- `audit_log`: insert, update and delete on clients and receipts each write one row with the right actor and action; `authenticated` can't select, update or delete audit rows; no audit column holds a vendor, amount or text.
- No function in `public` is executable by `anon`: a query over `pg_proc` with `has_function_privilege('anon', oid, 'execute')`, so functions added later are covered too.

Payment fields (2026-12-01):
- `card_last4 = '1234'` is accepted with `credit_card` and with `debit_card`.
- Rejected values for `card_last4`: a 16-digit number such as `'4111111111111111'`, `'123'`, `'12345'`, `'abcd'`, `' 1234'`, `'12 34'`, `'1234'` followed by a newline, and non-ASCII digits such as `'١٢٣٤'`.
- `card_last4` and `card_brand` are each rejected with `cash`, `check`, `other`, `unknown` and a null method.
- Values outside the lists are rejected for `payment_method` and `card_brand`.
- Confirming a receipt with a null `payment_method` is rejected; inserting a draft with it null works.
- On a confirmed receipt, updating `payment_method`, `card_last4` or `card_brand` is denied.
- The grant tests (`column_privs_are`) include the three columns for insert and update.
- The backfill: a confirmed receipt with a null method ends up `unknown`.
- The index on `receipts (firm_id, client_id, card_last4)` exists.

Text limits and blank vendor (2026-12-02): `08_text_limits.test.sql` and `09_vendor_not_blank.test.sql` (200 accepted, 201 rejected with the named check, whitespace-only names and blank vendors rejected, characters counted rather than bytes, the blank-vendor conversion).

## Staff accounts (no email in the pilot)

- **Onboarding, in this order (owner):**
  1. Create the user in the Supabase dashboard with a temporary password, marked confirmed, with **no** `firm_members` row yet. Hand the password over out of band; it should be used within hours.
  2. The staff member signs in and enrolls TOTP **with the owner present or on a call**.
  3. The owner checks in the dashboard that the user has exactly one verified factor, created just now.
  4. The owner signs out the user's other sessions, then adds the `firm_members` row.
- Until step 4 a signed-in user sees no tenant data (RLS), so someone who saw the temporary password and enrolled their own factor gets nothing; step 3 catches it.
- No invite, magic-link, sign-up, password-reset or email-change flows exist.
- **First login (web lane):** sign in with email and the temporary password → if the user has no verified TOTP factor, **required** TOTP enrollment and verification (the session reaches `aal2`) → **required** password change with `auth.updateUser({ password, current_password })` (at least 12 characters; the current password is the temporary one, because `require_current_password` is on), which then sets `user_metadata.password_changed_at` and calls `auth.signOut({ scope: 'others' })`, ending any session that used the temporary password. A user with a verified factor but no `password_changed_at` goes to the password change before anything else.
- Every tenant route requires an `aal2` session and `password_changed_at`. `user_metadata` is writable by the user, so `password_changed_at` is only a UX gate; the security boundary is `aal2` in RLS.
- A **change-password** page for signed-in `aal2` users. It asks for the current password too, and signs out other sessions afterwards.
- **Lost device or password:** the owner removes the user's `firm_members` rows, deletes **all** their factors, signs out all their sessions, sets a new temporary password and clears `password_changed_at`; then onboarding steps 2–4 again.
- One factor per user (`max_enrolled_factors = 1`), so a stolen session can't add a second, hidden factor alongside the real one. It can still replace the real factor, which shows up as a lockout and goes through the reset above.
- Email change: there is no UI for it. On the server a change stays pending until confirmed through both addresses (`double_confirm_changes`, checked locally 2026-11-29: `email` unchanged, `email_change` pending), and the pilot sends no email, so it never completes. The hosted project keeps "Secure email change" on.
- **Offboarding:** the owner deletes the user (their `firm_members` rows and factors go with them) and signs out all their sessions.

## Upload order (web lane)

1. Process the photo in the browser (shrink, black and white, contrast, manual crop, re-encode to JPEG; re-encoding strips EXIF and GPS). If processing fails, reject the photo. The raw photo is never uploaded.
2. Generate `receipt_id` with `crypto.randomUUID()`.
3. Insert the `receipts` row as `draft` with its `storage_path`.
4. Upload the processed JPEG to that path (no upsert).
5. Run OCR on the reading area (the detected receipt box plus 2%, or the whole photo; a manual crop replaces it) and save the prefilled fields (vendor, date, total, payment method, card brand, card last 4); staff fix them, choose a payment method, and set `confirmed`, which locks the receipt.
6. If the upload fails, delete the row. If the photo did land (the error came after the write), delete the photo first, then the row.

**Deleting a draft:** delete the photo first, then the row (the storage delete policy needs the draft row). A confirmed receipt can't be deleted by staff.

## Who builds what

- **api lane** (`supabase/migrations/`, `supabase/tests/`): every table, constraint, grant, RLS policy, the bucket and its storage policies, the audit trigger, and every test above. Runs `supabase test db` locally (Docker).
  - Payment fields (2026-12-01): a new migration with the three columns, their checks, the backfill, the index and the grants, plus the payment-field tests above.
  - Also in that PR: the delete-marker test (a delete marker at a receipt's path doesn't count as its photo). #10's migration checks it, but #10 tested only the archived-object case.
- **web lane** (`web/`, except owner-only files):
  - Routes: sign-in; first login (TOTP enrollment, then password change); MFA verify on later sign-ins; change password; clients; capture; archive (search and filter by client, vendor, date, status, and from 2026-12-01 payment method, card brand and card last 4). No email-based flows.
  - Photo processing and the EXIF-stripping test (a synthetic fixture with EXIF comes out without it).
  - OCR prefill in the browser with the self-hosted PP-OCR models and runtime (ADR 0016, `web/CLAUDE.md`).
  - Signed URLs of 300 seconds or less.
  - A Playwright spec proving the app requests no origin other than itself and Supabase.
  - TypeScript types written by hand from this contract until `supabase gen types` can run against the api lane's migrations.
  - Payment fields (2026-12-01):
    - **Review screen:** a payment method select. Brand and last 4 are hidden and cleared when the method is `cash`, `check`, `other` or `unknown`. Confirm is disabled while the method is empty. Last 4 accepts exactly 4 digits.
    - **OCR prefill:** `CASH` → `cash`, `CREDIT` → `credit_card`, `DEBIT` → `debit_card`; more than one of these words gives null. Brand from `VISA`, `MASTERCARD` or `MC`, `AMEX` or `AMERICAN EXPRESS`, `DISCOVER`; more than one brand gives null. When the brand is Amex (owner decision 2026-12-01): with no method word, or with only `CREDIT` → `credit_card`; with `DEBIT`, `CASH`, or more than one method word → null, and staff choose (as built in #18). Any other brand alone doesn't choose credit or debit; staff choose. Last 4 from a masked run (`X`, `*` or `#`, then 4 digits, as in `XXXX1234`), or (owner decision 2026-12-01) from exactly 4 digits that follow a brand name after whitespace only, on the same line (as in `AMERICAN EXPRESS 1234`), with no digit, `.` or `,` anywhere later on that line (so `AMEX 1234 25.00` gives no last 4). Two different last 4s give null. Only the 4 digits are kept. When OCR finds a brand or last 4 but no method, the form shows them and asks staff to choose credit or debit; they are saved only with a card method, because the database rejects them otherwise. OCR text is never stored or logged.
    - **Archive:** filters by payment method, card brand and card last 4.
    - Types in `web/src/lib/types.ts`, and unit tests for the prefill parser on synthetic strings only.
  - Text limits (2026-12-02, #26): client name and vendor inputs have `maxLength` 200 and are trimmed before saving; an empty client name sends no insert; a blank vendor is sent as null, never `''`; a `23514` error shows a constant plain message that never repeats the typed value or PostgREST's `details`.
  - Edit conflict (2026-12-02, #27): `saveDraft` filters on `id`, `status = 'draft'` and the loaded `updated_at`. When no row is updated, staff see "This was changed somewhere else. Reload to see the latest." and keep what they typed. After a save the page holds the returned row. Checked in the client only, so it guards against accidents, not a hostile client.
  - Auto-crop (2026-12-02, #23; stored crop 2026-12-03, #38): when a photo is added, the app finds the receipt in a small in-memory copy. OCR reads the box plus 2%. The uploaded photo is the box plus 4% of the photo on each side, clamped; staff see this "Kept area" outlined before upload. A manual crop applies to both. When detection is unsure, fails or takes over 10 s, or staff choose "Use whole photo", OCR reads the whole photo and the whole photo is stored.
  - Legibility (2026-12-03, #35): the stored photo is sized for about 8 px/mm across the paper, within a 1600 px floor, a 4000 px cap and the 2 MB limit. Confirm needs the ticked photo check (UI only, not stored).
  - Licenses (2026-12-03, #36): `/licenses` opens without signing in, like `/help`. It makes no table queries, and its texts are a same-origin lazy chunk.
  - Help (2026-12-02, #24): `/help` opens without signing in. It makes no table queries, shows no firm data, and has no names, email addresses, phone numbers or URLs.
- **owner:**
  - The hosted project's auth settings in the dashboard: sign-ups off, anonymous sign-ins off, OAuth off, TOTP on with at most 1 factor per user, secure password change off, require current password on, minimum password length 12, GraphQL off. The Supabase AI assistant and any data sharing with AI providers off in the organization settings.
  - Onboarding staff in the order above; resetting lost factors and passwords; offboarding; fixing or removing confirmed receipts in the dashboard when needed.
  - Applying migrations to `crinkl-pilot` from `main` after merge.
  - Dependencies, `supabase/config.toml`, `web/public/_headers`, the Cloudflare Pages project.
  - The steps for all of the above are in [docs/runbook.md](../runbook.md).
