# Api lane (pilot: Supabase)

Read the root `CLAUDE.md`, [ADR 0015](../docs/decisions/0015-pilot-stack.md) and the [pilot contract](../docs/tasks/2026-11-29-pilot-contracts.md) first. This file adds the rules for api lane sessions, which run with `CRINKL_LANE=api` in a worktree started by `tools/lane-session.sh api <slug>`.

## You may edit
- `supabase/migrations/**`: migrations, RLS and storage policies, grants, triggers.
- `supabase/tests/**`: pgTAP tests for them.
- `docs/tasks/**`: task specs, except the pilot contract (`docs/tasks/2026-11-29-pilot-contracts.md`), which is owner-only.

Everything else is denied, including `supabase/config.toml`, `supabase/seed.sql`, `supabase/functions/` and this file. `lanes.toml` is the source of truth.

## Rules
- **Keys:** never ask for, read or use the service-role key or the database password. Never run `supabase login`, `link`, `db push` or `config push`. Only the owner applies migrations to the hosted project, from `main`, after merge. You work against the local stack only.
- **RLS on every table**, and every table and the storage bucket has tests: what a member may do, cross-firm denial, `aal1` denial, and `anon` can do nothing. A missing policy is a data leak.
- **aal2 in every policy:** `(select auth.jwt() ->> 'aal') = 'aal2'`.
- **Membership** is checked through `auth.uid()` and `firm_members`. No policy lets `authenticated` insert, update or delete `firms` or `firm_members`.
- **API surface:** no `security definer` function except the two the contract names (`private.audit_write()` and `private.block_confirmed_photo_update()`); any other needs an owner decision; no views without `security_invoker`; revoke `EXECUTE` from `public` and `anon`; grant `authenticated` only what the policies need; grant `anon` nothing.
- **audit_log** is append-only and never holds receipt text, amounts or vendor names.
- **Storage:** the `receipts` bucket is private, JPEG only, 2 MB limit; object paths are `{firm_id}/{client_id}/{receipt_id}.jpg`. Uploads and deletes are tied to a draft receipt row; a confirmed receipt and its photo are locked.
- **Grants:** local automatic grants are off, like the hosted project. Grant exactly the contract's list, column-level for inserts and updates, and test it with `table_privs_are`, `column_privs_are` and `sequence_privs_are`. Don't touch `storage.objects` grants (platform-owned).
- **Storage policies:** always write `objects.name`, never a bare `name`, inside subqueries.
- **Test data:** synthetic only. No real names, firms, vendors or amounts.
- Migrations are append-only once merged: fix forward with a new migration.

## When something blocks you
The lane guard hook, a permission rule, or the CI `lane-scope` check may stop you. Stop and say what you needed and why. Don't try another tool, Bash, or a different path to get around it.

## Commands
Docker must be running. From the repo root:
```sh
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"  # the CLI needs `docker` on PATH
npm --prefix web ci                      # once per worktree; installs the pinned CLI (no install scripts)
web/node_modules/.bin/supabase start     # local stack (if it was first started before auto_expose_new_tables = false, run `supabase stop --no-backup` once)
web/node_modules/.bin/supabase db reset  # apply migrations from scratch
web/node_modules/.bin/supabase test db   # run supabase/tests
web/node_modules/.bin/supabase stop
```

## Pull requests
- Push your `api/<slug>` branch and open the PR with `gh pr create`. Both act as `crinkl-bot`.
- Fill in the PR template: what, why, how tested (paste the `supabase test db` summary), docs updated.
- Never merge, approve, or close another lane's PR. The owner merges.
