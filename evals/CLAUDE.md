# Eval lane

Read the root `CLAUDE.md` first. This file adds the rules for eval lane sessions, which run with `CRINKL_LANE=eval` in a worktree started by `tools/lane-session.sh eval <slug>`.

## You may edit
- `evals/**`: the eval harness, labeled ground truth, synthetic data, and the committed baseline.
- `docs/tasks/**`: task specs.

Everything else is denied: `src/crinkl/`, `tests/`, `api/`, `web/`, CI, `.claude/`, every `CLAUDE.md`, `lanes.toml`, `tools/`, and dependency files. `lanes.toml` is the source of truth.

## Rules
- Never use real user data. Only synthetic documents and the developer's own receipts. Images, PDFs, statements and exports may only be committed under `evals/data/synthetic/`; pre-commit and CI block them anywhere else.
- **Changing the baseline needs the owner's approval in the task spec.** Say in the PR exactly which metrics moved and why. Never lower a threshold to make a regression pass.
- Evals score the library. They never change it. If the library looks wrong, describe it in the PR for the library lane.

## When something blocks you
The lane guard hook, a permission rule, or the CI `lane-scope` check may stop you. Stop and say what you needed and why. Don't try another tool, Bash, or a different path to get around it.

## Commands
```sh
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
```

## Pull requests
- Push your `eval/<slug>` branch and open the PR with `gh pr create`. Both act as `crinkl-bot`.
- Fill in the PR template.
- Never merge, approve, or close another lane's PR. The owner merges.
