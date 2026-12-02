# Task: Payment fields on receipts (api lane)

**Date:** 2026-12-01
**Status:** approved (owner approved the plan in the api lane session, 2026-12-01, including the backfill test)
**Risk:** high. A database migration on a table holding client data, applied to the hosted project with existing rows; it adds card data (last 4 only) and changes grants.

## Goal
Add `payment_method`, `card_last4` and `card_brand` to `public.receipts` exactly as the [pilot contract](2026-11-29-pilot-contracts.md#payment-fields) specifies, in a new migration, and prove it with pgTAP. Also add the delete-marker test the docs review moved to this lane. Done means `supabase db reset` and `supabase test db` pass locally and one PR from `api/payment-fields` is open for the owner. Nothing is applied to the hosted project.

## Context
- `docs/tasks/2026-11-29-pilot-contracts.md`: the source of truth. Sections "Payment fields", "Indexes", "RLS and grants" (grant lists) and "Required tests" (payment fields, and the delete-marker case). Owner-only.
- `docs/tasks/2026-12-01-payment-fields-docs.md`: the owner docs task that amended the contract and moved the delete-marker test here.
- `supabase/CLAUDE.md`: api lane rules and commands.
- `supabase/migrations/20261129120000_pilot_schema.sql`: the merged migration (never edited). The `receipts` table, the `receipts_update` policy (only drafts are updatable), the audit and `updated_at` triggers, the photo-exists checks with `archived_at is null and not o.is_delete_marker`.
- Files this task creates or changes:
  - `supabase/migrations/20261201120000_payment_fields.sql` (new): columns and checks, backfill, the confirm check, the index, the column grants, in that order.
  - `supabase/tests/07_payment_fields.test.sql` (new): the payment-field tests and the backfill test.
  - `supabase/tests/01_api_surface.test.sql`: `columns_are` and `column_privs_are` gain the three columns.
  - `supabase/tests/02`–`06`: the shared fixture block gives confirmed rows a payment method (the new confirm check rejects them otherwise).
  - `supabase/tests/04_receipts.test.sql`: confirming sets a method; the delete-marker test.
- **Backfill test (owner-approved):** inside the test's transaction, drop the three columns (`cascade`), insert a confirmed receipt, re-execute this migration's statements from `supabase_migrations.schema_migrations.statements`, and check the row is `unknown`, one audit `update` row with a null actor was written, and `updated_at` moved. Fallback if the CLI doesn't record statements locally: run a copy of the backfill and the confirm check, and say so in the PR.
- Constraints: synthetic test data only; no `supabase login`, `link`, `db push` or `config push`; no service-role key or database password; no new functions, policies or views.

## Out of scope
- The web lane's work (review screen, OCR prefill, archive filters, types).
- The hosted project `crinkl-pilot`.
- Everything outside `supabase/migrations/`, `supabase/tests/` and this spec, including `docs/STATUS.md` and the journal (proposed to the owner in the PR instead).
- #10's known gaps.

## Verification
Run from the repo root with Docker running: `web/node_modules/.bin/supabase db reset`, then `web/node_modules/.bin/supabase test db`.

- [x] `supabase db reset` applies both migrations to an empty database without errors.
- [x] `supabase test db` reports `All tests successful`; the summary is pasted in the PR.
- [x] `card_last4 = '1234'` is accepted with `credit_card` and with `debit_card`.
- [x] Edge case: `card_last4` values `'4111111111111111'`, `'123'`, `'12345'`, `'abcd'`, `' 1234'`, `'12 34'`, `'1234'` plus a newline and `'١٢٣٤'` are each rejected by `receipts_card_last4_check` (`23514`).
- [x] Edge case: `card_last4` and `card_brand` are each rejected with `cash`, `check`, `other`, `unknown` and a null method.
- [x] Values outside the lists are rejected for `payment_method` and `card_brand`.
- [x] Confirming a receipt (with its photo) while `payment_method` is null is rejected by `receipts_confirmed_payment_method_check`; inserting a draft with it null works.
- [x] On a confirmed receipt, updating `payment_method`, `card_last4` or `card_brand` changes no row.
- [x] `column_privs_are`: `authenticated` has `SELECT, INSERT, UPDATE` on the three columns; `anon` has nothing. `columns_are` lists them.
- [x] Backfill: a confirmed receipt with a null method ends up `unknown`, with one audit `update` row (null actor) and a moved `updated_at`.
- [x] The index on `receipts (firm_id, client_id, card_last4)` exists.
- [x] Delete marker: a delete marker at a draft's path doesn't count as its photo (confirm denied; row delete allowed).
- [x] Mutation checks on the local database: removing the `coalesce` from a card check, and dropping the confirm check, each make at least one test fail.
- [x] Must not change: every existing test in `01`–`06` still passes (only fixtures, counts and the confirm step change); the security definer set, policies and table grants are unchanged.
- [x] Must not change: `git diff --name-only main` lists only `supabase/migrations/`, `supabase/tests/` and this spec; the merged migration is unchanged.
- [ ] PR opened from `api/payment-fields`; the reviewer and security-reviewer subagents ran first. Reviewer: APPROVE, 1 should-fix (rollout order, in the PR description) and 6 nits; fixed the stale comment, the two d2 confirms now set a method, a reset note on the backfill test, and two insert tests (OCR prefill with card fields; a full card number rejected). Kept the `pg_temp` grant: the default privileges revoke `EXECUTE` from `public`, and the first run failed without it. Security reviewer: PASS, two low notes (rollout order; owner SQL-editor errors show row values), both in the PR description.
- [x] Mutation checks also run: the backfill removed (44 of 45 fail) and `\d` instead of `[0-9]` (the Arabic-Indic digits case fails).

## Open questions
None.
