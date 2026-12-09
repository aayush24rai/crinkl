# Task: `receipts.confirmed_at` and a `receipt_date` range check (api lane)

**Date:** 2026-12-08
**Status:** done (owner approved the plan in the api lane session, 2026-12-08: backfill from the audit log, falling back to `updated_at`)
**Risk:** high. A database migration that adds a column, two triggers and a check, and backfills locked confirmed receipts on the hosted project.

## Goal
Follow-ups from #39 ([spec](2026-12-03-web-yearly-archive.md), D1 and "Known limits"). One new migration:

1. **`receipts.confirmed_at timestamptz`**, null for drafts, set by a trigger the moment `status` changes from `draft` to `confirmed`. Clients can never set it: no insert or update column grant, and the trigger overrides any value. Once set, it stays locked like the other fields of a confirmed receipt.
   - **Backfill** of existing confirmed rows: the `at` of the receipt's last `audit_log` `update` row with a non-null actor (staff can't change a confirmed receipt, so that row is the confirmation), else `updated_at`. Both are approximate: the audit row and `updated_at` are the transaction time of that write, and `updated_at` was moved on some confirmed rows by the #16 and #28 backfills. The migration comment says so.
2. **`receipt_date` range:** when set, it must be between `2000-01-01` and UTC today plus 1 day, inclusive, at insert or update time.

Done means `supabase db reset` and `supabase test db` pass locally and one PR from `api/confirmed-at` is open for the owner. Nothing is applied to the hosted project.

## Design
- **Column:** `confirmed_at timestamptz`, nullable. No grants beyond the existing table-level `select`.
- **Backfill**, before any new trigger exists:
  - `receipts_set_updated_at` is disabled around the backfill and enabled again, so `updated_at` doesn't move a third time (it is the `updated_at` column of the #39 archive index). The audit trigger stays on: one `update` audit row with a null actor per backfilled receipt, as in #16 and #28.
- **Check** `receipts_confirmed_at_check`: `(status = 'confirmed') = (confirmed_at is not null)`, validated after the backfill.
- **`private.set_confirmed_at()`**, `security invoker`, `set search_path = ''`, `EXECUTE` revoked from `public`, `anon`, `authenticated`. Trigger `receipts_set_confirmed_at`, `before insert or update`, for each row:
  - `new.status = 'draft'` → `confirmed_at := null` (also when the owner un-confirms a receipt in the dashboard).
  - becoming confirmed (insert, or `old.status = 'draft'`) → `confirmed_at := now()`.
  - staying confirmed → `confirmed_at := old.confirmed_at`, for every role, `postgres` included.
- **`receipt_date` range: a trigger, not a CHECK.**
  - A CHECK with `current_date` is wrong here: Postgres assumes CHECK expressions are immutable (it re-checks them on restore, `VALIDATE` and table rewrites), and `current_date` depends on the session `TimeZone`, which a PostgREST client can set with `Prefer: timezone=`.
  - `private.check_receipt_date()`, `security invoker`, `set search_path = ''`, `EXECUTE` revoked the same way. Trigger `receipts_check_receipt_date`, `before insert or update of receipt_date`. It checks on insert, and on update only when `receipt_date` changes. The upper bound is `(now() at time zone 'UTC')::date + 1`: UTC today plus one day covers local today in every time zone (UTC−12 to UTC+14) and ignores the session time zone.
  - It raises `23514` (`check_violation`), so the web app's existing check message applies, with a message that holds no row data (a CHECK's "Failing row contains …" detail would).
  - **Existing rows** are never re-evaluated: the migration can't fail on them, and an old out-of-range receipt can still be edited or confirmed until its date is changed. **Future days:** the bound moves with `now()`, so a date allowed when written is never rejected later.

## Context
- `supabase/CLAUDE.md`: api lane rules and commands.
- `docs/tasks/2026-11-29-pilot-contracts.md`: the contract (owner-only); the amendment is proposed in the PR.
- `docs/tasks/2026-12-03-web-yearly-archive.md`: #39, D1 and "Known limits", where both follow-ups come from.
- `supabase/migrations/20261129120000_pilot_schema.sql`: `receipts`, `set_updated_at`, `audit_write`, the `receipts_update` policy (the confirmed lock), the grants. Merged, never edited.
- `supabase/migrations/20261201120000_payment_fields.sql`, `20261202130000_vendor_not_blank.sql`: the backfills that moved `updated_at` on confirmed rows, and the precedent for audit rows with a null actor. Merged, never edited.
- `supabase/tests/07_payment_fields.test.sql`, `09_vendor_not_blank.test.sql`: the precedent for re-running a migration's recorded statements from `supabase_migrations.schema_migrations`.
- `web/src/lib/errors.ts`: the web app maps `23514` to a plain message.
- Files this task creates or changes:
  - `supabase/migrations/20261208120000_confirmed_at_receipt_date.sql`: the migration.
  - `supabase/tests/10_confirmed_at.test.sql`, `supabase/tests/11_receipt_date_range.test.sql`: pgTAP tests with the shared fixture block.
  - `supabase/tests/01_api_surface.test.sql`: `confirmed_at` in `columns_are` and in the authenticated column-grant list (`{SELECT}`).
- Constraints: synthetic test data only. No `supabase login`, `link`, `db push` or `config push`. No service-role key or database password. No new security definer function, policy, view or grant.

## Out of scope
- Merged migrations and tests `02`–`09`, the web lane (using `confirmed_at` in the archive), the pilot contract, `docs/STATUS.md` and the journal. Owner and web items are proposed in the PR.
- Fixing existing out-of-range `receipt_date` values on the hosted project (the PR gives the owner a read-only count query).
- The hosted project `crinkl-pilot`.

## Verification
Run from the repo root with Docker running: `web/node_modules/.bin/supabase db reset`, then `web/node_modules/.bin/supabase test db`. Evidence is from local runs on 2026-12-08 in the lane worktree, after the review fixes.

- [x] `supabase db reset` applies all five migrations without errors (`Applying migration 20261208120000_confirmed_at_receipt_date.sql...`, `Finished supabase db reset`).
- [x] `supabase test db` reports `All tests successful` (`Files=11, Tests=393`, `Result: PASS`); the summary is pasted in the PR.
- [x] Schema: `confirmed_at` is `timestamptz` and nullable; `receipts_confirmed_at_check` exists and is validated; both triggers exist; neither new function is security definer or executable by `anon` or `authenticated` (10 tests 5–10, 11 tests 1–2, `01` "no function in private is executable…" and the security definer set).
- [x] Grants: `authenticated` has only `SELECT` on `confirmed_at`, `anon` nothing (`01`, "authenticated column privileges on receipts.confirmed_at" and "anon has no privileges on receipts.confirmed_at").
- [x] A client can't set `confirmed_at`: as an aal2 member, an insert naming it, an update of a draft and an update of a confirmed receipt each fail with `42501` (10 tests 11–13).
- [x] As a member: a new draft has null `confirmed_at`; an edit to a draft keeps it null; confirming a draft sets it to `now()` (10 tests 14–19). aal1, cross-firm and anon can't read it (10 tests 20–22).
- [x] As `postgres`: editing a confirmed receipt keeps `confirmed_at`; setting it directly is ignored; un-confirming sets it to null; confirming again sets `now()`; an inserted confirmed receipt gets `now()`, not the value sent; with the trigger off, a confirmed row with null `confirmed_at` and a draft with one fail the check with `23514` (10 tests 23–34).
- [x] Backfill: with the migration's objects dropped and the earlier state rebuilt, re-running the 11 recorded statements gives f2 the `at` of its last staff update (02-05; not the earlier 02-01, the later null-actor update, the staff insert row or the `clients` row with the same id); f3 (only a null-actor update) and f1 (none) their old `updated_at`; drafts d1 and d5 (with a staff update) null. `updated_at` doesn't move; one null-actor audit update per confirmed receipt, none for drafts; the check and both triggers exist again (10 tests 1–4, 7–9).
- [x] `receipt_date` on insert and on update as a member: `1999-12-31` and UTC today + 2 rejected with `23514` and the trigger's message; `2000-01-01`, UTC today + 1 and null accepted and saved (11 tests 4–14).
- [x] Edge case: with `set local timezone` to `Pacific/Kiritimati` (UTC+14) and to `Etc/GMT+12` (UTC−12), UTC today + 1 is still accepted and UTC today + 2 still rejected; d2's date is cleared before each, so every accepted write is a real change (11 tests 15–18).
- [x] Edge case: the range applies to `postgres` too (11 tests 23–24).
- [x] Must not change (existing rows): a draft with `receipt_date = 1999-01-01` set before the trigger can still be edited (same date sent again) and confirmed, but can't be changed to another out-of-range date (11 tests 19–22).
- [x] Mechanism: no check constraint on `public.receipts` mentions `current_date`, `now` or `current_timestamp` (11 test 3).
- [x] Mutation checks on the final files, each followed by a reset and a full pass:
  - (a) upper bound `+ 2`: 11 tests 5, 11, 16, 18 and 24 fail.
  - (b) backfill `set confirmed_at = now()`: 10 tests 2, 24 and 26 fail.
  - (c) the "keep `old.confirmed_at`" branch replaced by `null;`: 10 test 26 fails.
  - (d) a session-time-zone bound, `current_date + 1`: run at 00:51 UTC, 11 test 17 (UTC−12, today + 1 accepted) fails. Test 16 (UTC+14) catches it from 10:00 UTC, test 17 before 12:00 UTC, so it fails at any hour. Before the review fix this mutation passed the suite (reviewer finding).
- [x] Must not change: every test in `01`–`09` passes; the only change to `01` is the new column (plan 102 → 104); the security definer set is unchanged (`01` passes).
- [x] Must not change: `git diff --name-only origin/main...HEAD` lists only the migration, the two new test files, `01_api_surface.test.sql` and this spec (checked after the commit: exactly these five).
- [x] PR opened from `api/confirmed-at` after the reviewer and security-reviewer subagents ran (#43; see Review below).

## Review
- Reviewer: CHANGES NEEDED, then fixed. Should-fix: the UTC−12 "accepted" test rewrote an unchanged date, so the trigger skipped it and a session-time-zone bound passed between 00:00 and 09:59 UTC; d2 is now cleared first and mutation (d) is recorded. Nits fixed: 10 checks the range trigger after the re-run; the migration comment names the owner re-confirm case. Nit kept: the backfill's correlated `max(at)` has no `audit_log (row_id)` index, harmless at pilot volume (noted in the PR).
- Security reviewer: PASS. Low: the migration relies on the CLI's one transaction (the #28 probe showed it is one), so the PR adds a post-apply check that `receipts_set_updated_at` is enabled. Low, existing: CHECK violations carry the "Failing row contains" detail (the #28 follow-up); this change adds no client-reachable path to it.

## Open questions
None.
