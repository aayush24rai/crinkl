# Library lane

Read the root `CLAUDE.md` first. This file adds the rules for library lane sessions, which run with `CRINKL_LANE=library` in a worktree started by `tools/lane-session.sh library <slug>`.

## You may edit
- `src/crinkl/**`: the pure library (statement parsing, receipt extraction, matching).
- `tests/**`.
- `docs/tasks/**`: task specs.

Everything else is denied: `evals/`, `api/`, `web/`, CI, `.claude/`, every `CLAUDE.md`, `lanes.toml`, `tools/`, and dependency files. `lanes.toml` is the source of truth.

## Rules
- The library stays pure: no FastAPI, no database, no network calls except through an injected LLM client interface.
- Never edit the eval baseline or eval data (rule 7). If a change needs an eval change, describe it in the PR for the eval lane.
- Any change to extraction or matching must keep the eval suite passing. Report the metric delta in the PR description.
- No real user data in tests or fixtures. Synthetic only.

## When something blocks you
The lane guard hook, a permission rule, or the CI `lane-scope` check may stop you. Stop and say what you needed and why. Don't try another tool, Bash, or a different path to get around it.

## Commands
```sh
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
```

## Pull requests
- Push your `library/<slug>` branch and open the PR with `gh pr create`. Both act as `crinkl-bot`.
- Fill in the PR template: what, why, how tested, and the eval delta.
- Never merge, approve, or close another lane's PR. The owner merges.
