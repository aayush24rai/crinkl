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
  - Dependabot security updates and grouped security updates: on. Version updates (`dependabot.yml`): not set up.
  - Secret scanning alerts: on.
  - Push protection: _(verify)_.
  - CodeQL: default setup on.
- **Ruleset `main`** (id 28280822, active, targets the default branch):
  - Pull request required: 1 approval, code-owner review, dismiss stale approvals, approval of the most recent reviewable push.
  - Required status checks `checks`, `data-files`, `gitleaks`, `lane-scope`, each pinned to the GitHub Actions app (integration_id 15368). Verified 2026-11-29 via the API.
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
- **Project:** `crinkl-pilot`, region in the Americas.
- **Authentication:** public sign-ups disabled (invite-only).
- **Data API:** on.
- **Automatic grants** on new tables: off. Migrations grant access explicitly.
- **Automatic RLS** on new tables: on.
- **Keys:** the publishable (anon) key may go in the web app's config. The service-role key and the database password are held by the owner only and never go to agents, the repo or the app. Never record any key here.
- Not yet set up: TOTP MFA settings, the private storage bucket, the invite email settings. Record each here when done.

## Accounts to create for the pilot (not yet done)

- A Cloudflare Pages project for the web app (free plan). Record the account and project name here.
