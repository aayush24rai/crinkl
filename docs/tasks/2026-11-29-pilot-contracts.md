# Pilot contract: tables, storage, RLS, accounts, lanes

**Date:** 2026-11-29
**Status:** approved (owner scaffold PR, `docs/tasks/2026-11-29-pilot-scaffold.md`)
**Applies to:** the api lane (`supabase/migrations/`, `supabase/tests/`) and the web lane (`web/`). Source: [ADR 0015](../decisions/0015-pilot-stack.md).

This is the shared contract both lanes build against. It is owner-only (`lanes.toml`, CODEOWNERS): a lane that needs it changed proposes the change in its PR description, and the owner edits this file.

## Tables

All in `public`. Every id is `uuid primary key default gen_random_uuid()` unless stated. Every table has `created_at timestamptz not null default now()`.

| Table | Columns | Notes |
|---|---|---|
| `firms` | `id`, `name text not null` | Written by the owner only. |
| `firm_members` | `firm_id uuid not null → firms`, `user_id uuid not null → auth.users on delete cascade`; PK `(firm_id, user_id)` | Written by the owner only (dashboard or migration). No role column: staff roles are an open question in the brief. |
| `clients` | `id`, `firm_id uuid not null → firms`, `name text not null`, `created_by uuid not null default auth.uid()`; `unique (id, firm_id)` | |
| `receipts` | `id`, `firm_id uuid not null`, `client_id uuid not null`, `vendor text`, `receipt_date date`, `total_cents bigint check (total_cents >= 0)`, `status text not null default 'draft' check (status in ('draft', 'confirmed'))`, `storage_path text not null unique`, `created_by uuid not null default auth.uid()`, `updated_at timestamptz not null default now()` (set by a `before update` trigger, `security invoker`) | FK `(client_id, firm_id) → clients (id, firm_id)`, so a receipt can't point at another firm's client. Check `storage_path = firm_id::text || '/' || client_id::text || '/' || id::text || '.jpg'`. `vendor`, `receipt_date`, `total_cents` are nullable: OCR may find nothing and staff fill them in. `draft` = prefilled, not yet checked by staff; `confirmed` = staff checked the fields. **A confirmed receipt is locked:** staff can no longer change it, delete it or its photo; the owner fixes it in the dashboard if needed. |
| `audit_log` | `id bigint generated always as identity primary key`, `firm_id uuid not null`, `actor uuid`, `table_name text not null`, `row_id uuid not null`, `action text not null check (action in ('insert', 'update', 'delete'))`, `at timestamptz not null default now()` | Append-only. Never stores receipt text, amounts or vendor names. No `created_at` (it has `at`). |

Money is integer cents. Single currency (USD) in the pilot.

## Storage

- One **private** bucket, `receipts`, created in a migration: `public = false`, `allowed_mime_types = ['image/jpeg']`, `file_size_limit = 2097152` (2 MB). Processed images are about 100–300 KB.
- Object name: `{firm_id}/{client_id}/{receipt_id}.jpg`, the same string as `receipts.storage_path`.
- Reads use signed URLs that expire in **300 seconds or less**. No public URLs.
- An object exists only for a `draft` or `confirmed` receipt row with the same `storage_path`, and a confirmed receipt always has its object. The policies enforce it: uploads need the draft row first; a row can be deleted only once its photo is gone; a receipt can be confirmed only once its photo exists.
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
| `receipts` | member of `firm_id` | member of `firm_id`, `created_by = (select auth.uid())` and `status = 'draft'` | using: member of `firm_id` and `status = 'draft'`; with check: member of `firm_id` and (`status = 'draft'` or `exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = receipts.storage_path)`), so a receipt is confirmed only once its photo exists. Only `vendor`, `receipt_date`, `total_cents`, `status` are updatable (column grant). Setting `confirmed` is the last edit. | member of `firm_id`, `status = 'draft'` and `not exists (select 1 from storage.objects o where o.bucket_id = 'receipts' and o.name = receipts.storage_path)` (photo first, then row) |
| `audit_log` | none (the owner reads it in the dashboard) | none | none | none |
| `storage.objects`, bucket `receipts` | path segment 1 is a member firm and segment 2 is a client of that firm | a `receipts` row exists with `storage_path = name`, `status = 'draft'`, `created_by = (select auth.uid())`, in a member firm | none (no overwrite) | a `receipts` row exists with `storage_path = name` and `status = 'draft'`, in a member firm |

For storage, check `bucket_id = 'receipts'` in every policy and compare path segments as text, never by casting to uuid (Postgres doesn't promise to evaluate `bucket_id` first, and a bad cast raises an error). Always qualify the object's name as `objects.name` inside storage policies: `clients` and `firms` also have a `name` column, and an unqualified `name` in a subquery on them means *their* name. Example: `exists (select 1 from public.clients c where c.firm_id::text = (storage.foldername(objects.name))[1] and c.id::text = (storage.foldername(objects.name))[2])`. The `exists` checks on `receipts` and `storage.objects` run under the user's own RLS.

**Audit triggers:** `after insert or update or delete` row triggers on `clients` and `receipts` call one function, `private.audit_write()`. It is `security definer`, owned by `postgres`, `set search_path = ''`, lives in the `private` schema (not exposed through the Data API), and writes only `firm_id`, `auth.uid()`, the table name, the row id and the action. `EXECUTE` on it is revoked from `public`, `anon` and `authenticated`. This is the only `security definer` function in the pilot. The `updated_at` trigger function is `security invoker`, in `private`, with `EXECUTE` revoked the same way.

**Grants:** automatic grants are off in `crinkl-pilot`, so migrations grant explicitly:
- The local stack matches this: `supabase/config.toml` sets `auto_expose_new_tables = false`. Even with that setting, a fresh local database still grants `TRUNCATE`, `REFERENCES` and `TRIGGER` on new tables to `anon` and `authenticated` (checked 2026-11-29; `TRUNCATE` ignores RLS). So migrations `revoke all` on each new table from `anon` and `authenticated` before granting, which makes them correct whatever the setting.
- `authenticated`, the complete list for `public` tables: `select` on `firms` and `firm_members`; `select`, `insert (id, firm_id, name)` and `update (name)` on `clients`; `select`, `insert (id, firm_id, client_id, vendor, receipt_date, total_cents, status, storage_path)`, `delete` and `update (vendor, receipt_date, total_cents, status)` on `receipts`. Insert grants leave out `created_by`, `created_at` and `updated_at`, so their defaults always apply and can't be backdated or forged. Nothing on `audit_log`.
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
- A `confirmed` receipt can't be updated (including back to `draft`) or deleted, and its photo can't be deleted or re-uploaded.
- An upload to a path with no matching draft row, or to another user's draft, is denied; deleting a draft's photo, then its row, works; deleting a draft row while its photo exists is denied.
- Confirming a receipt that has no photo is denied.
- A receipt can't reference another firm's client (FK), and a mismatched `storage_path` is rejected (check).
- `audit_log`: insert, update and delete on clients and receipts each write one row with the right actor and action; `authenticated` can't select, update or delete audit rows; no audit column holds a vendor, amount or text.
- No function in `public` is executable by `anon`: a query over `pg_proc` with `has_function_privilege('anon', oid, 'execute')`, so functions added later are covered too.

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

1. Process the photo in the browser (shrink, black and white, contrast, crop, re-encode to JPEG; re-encoding strips EXIF and GPS). If processing fails, reject the photo. The raw photo is never uploaded.
2. Generate `receipt_id` with `crypto.randomUUID()`.
3. Insert the `receipts` row as `draft` with its `storage_path`.
4. Upload the processed JPEG to that path (no upsert).
5. Run OCR and save the prefilled fields; staff fix them and set `confirmed`, which locks the receipt.
6. If the upload fails, delete the row. If the photo did land (the error came after the write), delete the photo first, then the row.

**Deleting a draft:** delete the photo first, then the row (the storage delete policy needs the draft row). A confirmed receipt can't be deleted by staff.

## Who builds what

- **api lane** (`supabase/migrations/`, `supabase/tests/`): every table, constraint, grant, RLS policy, the bucket and its storage policies, the audit trigger, and every test above. Runs `supabase test db` locally (Docker).
- **web lane** (`web/`, except owner-only files):
  - Routes: sign-in; first login (TOTP enrollment, then password change); MFA verify on later sign-ins; change password; clients; capture; archive (search and filter by client, vendor, date, status). No email-based flows.
  - Photo processing and the EXIF-stripping test (a synthetic fixture with EXIF comes out without it).
  - Tesseract.js prefill with the self-hosted assets (`web/CLAUDE.md`).
  - Signed URLs of 300 seconds or less.
  - A Playwright spec proving the app requests no origin other than itself and Supabase.
  - TypeScript types written by hand from this contract until `supabase gen types` can run against the api lane's migrations.
- **owner:**
  - The hosted project's auth settings in the dashboard: sign-ups off, anonymous sign-ins off, OAuth off, TOTP on with at most 1 factor per user, secure password change off, require current password on, minimum password length 12, GraphQL off. The Supabase AI assistant and any data sharing with AI providers off in the organization settings.
  - Onboarding staff in the order above; resetting lost factors and passwords; offboarding; fixing or removing confirmed receipts in the dashboard when needed.
  - Applying migrations to `crinkl-pilot` from `main` after merge.
  - Dependencies, `supabase/config.toml`, `web/public/_headers`, the Cloudflare Pages project.
