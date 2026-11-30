# Task: Pilot database schema, RLS, storage and pgTAP tests (api lane)

**Date:** 2026-11-29
**Status:** approved (owner approved the plan in the api lane session, 2026-11-29, including both indexes)
**Risk:** high. It sets the tenant isolation, auth (aal2), storage and grant model that every pilot user's data relies on.

## Goal
Build the pilot database exactly as [the pilot contract](2026-11-29-pilot-contracts.md) specifies, and prove it with pgTAP on the local stack. That means the tables, the private `receipts` bucket and its storage policies, explicit grants (revoke all first, then grant), the audit trigger, the onboarding rule (no membership means no data) and the locked-receipt rule. Done means `supabase db reset` and `supabase test db` pass locally, and one PR from `api/pilot-schema` is open for the owner. Nothing is applied to the hosted project.

## Context
- `docs/tasks/2026-11-29-pilot-contracts.md`: the source of truth for tables, storage, RLS, grants, the audit trigger and the required tests. Owner-only.
- `docs/decisions/0015-pilot-stack.md`: the pilot stack and its rules.
- `supabase/CLAUDE.md`: the api lane's rules and commands.
- `supabase/config.toml`: local stack settings, owner-only and read only here. `auto_expose_new_tables = false`, `[api] schemas = ["public"]`, Postgres 17, `max_enrolled_factors = 1`.
- `web/package.json`: pins the Supabase CLI at 3.1.0. Install it with `npm --prefix web ci`.
- Files this task creates:
  - `supabase/migrations/20261129120000_pilot_schema.sql`
  - `supabase/tests/01_api_surface.test.sql` through `06_audit.test.sql`
- Addition to the contract, approved by the owner: indexes on `firm_members (user_id)` (membership lookups in every policy) and `receipts (client_id, firm_id)` (the composite FK).
- Constraints:
  - Only synthetic test data.
  - No `supabase login`, `link`, `db push` or `config push`.
  - No service-role key and no database password.
  - Migrations are append-only once merged.

## Out of scope
- Everything outside `supabase/migrations/`, `supabase/tests/` and this spec, including `supabase/config.toml`, `supabase/seed.sql`, the web app, STATUS.md and the journal. Updates to STATUS.md and the journal are proposed to the owner instead.
- Grants on `storage.objects`, which belong to the platform.
- The hosted project `crinkl-pilot`.

## Verification
Run from the repo root with Docker running: `web/node_modules/.bin/supabase db reset`, then `web/node_modules/.bin/supabase test db`.

- [x] `supabase db reset` applies the migration to an empty database without errors.
- [x] `supabase test db` reports `All tests successful`. The summary is pasted in the PR.
- [x] Per table (`firms`, `firm_members`, `clients`, `receipts`, `audit_log`) and the `receipts` bucket:
  - [x] A member of firm A with an aal2 session can do what the policy allows on firm A's rows.
  - [x] Cross-firm: that member can't read, insert, update or delete firm B's rows or objects.
  - [x] aal1: the same user is denied everything.
  - [x] anon can read and write nothing.
- [x] A user can't insert into `firm_members`, either for their own firm or for another firm.
- [x] Grants:
  - [x] `table_privs_are` and `column_privs_are` for `anon` and `authenticated` match the contract's list on every `public` table.
  - [x] `sequence_privs_are` on `audit_log_id_seq` shows no privileges for either role.
- [x] Inserting `created_by`, `created_at` or `updated_at` is denied.
- [x] Updating these columns is denied:
  - [x] on `receipts`: `id`, `firm_id`, `client_id`, `storage_path`, `created_by` or `created_at`;
  - [x] on `clients`: anything but `name`.
- [x] A confirmed receipt:
  - [x] can't be updated, including back to `draft`, and can't be deleted;
  - [x] its photo can't be deleted or re-uploaded.
- [x] Storage uploads and deletes:
  - [x] An upload with no matching draft row is denied.
  - [x] An upload to another user's draft is denied.
  - [x] Deleting a draft's photo and then its row works.
  - [x] Deleting a draft row while its photo exists is denied.
  - [x] Object update and upsert are denied.
- [x] Confirming a receipt with no photo is denied. Confirming one that has its photo works.
- [x] Edge cases:
  - [x] A receipt that references another firm's client fails the FK (`23503`).
  - [x] A receipt with a mismatched `storage_path` fails the check (`23514`).
- [x] `audit_log`:
  - [x] Each insert, update and delete on `clients` and `receipts` writes exactly one row with the right actor, action, table and row id.
  - [x] `authenticated` can't select, update or delete audit rows.
  - [x] No audit row contains a vendor name or an amount.
- [x] A `pg_proc` query using `has_function_privilege('anon', oid, 'execute')` finds no function in `public` that `anon` can execute.
- [x] Onboarding: an aal2 user with no `firm_members` row sees no rows anywhere, and can't create a client, a receipt or an object.
- [x] RLS is enabled on all five tables.
- [x] The only security definer functions outside the platform schemas are `private.audit_write` and `private.block_confirmed_photo_update` (owner decision below).
- [x] Confirmed-photo lock: `service_role` (which the Storage API writes as) and the owner can't update or upsert a confirmed receipt's photo. `service_role` can still replace a draft's photo.
- [x] Versioning: the bucket has `versioning_status = 'DISABLED'`, and an archived object doesn't count as a receipt's photo.
- [x] Mutation checks: weakening each of these on the local database makes at least one test fail. The policies weakened were storage insert without the draft check, `receipts_delete` without membership, `receipts_delete` without `status = 'draft'`, and `receipts_update` without the archived check. A policy without aal2 is caught by the catalog test. Dropping the lock trigger also makes a test fail. The membership check in the storage delete policy is redundant (its `receipts` subquery already runs under the user's RLS), so removing it changes no behaviour.
- [x] Must not change:
  - [x] `git diff --name-only main` lists only `supabase/migrations/`, `supabase/tests/` and this spec, so the CI `lane-scope` check passes.
  - [ ] The existing CI jobs (`checks`, `web`, `lane-scope`, `gitleaks`, `data-files`) stay green on the PR.

## Owner decisions during the session (2026-11-29)
These depart from the pilot contract. The owner will amend the contract.
- **Confirmed-photo lock.** The security review found a gap. The Storage API checks an upsert against RLS before the photo exists, then writes later as `service_role`, which bypasses RLS, for example through a 2-hour signed upload URL. So a member could replace a confirmed receipt's photo. The fix is a `before update` trigger on `storage.objects` (bucket `receipts`) that rejects the update when the matching receipt is confirmed, for every role. Drafts are untouched.
- **A second security definer function.** The trigger function `private.block_confirmed_photo_update()` is security definer, because `service_role` has no `SELECT` on `public.receipts`. It is owned by `postgres`, uses `search_path = ''`, and has `EXECUTE` revoked.
- **Versioning hardening.** The photo-exists checks ignore archived objects and delete markers, and the bucket pins `versioning_status = 'DISABLED'`.
- **Not tested locally:** the real Storage API upload and upsert path. The web lane's real uploads and the owner's hosted test confirm that draft uploads still work.

## Open questions
None.
