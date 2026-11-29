# CLAUDE.md — working agreement for AI coding agents

Read this file, `docs/brief.md`, and every accepted record in `docs/decisions/` before making changes.

## What Crinkl is

A free, multi-tenant web app for small accounting and tax firms. Firm staff upload each client's bank statements and photographed documents (receipts, check stubs, invoices, refund slips). Crinkl matches every bank line to its documentation across card, check, cash, and invoice payments, flags missing receipts, and routes uncertain results to a human review queue. See `README.md`, `docs/brief.md`, and `docs/roadmap.md`.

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

## Non-negotiable rules

1. **Tenant isolation:** every tenant-owned table has `business_id` and a Postgres Row-Level Security policy (ADR 0002). The API checks that the user's firm owns the client before setting `app.business_id` (ADR 0008). Never query with a role that bypasses RLS from request-handling code.
2. **No client data to any third-party LLM** (ADR 0012). Not images, not text, redacted or not. The LLM extraction path runs only on synthetic receipts and the developer's own receipts.
3. **Never store full card numbers.** Last 4 digits only.
4. **Sensitive fields and files are encrypted at the application level** with per-business data keys (ADR 0005).
5. **Never use real user data in tests, fixtures, logs, or evals.** Logs must not contain receipt text, amounts tied to vendors, or file contents.
6. **Any change to extraction or matching must keep the eval suite passing** and should report its metric delta in the PR description.
7. **Never edit the eval baseline or eval data from the library lane.** Only the eval lane changes `evals/`, with owner approval (ADR 0010).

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

- Work happens in lanes, each in its own git worktree: **library** (`src/crinkl/`), **eval** (`evals/`), **api** (`api/`, from Phase 5), **web** (`web/`, from Phase 6). Reviewers are read-only. `lanes.toml` defines every lane and the owner-only paths.
- Lane sessions start with `tools/lane-session.sh <lane> <slug>`, which creates `.claude/worktrees/<lane>-<slug>` on branch `<lane>/<slug>`, sets `CRINKL_LANE`, and pushes as `crinkl-bot`. In a lane session, read your lane's file first: `src/crinkl/CLAUDE.md` or `evals/CLAUDE.md`.
- Stay inside your lane. Owner-only paths (`lanes.toml` has the full list): `.github/`, `lanes.toml`, `tools/` (including the lane guard's tests), `docs/decisions/`, `docs/agent-log.md`, `.pre-commit-config.yaml`, `.python-version`, `.gitleaks.toml`, `uv.lock`; and, in any folder, `.claude/`, `.mcp.json`, `CLAUDE.md`, `CLAUDE.local.md`, `pyproject.toml`, `uv.toml`, `ruff.toml`, `.ruff.toml`, `.gitignore`, `.gitattributes` and `.gitleaksignore`. Change one only when a task spec the owner approved names that exact file. Otherwise, propose the change instead of making it. Every change to these paths goes through a PR the owner reviews.
- The lane guard hook (`.claude/settings.json`) enforces this in every session. The CI `lane-scope` check, which is still being added in Phase 0.3, will be the authoritative one. The hook only sees file-edit tools, and permission rules on Bash commands are speed bumps, not boundaries. If any of them blocks you, stop and say what you needed, rather than working around it.
- Agents never merge. The owner merges every PR.

## Current phase

Phase 0.3 — Agent infrastructure. See `docs/roadmap.md` and `docs/tasks/2026-11-28-phase-0-3-agent-infrastructure.md`. Lanes, the lane guard hook and the lane launcher are in place. CODEOWNERS, the CI lane scope check, the Crinkl security reviewer and the agent log remain. From Phase 0.2, Dependabot, dependency review and CodeQL also remain.
