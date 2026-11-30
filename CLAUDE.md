# CLAUDE.md — working agreement for AI coding agents

Read this file, `docs/brief.md`, and every accepted record in `docs/decisions/` before making changes.

## What Crinkl is

A free, multi-tenant web app for small accounting and tax firms. Firm staff upload each client's bank statements and photographed documents (receipts, check stubs, invoices, refund slips). Crinkl matches every bank line to its documentation, flags missing receipts, and routes uncertain results to a human review queue. v0.1 (the MVP) matches card and cash payments; checks, invoices and refunds follow in v0.2 (ADR 0014). Before the MVP, a **pilot** gives the firm receipt capture and an archive with no matching (ADR 0015). See `README.md`, `docs/brief.md`, and `docs/roadmap.md`.

## Who decides what

- **Aayush is the product owner and architect.** Architecture, data model, security model, and scope decisions are his.
- **Do not make architecture decisions silently.** If a task needs one that isn't covered by an accepted record in `docs/decisions/`, stop and propose options with tradeoffs instead of picking.
- **Do not add dependencies, services, or paid tools** without asking. Everything must run on free tiers.
- Requirements come from the product owner, not from any single user's workflow. Do not add features shaped around one firm or one client.

## Architecture boundaries

- `src/crinkl/` is a **pure library**: statement parsing, receipt extraction, matching. No FastAPI, no database, no network calls except through an injected LLM client interface. It must be runnable and testable from the command line.
- `api/` wraps the library: HTTP endpoints, auth, Postgres, job queue, storage, encryption.
- `web/` is the React frontend. It talks only to `api/`.
- `evals/` scores the library against labeled ground truth. It never uses real user data.
- **Pilot (ADR 0015):** there is no `api/` yet. `web/` is a Vite + React + TypeScript single-page app that talks directly to Supabase with the publishable key. `supabase/migrations/` holds migrations with RLS and storage policies; `supabase/tests/` holds their tests. Whether the MVP backend is a custom `api/` or stays on Supabase is revisited before Phase 5.

## Non-negotiable rules

1. **Tenant isolation:** every tenant-owned table has `business_id` and a Postgres Row-Level Security policy (ADR 0002). The API checks that the user's firm owns the client before setting `app.business_id` (ADR 0008). Never query with a role that bypasses RLS from request-handling code. In the pilot (ADR 0015), every table has RLS and a test, and the policies themselves check firm membership through `auth.uid()` and require MFA (`aal2`).
2. **No client data to any third-party LLM** (ADR 0012). Not images, not text, redacted or not. The LLM extraction path runs only on synthetic receipts and the developer's own receipts. In the pilot, no receipt data goes to any outside processor beyond Supabase and Cloudflare (ADR 0015).
3. **Never store full card numbers.** Last 4 digits only.
4. **Sensitive fields and files are encrypted at the application level** with per-business data keys (ADR 0005). The pilot does not do this; it relies on Supabase encryption at rest, RLS and a private bucket. ADR 0005 is revisited before the MVP (ADR 0015).
5. **Never use real user data in tests, fixtures, logs, or evals.** Logs must not contain receipt text, amounts tied to vendors, or file contents.
6. **Any change to extraction or matching must keep the eval suite passing** and should report its metric delta in the PR description.
7. **Never edit the eval baseline or eval data from the library lane.** Only the eval lane changes `evals/`, with owner approval (ADR 0010).
8. **The Supabase service-role key and the database password never go to agents, the repo, or the app** (ADR 0015). Only the publishable (anon) key may appear in the web app.

## Conventions

- Python 3.12, type hints everywhere, `ruff` for lint + format, `mypy --strict` for types, `pytest` for tests in `tests/`.
- `uv` manages Python, dependencies, and the lockfile. Commit `uv.lock` with any dependency change.
- `pre-commit` runs ruff, gitleaks, and a block on images and PDFs outside `evals/data/synthetic/`. Run `uv run pre-commit install` once per clone or worktree.
- Small PRs, one concern each. PR description: what, why, how tested, eval delta if relevant.
- New architecture decision → new file in `docs/decisions/` using the template in `docs/decisions/README.md`.

## Commands

```sh
uv sync                              # create .venv from uv.lock
uv run pre-commit install            # once per clone or worktree
uv run ruff check .                  # lint
uv run ruff format .                 # format
uv run mypy                          # type check (strict)
uv run pytest                        # tests
uv run pre-commit run --all-files    # every pre-commit hook on every file
```

## Agent lanes (ADR 0010)

- Work happens in lanes, each in its own git worktree: **library** (`src/crinkl/`), **eval** (`evals/`), **api** (`supabase/migrations/` and `supabase/tests/` in the pilot; ADR 0015), **web** (`web/`). Reviewers are read-only. `lanes.toml` defines every lane and the owner-only paths.
- Lane sessions start with `tools/lane-session.sh <lane> <slug>`, which creates `.claude/worktrees/<lane>-<slug>` on branch `<lane>/<slug>`, sets `CRINKL_LANE`, and pushes as `crinkl-bot`. In a lane session, read your lane's file first: `src/crinkl/CLAUDE.md` or `evals/CLAUDE.md`. The web and api lanes have no lane file yet; follow this file and ADR 0015.
- Stay inside your lane. Owner-only paths (`lanes.toml` has the full list): `.github/`, `lanes.toml`, `tools/` (including the lane guard's tests), `docs/decisions/`, `docs/agent-log.md`, `.pre-commit-config.yaml`, `.python-version`, `.gitleaks.toml`, `uv.lock`; and, in any folder, `.claude/`, `.mcp.json`, `CLAUDE.md`, `CLAUDE.local.md`, `pyproject.toml`, `uv.toml`, `ruff.toml`, `.ruff.toml`, `.gitignore`, `.gitattributes`, `.gitleaksignore`, the JavaScript dependency and install files (`package.json`, lockfiles, `npm-shrinkwrap.json`, `.npmrc`, `.pnpmfile.cjs`, `.yarnrc*`, `bunfig.toml`), and build or test config that runs code (`vite`, `vitest`, `playwright`, `eslint`, `postcss` and `tailwind` config files). Also owner-only: `supabase/config.toml`, `supabase/functions/`, `supabase/seed.sql`, `web/functions/`, `_headers`, `_redirects` and `wrangler.toml`. Change one only when a task spec the owner approved names that exact file. Otherwise, propose the change instead of making it. Every change to these paths goes through a PR the owner reviews.
- The lane guard hook (`.claude/settings.json`) enforces this in every session. The CI `lane-scope` check, a required status check on `main`, is the authoritative one. The hook only sees file-edit tools, and permission rules on Bash commands are speed bumps, not boundaries. If any of them blocks you, stop and say what you needed, rather than working around it.
- Agents never merge. The owner merges every PR.

## Documentation: nothing lives only in a chat

- `docs/STATUS.md`: current state, next steps, deferred items, known stale docs. Read it first in every session. Update it at the end of every session and after every merge.
- `docs/journal/YYYY-MM-DD.md`: one entry per working day: done, decisions (with links), findings, lessons, next. Never rewrite an earlier day.
- `docs/manual-config.md`: every setting outside the repo (GitHub, accounts, Keychain item names). Never secrets.
- Where decisions go: architecture → a new ADR; product or scope → the brief and roadmap; task-level → the task spec in `docs/tasks/`.
- This repo is public. Never write secrets, real client data, personal contact details, or anything that identifies the firm or its clients.
- Before ending a session, propose the STATUS.md and journal updates for the owner to approve.

## Current phase

**Pilot** (ADR 0015): a managed-services pilot for the firm, due 2026-12-01. See `docs/STATUS.md` for current state and next steps, and `docs/roadmap.md` for the Pilot section.

Phase 0.3 (agent infrastructure) is partly done: lanes, the lane guard hook, the lane launcher (PR A), CODEOWNERS and the CI lane-scope check (PR B) are in place. The Crinkl security reviewer, the red-team run, the agent log and ADR 0013 remain. From Phase 0.2, Dependabot security updates and CodeQL are on (see `docs/manual-config.md`).
