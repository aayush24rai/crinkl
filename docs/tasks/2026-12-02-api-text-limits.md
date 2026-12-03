# Task: Text length limits on names and vendor (api lane)

**Date:** 2026-12-02
**Status:** approved (owner approved the plan in the api lane session, 2026-12-02: option (a) for names, blank vendor kept)
**Risk:** high. A database migration on tables holding client data, applied to the hosted project with existing rows.

## Goal
Close the "no length limits" gap from #10's review ([journal](../journal/2026-11-29.md)) with check constraints in a new migration:
- `firms.name` and `clients.name`: at least one non-whitespace character, and `char_length(name) <= 200` on the raw value.
- `receipts.vendor`: `char_length(vendor) <= 200`. Null and `''` stay allowed.

If existing rows break a rule, the migration stops with an error that gives the count per column and never the values. Done means `supabase db reset` and `supabase test db` pass locally and one PR from `api/text-limits` is open for the owner. Nothing is applied to the hosted project.

## Context
- `docs/journal/2026-11-29.md`: the #10 known gap ("No length limits on `clients.name` or `receipts.vendor`").
- `docs/tasks/2026-11-29-pilot-contracts.md`: the pilot contract (owner-only). It names no length limits, so this needs a contract amendment, proposed to the owner in the PR.
- `supabase/CLAUDE.md`: api lane rules and commands.
- `supabase/migrations/20261129120000_pilot_schema.sql`, `supabase/migrations/20261201120000_payment_fields.sql`: merged, never edited. They create `firms`, `clients` and `receipts` and their grants. `authenticated` can't write `firms`, and confirmed receipts are locked.
- Files this task creates:
  - `supabase/migrations/20261202120000_text_limits.sql`: a pre-check `do` block (counts only, rule 5: no vendor text in logs), then the three constraints `firms_name_length_check`, `clients_name_length_check` and `receipts_vendor_length_check`, all validated.
  - `supabase/tests/08_text_limits.test.sql`: pgTAP tests with the shared synthetic fixture block.
- Constraints: synthetic test data only. No `supabase login`, `link`, `db push` or `config push`. No service-role key or database password. No new functions, policies, views or grants.

## Out of scope
- Merged migrations and tests `01`–`07`, unless a fixture breaks the new checks.
- The web lane (form `maxLength`, trimming), the contract amendment, `docs/STATUS.md` and the journal. These are proposed to the owner in the PR.
- The hosted project `crinkl-pilot`.

## Verification
Run from the repo root with Docker running: `web/node_modules/.bin/supabase db reset`, then `web/node_modules/.bin/supabase test db`.

- [x] `supabase db reset` applies all three migrations to an empty database without errors (`Applying migration 20261202120000_text_limits.sql...`, `Finished supabase db reset`).
- [x] `supabase test db` reports `All tests successful` (`Files=8, Tests=315`, `Result: PASS`). The summary is pasted in the PR.
- [x] `clients.name`, as an `aal2` member: a 200-character name is accepted on insert and update; 201 characters is rejected with `23514` on insert and update.
- [x] Edge case: `clients.name` values `''`, `'   '` and a tab/newline-only name are each rejected on insert, and `''` on update.
- [x] Edge case: 200 multibyte characters (`é`, 400 bytes) are accepted for `clients.name`, so the limit counts characters, not bytes (read back as 200 characters, 400 bytes).
- [x] Edge case: a short name padded with spaces to 201 characters is rejected (the raw length counts).
- [x] `firms.name`, as `postgres`: 200 characters accepted; 201, `''` and whitespace-only rejected.
- [x] `receipts.vendor`, as a member on a draft: 200 characters accepted on insert and update; 201 rejected on insert and update; null and `''` accepted (each read back).
- [x] The three constraints exist on the right tables (catalog check).
- [x] The pre-check fails clearly: on the local stack, with a 201-character client name inserted as `postgres`, running the migration's SQL in `begin … rollback` raises the counts-only error, which contains no row value. The output is pasted in the PR. Verified: `ERROR:  text limits: 1 firms.name, 1 clients.name and 0 receipts.vendor rows break the new checks`; the planted marker text did not appear; after rollback the constraints were back and no rows remained.
- [x] Mutation check: changing `<= 200` to `<= 201` in the clients check on the local database makes at least one test fail (4 of 23 failed: 201 on insert, padded 201, 201 on update, the read-back). The database was reset afterwards.
- [x] Must not change: every test in `01`–`07` still passes; policies, grants and the security definer set are unchanged (the migration adds only the do block and three checks; `01_api_surface` passes).
- [x] Must not change: `git diff --name-only main` lists only the new migration, the new test file and this spec (`git status`: these three files, untracked).
- [x] PR opened from `api/text-limits` after the reviewer and security-reviewer subagents ran (#25; reviewer APPROVE, its two test nits fixed; security reviewer PASS, low notes in the PR).

## Follow-ups (not in this task)
- Web lane: send null for a blank vendor, then a later migration rejects `''` and whitespace-only vendors.
- Web lane: `maxLength={200}` and trimming on the client name and vendor fields, so users see a form error instead of a database error.
- Owner: amend the pilot contract with the three limits.
- Owner, before the hosted apply: check `datlocprovider` and `datcollate` on `crinkl-pilot`. Locally (ICU, `en_US.UTF-8`) NBSP, U+3000 and U+2028 count as whitespace; under libc C only ASCII does. Either way a name made only of zero-width spaces (U+200B) passes. Rejecting invisible or format characters is a possible later migration, or web-lane normalisation (from the reviewers).
- Hosted apply: a confirmed receipt with an over-long vendor can't be fixed in the app (it's locked), so the owner would fix it by hand before applying.

## Open questions
None.
