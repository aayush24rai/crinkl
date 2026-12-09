# Manual configuration (settings outside the repo)

Everything here lives in GitHub, an account, or the owner's machine, so git doesn't track it. Update this file whenever one of these settings changes. **Never put secrets here.** Names and locations only; no tokens, keys, passwords or personal emails.

Items marked _(verify)_ were set up but not confirmed by a check. Confirm them and remove the mark.

## GitHub: repository `aayush24rai/crinkl`

- **Visibility:** public. License AGPL-3.0 (ADR 0009).
- **General:** "Automatically delete head branches" is on.
- **Collaborators:** `crinkl-bot` with the Write role.
- **Advanced Security:**
  - Private vulnerability reporting: on.
  - Dependency graph and Dependabot alerts: on.
  - Dependabot security updates and grouped security updates: on. Version updates: set up in `.github/dependabot.yml` (2026-12-01) for npm (`web/`), uv and GitHub Actions; monthly, at most 2 open PRs per ecosystem, minor and patch grouped, a 14-day cooldown. The Playwright packages are bumped by hand with the CI image. The cooldown doesn't delay security updates.
  - Secret scanning alerts: on.
  - Push protection: _(verify)_.
  - CodeQL: default setup on.
- **Ruleset `main`** (id 28280822, active, targets the default branch):
  - Pull request required: 1 approval, code-owner review, dismiss stale approvals, approval of the most recent reviewable push.
  - Required status checks `checks`, `data-files`, `gitleaks`, `lane-scope`, `web` and `workers`, each pinned to the GitHub Actions app (integration_id 15368). The first four verified 2026-11-29 via the API; `web` added by the owner on 2026-12-02, and all five verified 2026-12-03 via the API. `workers` (the keep-alive Worker's tests, #40) added by the owner, and all six verified 2026-12-08 via the API.
  - Block force pushes; restrict deletions.
  - Bypass: the Repository admin role, pull-request mode only.
- **Ruleset `tags`** (active, targets all tags):
  - Restrict creations, updates and deletions.
  - Bypass: Repository admin _(verify the bypass mode is "Always")_.

## GitHub: owner account

- Email settings: "Keep my email addresses private" and "Block command line pushes that expose my email" are on.
- Commits use the GitHub noreply address (global git config on the owner's Mac).

## GitHub: bot account `crinkl-bot`

- 2FA on. Write collaborator on `crinkl` only.
- Email settings: "Keep my email addresses private" is on (owner, 2026-12-08). Lane commits use the bot's noreply address, `<id>+crinkl-bot@users.noreply.github.com`, which `tools/lane-session.sh` sets in each lane worktree's own config.
- Token: a classic PAT with the `public_repo` scope only, no `workflow` scope. Created 2026-11-28 with a 30-day expiry. **Renew by 2026-12-27.** A fine-grained token isn't possible for a collaborator on another user's personal repo.
- The token is stored in the owner's macOS Keychain under service `crinkl-bot-token`, account `crinkl-bot`. Read only by `tools/lane-session.sh`.

## Owner's Mac

- Local repo: `~/dev/crinkl`. Owner sessions run only in this main checkout. The lane hook blocks unlaned worktrees.
- Global agent setup: the `~/agent-setup` repo, symlinked into `~/.claude/`.
  - `settings.json`: deny rules (`.env` reads, force push, push to `main`, sudo); ask rules (push, `rm -rf`, installs); `attribution` set to empty for commits and PRs.
  - Subagents: `reviewer` and `security-reviewer`. Both are incremental via a "Reviewed through: <sha>" line.
- The pre-commit hook is installed from the main checkout (`uv run pre-commit install`). **Never run `pre-commit install` inside a worktree.** It repoints the shared hook at that worktree's `.venv`.
- cmux workspace `crinkl`: agent pane plus terminal panes.

## Supabase (pilot, ADR 0015)

- **Organization:** `crinkl`, Free plan.
- **Project:** `crinkl-pilot`, region us-east-2 (East US, Ohio). Postgres 17.
- **Database locale:** ICU, `en_US.UTF-8`, checked by the owner on 2026-12-02 (`datlocprovider`, `datcollate` and `datlocale` in `pg_database`). It decides what `[[:space:]]` matches in the text checks (#25, #28), and matches the local stack. The check is in the [runbook](runbook.md#applying-migrations).
- **Authentication:** public sign-ups disabled (invite-only).
- **Data API:** on.
- **Automatic grants** on new tables: off. Migrations grant access explicitly.
- **Automatic RLS** on new tables: on.
- **Keys:** the publishable (anon) key may go in the web app's config. The service-role key and the database password are held by the owner only and never go to agents, the repo or the app. Never record any key here.
- **Dashboard settings, matching `supabase/config.toml`** (confirmed by the owner on 2026-11-29 unless dated otherwise):
  - TOTP MFA: enroll and verify on.
  - Anonymous sign-ins: off.
  - Passwords: minimum length 12; require the current password to change it; secure password change (email reauthentication) off.
  - MFA: at most 1 enrolled factor per user.
  - Sessions: the AAL1 session limit is set.
  - GraphQL: off.
  - Organization settings: the Supabase AI assistant and data sharing with AI providers off.
  - Email: "Secure email change" on, so an email change needs confirmation from both addresses (and never completes, since the pilot sends no email). Confirmed 2026-12-01.
- **Migrations:** the #10 migration (`supabase/migrations/20261129120000_pilot_schema.sql`) was applied by hand in the hosted SQL Editor on 2026-11-29, after checking that the hosted storage schema has `storage.objects.archived_at`, `storage.objects.is_delete_marker` and `storage.buckets.versioning_status`. The payment-fields migration from #16 (`supabase/migrations/20261201120000_payment_fields.sql`) was applied by hand in the hosted SQL Editor on 2026-12-01. The text-limits migration from #25 (`supabase/migrations/20261202120000_text_limits.sql`) and the blank-vendor migration from #28 (`supabase/migrations/20261202130000_vendor_not_blank.sql`) were applied by hand in the hosted SQL Editor on 2026-12-02, in that order, the second after #26's web build was live. Hand-applied migrations aren't recorded in `supabase_migrations.schema_migrations` on the hosted project. The steps are in the [runbook](runbook.md#applying-migrations).
- **Staff accounts:** the owner creates them in the dashboard with a temporary password, marked confirmed. The pilot sends no auth emails (ADR 0015 note, 2026-11-29). The `firm_members` row is added only after the owner witnesses the TOTP enrollment and sees exactly one factor; the steps are in `docs/tasks/2026-11-29-pilot-contracts.md`.
- The private storage bucket is created by the api lane's migration, applied by the owner.

## Cloudflare Pages (pilot, ADR 0015)

- **Project:** `crinkl`, free plan. Build root `web/`.
- **Production URL:** `crinkl.pages.dev`. Production deploys from `main` on every merge (confirmed by the owner, 2026-12-03).
- **Preview builds:** disabled by the owner on 2026-12-02, so branches and PRs get no preview deployment. The preview branch setting is None (already set; recorded 2026-12-08).
- **Environment:** the only key is the Supabase publishable (anon) key. Never the service-role key or the database password.

## Cloudflare Worker: keep-alive (ADR 0018)

- **Worker:** `crinkl-keep-alive`, free plan. Code from `workers/keep-alive/worker.mjs`, deployed by pasting it into the dashboard ([runbook](runbook.md#keep-alive-worker)). No `wrangler.toml`, no CLI login.
- **Cron trigger:** `17 6 * * *` (daily, 06:17 UTC).
- **Variables:** Text `SUPABASE_URL`; Secret `SUPABASE_PUBLISHABLE_KEY` (the publishable key only, never the service-role or secret key).
- **Routes:** the `workers.dev` route and preview URLs are off. Workers Logs are on.
- **Deployed version:** `5f53eba` (#40), deployed by the owner on 2026-12-08 from the dashboard, with the code copied from `origin/main`. The settings above are as deployed: `workers.dev` route and preview URLs off, Workers Logs on, the cron trigger above, the publishable key as a Secret and the URL as Text.
- **First run:** _(not checked yet)_. Check the first 06:17 UTC run in Observability → Logs ([runbook](runbook.md#keep-alive-worker)). The editor's Schedule test can't reach the Worker with the `workers.dev` route off.
