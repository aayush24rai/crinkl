# Task: Reject empty and whitespace-only receipt vendors (api lane)

**Date:** 2026-12-02
**Status:** approved (owner approved the plan in the api lane session, 2026-12-02: confirmed rows with a blank vendor are converted to null too)
**Risk:** high. A database migration that updates existing rows, including locked confirmed receipts, on the hosted project.

## Goal
Since #26 the web app sends null for a blank vendor. The database now enforces it. A new migration:
1. Converts every existing `receipts.vendor` that is `''` or whitespace-only to null.
2. Adds `receipts_vendor_not_blank_check`: `vendor is null or vendor ~ '[^[:space:]]'`, validated.

The 200-character limit from #25 (`receipts_vendor_length_check`) stays. Done means `supabase db reset` and `supabase test db` pass locally and one PR from `api/empty-vendor` is open for the owner. Nothing is applied to the hosted project.

**Confirmed receipts:** the lock is the `receipts_update` RLS policy (drafts only). The migration runs as `postgres`, which bypasses RLS, so a confirmed row with a blank vendor is converted to null as well. Its meaning stays the same, since both values mean "no vendor" and nothing requires a vendor on a confirmed receipt. It stays `confirmed`. As with the payment-fields backfill, each converted row gets one `update` audit row with a null actor (no vendor text) and its `updated_at` moves.

## Context
- `docs/tasks/2026-12-02-api-text-limits.md` (#25): the 200-character check and this follow-up. `docs/tasks/2026-12-02-web-form-limits.md` (#26): the web app sends `vendor.trim() || null`.
- `supabase/migrations/20261129120000_pilot_schema.sql`: `receipts`, the `set_updated_at` and `audit_write` triggers, and the `receipts_update` policy (the confirmed lock). Merged, never edited.
- `supabase/migrations/20261201120000_payment_fields.sql`: the precedent for a backfill that touches confirmed rows. Merged, never edited.
- `supabase/migrations/20261202120000_text_limits.sql`: `receipts_vendor_length_check`. Merged, never edited.
- `supabase/CLAUDE.md`: api lane rules and commands.
- Files this task creates or changes:
  - `supabase/migrations/20261202130000_vendor_not_blank.sql`: the backfill and the check. The CLI applies a migration file and its `schema_migrations` row as one implicit transaction, so if a `''` lands between the backfill and the check, the check fails and everything rolls back.
  - Change from the approved plan, after review: the plan had a `lock table … in share row exclusive mode`. `LOCK` needs an explicit `begin; … commit;`, and that explicit `commit` would put the CLI's `schema_migrations` insert in a separate transaction (applied but not recorded if that insert failed). A local probe showed the implicit transaction is enough: a migration of `create table` then `select 1/0` left no table and no `schema_migrations` row. So the lock was dropped. A concurrent blank write now makes the migration fail cleanly instead of waiting.
  - `supabase/tests/09_vendor_not_blank.test.sql`: pgTAP tests with the shared fixture block. The conversion test re-runs the applied migration statements from `supabase_migrations.schema_migrations`, so it tests the real file.
  - `supabase/tests/08_text_limits.test.sql`: remove the two assertions that `''` is accepted.
- Constraints: synthetic test data only. No `supabase login`, `link`, `db push` or `config push`. No service-role key or database password. No new functions, policies, views or grants.

## Out of scope
- Merged migrations, tests `01`–`07`, the web lane, the pilot contract, `docs/STATUS.md` and the journal. Owner items are proposed in the PR.
- Trimming leading and trailing spaces on real vendors (the web lane does this).
- The hosted project `crinkl-pilot`.

## Verification
Run from the repo root with Docker running: `web/node_modules/.bin/supabase db reset`, then `web/node_modules/.bin/supabase test db`.

- [x] `supabase db reset` applies all four migrations without errors (`Applying migration 20261202130000_vendor_not_blank.sql...`, `Finished supabase db reset`).
- [x] `supabase test db` reports `All tests successful` (`Files=9, Tests=333`, `Result: PASS`). The summary is pasted in the PR.
- [x] `receipts_vendor_not_blank_check` exists on `public.receipts` and is validated (09 test 1).
- [x] As an `aal2` member on a draft: `''`, `'   '` and `E'\t\n'` are each rejected on insert with `23514` and the new constraint's name; `''` and `'   '` are rejected on update (09 tests 2–6).
- [x] As a member on a draft: null and `'Test Vendor'` are accepted on insert and update and read back (09 tests 7, 8, 10–14).
- [x] Edge case: `'  Test Vendor  '` is accepted and saved unchanged (the database doesn't trim) (09 tests 9–10, and untouched by the re-run in test 18).
- [x] Must not change: 201 characters is still rejected by `receipts_vendor_length_check`, and 200 is accepted (09 tests 15–16; 08 passes).
- [x] Conversion: with the new check dropped, re-running the migration statements turns `''` and `E' \t'` on drafts and `''` on confirmed `f1` into null. `f1` stays `confirmed`, gets one `update` audit row with a null actor, and its `updated_at` moves. Null, `'Test Vendor'` and padded rows don't change, and the check exists again (09 tests 17–20; the statements come from `supabase_migrations.schema_migrations`, so the test runs the applied file).
- [x] Mutation check: replacing the check with `vendor is null or vendor <> ''` fails 09 tests 3, 4 and 6. Changing the recorded backfill to `where vendor = ''` aborts 09 at the re-run (`check constraint "receipts_vendor_not_blank_check" … is violated by some row`, 16 of 20 ran). Reset afterwards: `Files=9, Tests=333`, `Result: PASS`.
- [x] Must not change: every test in `01`–`08` passes; policies, grants and the security definer set are unchanged (the migration has one update and one check; `01_api_surface` passes).
- [x] Must not change: `git diff --name-only main` lists only the new migration, the new test file, `08_text_limits.test.sql` and this spec (`git diff --name-only origin/main...HEAD` after the commit: exactly these four).
- [x] PR opened from `api/empty-vendor` after the reviewer and security-reviewer subagents ran (#28; reviewer APPROVE, its should-fix and two nits fixed; security reviewer PASS, low notes in the PR).

## Follow-ups (not in this task)
- Hosted apply order: deploy the #26 web build first, so no open browser still sends `''`.
- From the security review (existing, not new): a `23514` error's DETAIL line ("Failing row contains …") holds the whole row, vendor and amount included. It goes back only to the caller, but it may reach hosted Postgres logs (rule 5). Owner decision: lower log verbosity or accept the risk.
- From the review (nit, not done): `ADD CONSTRAINT` waits for an `ACCESS EXCLUSIVE` lock with no `lock_timeout`. That's fine at pilot scale.
- Owner: amend the pilot contract with the new check.
- The ICU/libc whitespace caveat from #25 applies: a vendor made only of zero-width spaces passes.

## Open questions
None.
