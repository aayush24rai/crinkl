# Task: Phase 0.2 tooling — uv project, ruff, mypy, pytest, pre-commit, CI, PR template

**Date:** 2026-11-27
**Status:** approved
**Risk:** high. It adds CI and the security tooling (gitleaks, the binary-file block) that later guardrails depend on. Each file is easy to revert, but a weak config here quietly weakens every later PR. **Stop condition:** if the gitleaks pre-commit hook can't build without installing Go or any other tool, stop and ask the owner. Don't install anything.

## Goal
Anyone (owner or agent) can clone the repo, run `uv sync`, and get the same Python 3.12 environment. The same lint, format, type, test and secret checks run locally (pre-commit) and in CI on every PR and every push to `main`. This covers the tooling half of roadmap 0.2 ("CI is green on an empty test"). Repo security settings and branch protection stay for a later task.

## Context
- `CLAUDE.md` — owner-only. Gets a Commands section and uv/pre-commit/mypy under Conventions. Remove "(tooling arrives in Phase 0.2)" from `CLAUDE.md:35`. Keep Current phase at 0.2 and note what remains.
- `docs/roadmap.md` — 0.2 scope and "done when". Not edited.
- `docs/decisions/0009-license-and-public-repo.md` — requires gitleaks in pre-commit and CI.
- `docs/decisions/0010-agent-development-workflow.md` — Layer 1: pre-commit runs ruff and gitleaks and blocks images/PDFs outside synthetic eval data. Layer 3: CI lint and tests.
- `.gitignore` — already ignores `.venv/`, the caches and `evals/data/private/`. No change needed.
- `src/crinkl/.gitkeep` — replaced by `src/crinkl/__init__.py` (docstring only, plus `py.typed`).
- `evals/data/.gitkeep` — the only current eval path. `evals/data/synthetic/` doesn't exist yet. The hook allows that path; this task doesn't create it.
- Repo: `aayush24rai/crinkl`, public, personal account. That matters for gitleaks because its GitHub Action needs a paid license only for organizations. I'd skip the action anyway (see CI below).
- Local tools: uv 0.13.9 is installed. gitleaks, pre-commit and python3.12 are not on PATH. uv provides Python 3.12 and pre-commit. pre-commit builds the gitleaks hook itself, so nothing is installed with brew.

### Files created or changed
| File | Owner-only? | Authorized? |
|---|---|---|
| `pyproject.toml`, `uv.lock` | yes | yes |
| `.github/workflows/ci.yml`, `.github/pull_request_template.md` | yes | yes |
| `CLAUDE.md` | yes | yes |
| `.pre-commit-config.yaml` | treated as owner-only | yes (owner, 2026-11-27) |
| `.python-version` | treated as owner-only | yes (owner, 2026-11-27) |
| `src/crinkl/__init__.py`, `src/crinkl/py.typed` | no (library lane) | — |
| `src/crinkl/.gitkeep` (deleted) | no | — |
| `tests/test_placeholder.py` | no | — |
| `docs/tasks/2026-11-27-phase-0-2-tooling.md` | no | — |
| `docs/roadmap.md` (one line under 1.1) | no | yes (owner, 2026-11-27) |

### Design (defaults; ask before changing any of these)
- **pyproject.toml:** `requires-python = ">=3.12,<3.13"`. No runtime dependencies. `[dependency-groups] dev = ["ruff", "mypy", "pytest", "pre-commit"]`, each pinned with `==` to the version current when the lock is created. Build backend: `uv_build`, which ships with uv.
- **ruff:** `target-version = "py312"`, `line-length = 100`, lint `select = ["E", "F", "W", "I", "B", "UP", "SIM", "S"]`. `S` (bandit) is ignored for `S101` in tests. Uses the ruff formatter defaults.
- **mypy:** `strict = true` over `src/` and `tests/`, with no overrides.
- **pytest:** `testpaths = ["tests"]`, `addopts = "-ra --strict-markers"`, `xfail_strict = true`. The placeholder test imports `crinkl` and asserts the import works, so the test proves the src layout installs.
- **pre-commit:** `ruff-pre-commit` (`ruff-check --fix`, `ruff-format`) and `gitleaks/gitleaks` (hook `gitleaks`), each pinned to an exact `rev` tag. Plus a local hook:
  - id `no-binaries-outside-synthetic`
  - `language: fail`
  - `files: (?i)\.(pdf|png|jpe?g|gif|webp|heic|heif|tiff?|bmp)$`
  - `exclude: ^evals/data/synthetic/`
  - Nothing to install, and it fails with a clear message.
- **CI (`.github/workflows/ci.yml`):**
  - Triggers: `pull_request`, and `push` with `branches: [main]`. `permissions: contents: read`.
  - Job 1 `checks`: steps are `actions/checkout`, `astral-sh/setup-uv` (with the 3.12 python setting), `uv sync --locked`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`, `uv run pytest`.
  - Job 2 `data-files` (added after security review): a full-history checkout and a plain shell image/PDF check over the HEAD tree plus every file added in the PR or push range. See Decisions.
  - Job 3 `gitleaks`: checkout with `fetch-depth: 0`, download a pinned gitleaks release tarball, verify its SHA-256, then scan the full history with repo allowlists ignored:
    - an explicit `--config` written to `$RUNNER_TEMP`, containing gitleaks' built-in rules only (`[extend] useDefault = true`), so any `.gitleaks.toml` in the repo is ignored
    - `--ignore-gitleaks-allow`, so inline `gitleaks:allow` comments are ignored
    - the job fails if any `.gitleaksignore` is tracked, because no v8.30.1 flag stops gitleaks from honouring one at the scan root
  - Every `uses:` is pinned to a full commit SHA with a `# vX.Y.Z` comment, because tags can be moved and SHAs can't.
  - I'd use the release binary instead of `gitleaks/gitleaks-action`. It's one fewer third-party action, it needs no `GITHUB_TOKEN` write scope, and it never needs a license.
- **PR template:** headings What / Why / How tested / Eval delta ("n/a" allowed, with a reason).
- **CLAUDE.md Commands section:**
  - `uv sync`
  - `uv run pre-commit install`
  - `uv run ruff check .`
  - `uv run ruff format .`
  - `uv run mypy`
  - `uv run pytest`
  - `uv run pre-commit run --all-files`

## Out of scope
- Branch protection, CodeQL, `dependabot.yml`, dependency review, secret scanning or push protection settings.
- License headers.
- Anything in Phase 0.3: `lanes.yaml`, lane guard hook, bot account, CODEOWNERS, lane scope check, agent log.
- `README.md`, `SECURITY.md`, `LICENSE`, `docs/decisions/`, `.gitignore`, `api/`, `web/`, `evals/`.
- `docs/roadmap.md`, apart from the one approved line under 1.1.
- Any dependency beyond ruff, mypy, pytest, pre-commit (and the approved `uv_build` backend).
- Pushing to `main`, and merging.

## Verification
Run in order. Record the output for each step.

**Local checks**
1. [ ] `uv sync --locked` exits 0, and `uv run python --version` prints `Python 3.12.x`.
2. [ ] `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy` and `uv run pytest` each exit 0. pytest reports `1 passed`.
3. [ ] `uv run pre-commit install && uv run pre-commit run --all-files` exits 0, with every hook `Passed`, or `Skipped` where no files match.

**Gitleaks blocks a secret**
4. [ ] Add `scratch_secret.txt` containing a fake GitHub token: `ghp_` followed by 36 random alphanumerics, not a real token.
   - `git add` it, then `git commit` it. The commit is rejected, and the `gitleaks` hook shows `Failed`.
   - Then `git reset scratch_secret.txt && rm scratch_secret.txt`.
   - `git log --all --name-only | grep -c scratch_secret.txt` prints `0`.
   - `git log --all -p | grep -c '<the exact fake token generated>'` prints `0`. Report the token only in this terminal session. Never put it in a committed file (this spec included), a commit message, or the PR description.
   - Nothing is pushed while the file exists.

**Edge cases for the binary block**
5. [ ] Staging `docs/x.JPG` (uppercase) makes `uv run pre-commit run no-binaries-outside-synthetic` fail.
6. [ ] Staging `evals/data/synthetic/x.pdf` makes the same command pass.
7. [ ] Unstage and delete both files afterwards. `git status --short` shows neither.

**Edge case for mypy**
8. [ ] A temporary `src/crinkl/_bad.py` containing `def f(x): return x` makes `uv run mypy` fail. That proves the strictness setting is live. Delete the file afterwards.

**Must not change**
9. [ ] `git diff --name-only main...HEAD` lists exactly the files in the table above (with the final test path), and nothing else.
10. [ ] `git diff main...HEAD -- CLAUDE.md` shows changes only in Commands, Conventions and Current phase. Every other section is byte-identical.
11. [ ] `git rev-parse origin/main` is still `657ce3e…`, both before and after the PR is opened.

**CI**
12. [ ] Each `uses:` line in `ci.yml` matches `@[0-9a-f]{40}`. Check with `grep -E 'uses:' .github/workflows/ci.yml | grep -vE '@[0-9a-f]{40}'`, which must print nothing.
13. [ ] Push the branch and run `gh pr create` with the template filled in. `gh pr checks <n> --watch` exits 0, with `checks`, `data-files` and `gitleaks` all passing.

**Review**
14. [ ] The reviewer and security-reviewer subagents run on the diff before the PR opens. Fix their findings, or list them in the PR.

**A PR can't switch off the CI scan** (added after security review)
15. [ ] Run the CI gitleaks step's script, using the local pinned gitleaks binary, in throwaway scratch repos outside crinkl:
    - A leak behind a `gitleaks:allow` comment plus a `.gitleaks.toml` allowlist: exits 1.
    - A leak plus a `.gitleaksignore` holding its fingerprint: exits 1 with the `::error::` message.
    - A nested `.gitleaksignore` with no leak: exits 1.
    - The crinkl branch: exits 0.
    - These tests used the macOS build of gitleaks v8.30.1 from pre-commit. The Linux release binary CI downloads was not tested separately. The owner accepted that, because it's the same version with the same flags.

**CI backs up the binary block** (security review #1, re-review #1 and #2)
16. [ ] Pull the `data-files` job's `run:` text out of `ci.yml` and run it in scratch clones, with the env the workflow passes in:
    - PR adds and then deletes `docs/s.pdf`: exits 1 and lists it.
    - PR adds only a synthetic PNG: exits 0.
    - PR renames a synthetic PNG to `docs/a.PNG`: exits 1.
    - The crinkl branch as a PR, and as a push with a zero `before`: exits 0.
    - A push whose range adds a PDF: exits 1.
    - A push with an unknown `before` SHA: exits non-zero, so it fails closed.

**Hooks pinned by SHA** (added after security review #4)
17. [ ] Each `rev:` in `.pre-commit-config.yaml` is a 40-character SHA with a `# frozen: vX` comment. Check with `grep -E '^\s+rev:' .pre-commit-config.yaml | grep -vE 'rev: [0-9a-f]{40} # frozen: v'`, which must print nothing.
    - Each SHA matches its tag in `git ls-remote`.

## Decisions (owner, 2026-11-27)
- Tests live in top-level `tests/`. The placeholder test is `tests/test_placeholder.py`.
- mypy runs with `strict = true` over `src/` and `tests/`, with no overrides.
- These are also authorized: `.pre-commit-config.yaml`, `.python-version`, and the `uv_build` build backend.
- The stop condition was hit because Go isn't installed. The owner approved letting pre-commit download a Go toolchain into its own cache to build the pinned gitleaks hook. Nothing is installed system-wide.
- ruff 0.17 formats Python code blocks inside Markdown by default. The owner approved `extend-exclude = ["*.md"]`, so ruff can never rewrite docs or ADRs.
- `astral-sh/setup-uv` is pinned to v10.3.3 (`68559e9…`), the latest release at least 14 days old. v10.4.0 was only 7 days old.
- Security review #3: the owner chose to have CI ignore repo allowlists using gitleaks flags where v8.30.1 supports them, and detect-and-fail where it doesn't. Scratch-repo tests found that `--config` and `--ignore-gitleaks-allow` work. `--gitleaks-ignore-path` does not stop a root `.gitleaksignore` being honoured, so CI fails if one is tracked.
- Security review #1, revised after the security re-review:
  - CI backs up the binary block with a `data-files` job. It's plain shell with the pattern defined in `ci.yml`, and it runs no repo code. A first version ran the pre-commit hook in CI, but a PR could relax that through `.pre-commit-config.yaml` or a `src/sitecustomize.py`.
  - It checks the HEAD tree plus every file added in the PR's or push's commit range (`--no-renames --diff-filter=A`), so files added and then deleted, or renamed out of the synthetic folder, are caught.
  - The event values reach the script through `env:`.
- Correctness review: the unapproved `license = "AGPL-3.0-only"` was removed from `pyproject.toml`. "-only" versus "-or-later" is the owner's decision.
- Security re-review #3, confirmed in gitleaks v8.30.1 `config/gitleaks.toml`: the built-in global allowlist skips some paths entirely. Examples: `node_modules/`, `venv/lib/`, `*.dist-info/`, `poetry.lock`/`Pipfile.lock`, and any path containing `gitleaks.toml`. Secrets placed there are never scanned. The owner chose to document this and follow up rather than change CI now.
- Security review #4: the owner approved pinning pre-commit hooks to commit SHAs with `# frozen:` comments.
- Security review #5 (`uv_build` not in the lockfile): no change. uv builds with its built-in backend (`Performing direct build`) and downloads nothing.

## Follow-ups
- **Required before roadmap Phase 1.1 (collecting eval documents):** extend the data-file block to statement and export formats.
  - Formats: `.csv`, `.ofx`, `.qfx`, `.xls`, `.xlsx` and `.zip`, outside an allowed synthetic path.
  - Decide where synthetic CSV statements may live.
  - Consider a content-based binary check, since a renamed file passes a name check.
  - Source: security review #2. Bank statements arrive as CSV, and a real client CSV is plain text that gitleaks won't flag. Needs its own `/task` spec.
  - The owner approved recording it in `docs/roadmap.md` under 1.1 too.
- **Rest of 0.2:** turn on GitHub push protection. It's the real control for secrets, because CI scans only after a push is already public. Then decide whether CI should fail on tracked files under gitleaks' built-in allowlisted paths.
- **At the next gitleaks upgrade:** add a canary self-test to the CI `gitleaks` job.
  - Before the real scan, build a throwaway repo in `$RUNNER_TEMP` containing a token generated at runtime, a `gitleaks:allow` comment and a `.gitleaks.toml` allowlist.
  - Fail the job unless the hardened command catches the token.
  - This proves the hardening on the Linux binary CI actually downloads, which step 15 didn't test. It also catches an upgrade that changes how the flags behave.
  - No token is ever committed.
- **Phase 0.3:** add `.pre-commit-config.yaml` and `.python-version` to the owner-only list in `CLAUDE.md`, `lanes.yaml` and CODEOWNERS. This task already treats them as owner-only, but `CLAUDE.md` doesn't list them yet.

## Open questions
None.
