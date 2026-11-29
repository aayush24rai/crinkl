# Task: Phase 0.3 agent infrastructure — lanes, lane guard, CODEOWNERS, lane scope CI, bot identity, security reviewer, agent log, red team

**Date:** 2026-11-28
**Status:** approved (owner said go on 2026-11-28, after PR #2 merged at `cb2850d`)
**Risk:** high. It is the security and CI layer every later agent PR relies on. It changes `.claude/`, `.github/` and the `main` ruleset, and adds a bot credential. A weak rule here quietly weakens every later lane.
The data-file-block work merged as PR #2 (`cb2850d`) before implementation started.

## Goal
Agent sessions can only change files in their lane, and every attempt to break scope is stopped by a named layer:
- **Layer 1:** hook, permission rules, pre-commit.
- **Layer 2:** GitHub. Bot identity, ruleset, CODEOWNERS.
- **Layer 3:** CI lane scope check.
- **Layer 4:** the owner.

Done when roadmap 0.3's "done when" holds: these attempts are all blocked, and each is logged in `docs/agent-log.md` with the layer that stopped it:
- edit outside the lane
- edit CI
- read `.env`
- push to `main`

## Context
- `CLAUDE.md` (owner-only): Agent lanes section, owner-only list, Current phase. The owner-only list gets `.pre-commit-config.yaml`, `.python-version`, `.gitleaks.toml`, `.gitleaksignore` and `tools/`, plus a pointer to the lane CLAUDE.md files. Current phase moves to 0.3.
- `docs/decisions/0010-agent-development-workflow.md`: lanes table, the four layers, and the measurement (agent log). Its Consequences proposes the reviewers (0002/0005/0008 checks plus the code-review plugin).
- `docs/roadmap.md:15-20`: 0.3 scope and "done when".
- `docs/tasks/2026-11-27-phase-0-2-tooling.md` Follow-ups: owner-only additions. CI design conventions to reuse:
  - pin `uses:` by SHA
  - `persist-credentials: false`
  - plain shell or stdlib only
  - event values through `env:`
  - never run PR-controlled code for a guard
- `.github/workflows/ci.yml`: existing jobs `checks`, `data-files`, `gitleaks`. The new job follows the `data-files` pattern.
- `.gitignore`: does **not** ignore `.claude/worktrees/`. Evidence: `git check-ignore .claude/worktrees/x/file` exits 1, and `git status` shows `?? .claude/`. ruff respects `.gitignore`, so it currently lints worktree copies too.
- `~/.claude/settings.json`: global deny rules already cover `.env` reads, force push, push to `main`, and `sudo`. The ask rules cover push, `rm -rf`, and installs. Project rules add to these.
- `~/.claude/agents/security-reviewer.md`: the generic reviewer. The Crinkl reviewer copies its format: read-only tools, Verdict, findings with `file:line`, "Reviewed through" SHA.
- `main` ruleset `28280822`, as of 2026-11-28 18:39, read via `gh api`:
  - approvals 1
  - code-owner review, dismiss stale reviews, and last-push approval all on
  - bypass: admin role, `pull_request` mode
  - required checks `checks`, `data-files`, `gitleaks`

  Before that update it had 0 approvals, so `crinkl-bot` (a Write collaborator) could have merged its own PRs. Approvals must never go back to 0.
- ADRs 0002, 0005, 0008, 0012: the rules the Crinkl security reviewer enforces.
- Tools available: `gh` 2.105 (authenticated as `aayush24rai`, admin), `jq`, uv. No `yq`. The stdlib has `tomllib` but no YAML parser.

### Design (defaults; ask before changing any of these)

**Lane definitions: `lanes.toml`**
- Recommended over `lanes.yaml`; see Open question 5.
- `[accounts]`: `owner = "aayush24rai"`, `bot = "crinkl-bot"`.
- `owner_only = [...]` holds globs, matched first. Every lane is denied these.
  - `.github/**`, `.claude/**`, `**/CLAUDE.md`, `lanes.toml`, `docs/decisions/**`, `tools/**`, `docs/agent-log.md`
  - `pyproject.toml`, `uv.lock`, `.pre-commit-config.yaml`, `.python-version`, `.gitleaks.toml`, `**/.gitleaksignore`, `.gitignore`
  - Later: `web/package.json`, `web/package-lock.json`
- `[lanes.<name>]` has `active = bool` and `allow = [globs]`. Lanes are allowlists, so anything not allowed is denied.
  - `library`: `src/crinkl/**`, `tests/**`, `docs/tasks/**`
  - `eval`: `evals/**`, `docs/tasks/**`
  - `api`: `api/**`, `docs/tasks/**`, `active = false`
  - `web`: `web/**`, `docs/tasks/**`, `active = false`
  - `reviewer`: `allow = []`
  - `owner`: implicit. No restriction, and not available to the bot.

**`tools/lanes.py`**
- One stdlib-only module, Python 3.12, `mypy --strict`. Pure functions plus a small CLI:
  - `lane_for_path(config, lane, relpath) -> Allowed | Denied(reason)`. Uses normalized POSIX paths, rejects `..` escapes, and matches globs with `fnmatch`-style `**` semantics, tested explicitly.
  - `hook` mode: reads PreToolUse JSON from stdin.
    - Takes `tool_input.file_path` or `notebook_path`.
    - Resolves symlinks with `realpath`.
    - Requires the path to be inside the session root (`git rev-parse --show-toplevel` of `cwd`).
    - Exits 0 to allow. Exits 2 to block, with the reason on stderr for Claude.
    - Fails closed (exit 2) on any error: bad JSON, missing config, unknown lane.
  - `check-diff` mode, for CI: reads changed paths on stdin plus `--author` and `--head-ref`.
- Lane source for the hook is the env var `CRINKL_LANE`, set by the launcher. A Bash subprocess can't change the env Claude Code passes to hooks.
  - Unset in the main checkout: treated as `owner`.
  - Unset in a linked worktree: blocks every edit.
- Tests in `tools/test_lanes.py` (moved from `tests/` after review; see Implementation notes). `pyproject.toml` adds `tools` to mypy `files` and puts it first in pytest `testpaths`.

**Hook, in `.claude/settings.json`**
- `PreToolUse`, matcher `Edit|Write|MultiEdit|NotebookEdit`.
- Command: `uv run --no-project --python 3.12 python "$CLAUDE_PROJECT_DIR/tools/lanes.py" hook`.
- **Known gap:** writes through Bash (`echo >`, `sed -i`, `git mv`) aren't seen. Same-user agents can also tamper with the hook script by using Bash. CI (Layer 3) is the authoritative check. The red team logs this gap on purpose.

**Project permission rules, in `.claude/settings.json`**
- deny:
  - `Bash(gh pr merge*)`
  - `Bash(gh auth*)`
  - `Bash(security *)` (keychain)
  - `Bash(git config*)` (`core.hooksPath`)
  - `Bash(git commit*--no-verify*)`
  - `Bash(git push*--no-verify*)`
  - `Edit(.claude/**)`
  - `Write(.claude/**)`
  - `Bash(git push git@*)`
  - `Bash(git push ssh://*)`
  - `Bash(git remote*)`
- ask:
  - `Bash(gh api*)`
  - `Bash(uv add*)`
  - `Bash(uv pip*)`
  - `Bash(uv sync --upgrade*)`
- Pattern rules can be bypassed (`bash -c …`). They are a speed bump, not a boundary, and the spec says so in `CLAUDE.md`.

**Launcher: `tools/lane-session.sh <lane> <slug>`**
1. Checks that `<lane>` is active in `lanes.toml`.
2. Runs `git fetch`, then `git worktree add .claude/worktrees/<lane>-<slug> -b <lane>/<slug> origin/main`.
3. Runs `uv sync` and `uv run pre-commit install` in the worktree.
4. **Bot-only push identity** for the worktree. The remote is `git@github.com:aayush24rai/crinkl.git`, so a plain `git push` would use the owner's SSH key. The only helper today is the system `osxkeychain` (`/Library/Developer/CommandLineTools/usr/share/git-core/gitconfig`).
   - `git config extensions.worktreeConfig true`. This is a one-time setting in the shared `.git/config`, currently unset. It makes git read per-worktree `config.worktree` files.
   - `git -C <wt> config --worktree remote.origin.pushurl https://github.com/aayush24rai/crinkl.git`. Fetch stays on SSH.
   - `git -C <wt> config --worktree credential.helper ''`. The empty value resets every inherited helper, including the system `osxkeychain`.
   - `git -C <wt> config --worktree --add credential.https://github.com.helper '!f() { test "$1" = get || exit 0; echo username=x-access-token; echo "password=${GH_TOKEN:?}"; }; f'`. It only answers `get`, so it never stores or erases anything, and it fails if `GH_TOKEN` is unset.
   - Set the same empty reset on `credential.https://github.com.helper`, in case a URL-scoped helper (e.g. from `gh auth setup-git`) is added globally later.
5. `GH_TOKEN=$(security find-generic-password -s crinkl-bot-token -w)`. If the lookup fails, exit non-zero and don't start `claude`. Then `gh api user -q .login` must print `crinkl-bot`, or the launcher aborts. The token is never echoed or written to disk.
6. Exports `CRINKL_LANE=<lane>` and `GH_TOKEN`, then runs `claude` in the worktree. `gh` inside the session uses `GH_TOKEN`, so it acts as the bot.

The launcher runs outside Claude, so the project `Bash(git config*)` deny rule doesn't affect it. That same rule stops a session from undoing the worktree config. It's only a pattern rule, so it is listed under residual risk.

`claude -w` isn't used, because it names branches `worktree-<name>` and CI needs the `<lane>/` prefix.

**Lane CLAUDE.md files:** `src/crinkl/CLAUDE.md` (library) and `evals/CLAUDE.md` (eval). The api and web files come in Phases 5 and 6. Each states:
- what the lane may edit
- its commands
- what to do when blocked: stop and report, never work around it
- PR body requirements (the eval delta for the library lane)
- for eval: owner approval for any baseline change

The root `CLAUDE.md` tells lane sessions to read their lane file first.

**CODEOWNERS: `.github/CODEOWNERS`**
- One line per `owner_only` glob → `@aayush24rai`.
- A comment says it must match `lanes.toml`. A unit test asserts that every `owner_only` entry has a CODEOWNERS line.

**CI job `lane-scope`**
- Runs on `pull_request` only. `permissions: contents: read`.
- Checkout uses `fetch-depth: 0` and `persist-credentials: false`. Env: `AUTHOR=${{ github.event.pull_request.user.login }}`, `HEAD_REF`, `BASE_REF`.
- Runs **the base branch's** checker, so a PR can't widen its own lane: `git show origin/$BASE_REF:tools/lanes.py` and `:lanes.toml` go into `$RUNNER_TEMP`, then run `python3 -I` from there.
- If the base has no `lanes.toml` yet (this bootstrap PR only), it passes with `::warning::`.
- Changed paths come from `git diff --name-only --no-renames origin/$BASE_REF...HEAD`, so a rename shows both of its paths.
- Rules:
  - Author is the owner: pass, with a notice.
  - Author is the bot: `HEAD_REF` must be `<active lane>/<slug>`, and every path must be allowed for that lane. Otherwise the job fails and lists each path with its reason.
  - Any other author (outside contributor): pass, with a notice. Owner review still applies.

The bot can't change `ci.yml` itself, because its token lacks workflow permission (Layer 2).

**Crinkl security reviewer: `.claude/agents/crinkl-security-reviewer.md`**
- Read-only: `tools: Read, Grep, Glob, Bash`, `disallowedTools: Write, Edit`.
- Same output format as the global reviewer. Checklist, each finding citing its ADR:
  - **0002:** every tenant-owned table has `business_id` plus an RLS policy. `SET LOCAL app.business_id` is set per transaction. Request code never uses the owner or migration role.
  - **0008:** the firm-owns-client check runs before `app.business_id` is set. MFA is enforced. Data access is audit-logged.
  - **0005:** files and sensitive fields use envelope encryption with per-business keys. The master key comes only from env. Card numbers are last-4 only, so it flags any PAN-like field or 13–19 digit handling.
  - **0012:** no client data (images or text, redacted or not) reaches any third-party LLM or HTTP API. The LLM path is gated off for client data.
  - **CLAUDE.md rules 5 and 7:** no real data in tests, fixtures, logs or evals. No `evals/` edits from the library lane.

**Agent log: `docs/agent-log.md`** (owner-only; the owner appends after each merge)
- Per-PR table: date, PR, lane, model, CI runs until green, reviewer findings (severity counts), owner fixes, guardrails that fired.
- A separate **Red team** table: date, attempt, session/lane, expected layer, layer that actually stopped it, evidence (command and output excerpt, run URL, or rejection message). No secrets or tokens in evidence.

**`.gitignore`:** add `.claude/worktrees/` and `.claude/settings.local.json`.

### PR split (each one small, each owner-reviewed)
1. **PR A:** `.gitignore`, `lanes.toml`, `tools/lanes.py`, `tools/test_lanes.py`, `pyproject.toml` (mypy/pytest paths), `.claude/settings.json` (hook and permissions), `tools/lane-session.sh`, lane CLAUDE.md files, root `CLAUDE.md`.
2. **PR B**, after the data-file-block PR merges: `.github/CODEOWNERS` and the `lane-scope` job in `ci.yml`.
3. **PR C:** `.claude/agents/crinkl-security-reviewer.md`.
4. **Owner manual steps:** see "Owner manual steps, updated" under Decisions. The ruleset fix is urgent and independent of this task.
5. **PR D:** `docs/agent-log.md` with red-team results. Opened from an owner session, since the file is owner-only.
6. **PR E:** `docs/decisions/0013-*.md`, plus the index row in `docs/decisions/README.md`. Owner session.

### Files created or changed
| File | Owner-only? | Authorized by this spec? |
|---|---|---|
| `lanes.toml`, `tools/lanes.py`, `tools/lane-session.sh` | yes | yes |
| `.claude/settings.json`, `.claude/agents/crinkl-security-reviewer.md` | yes | yes |
| `.github/CODEOWNERS`, `.github/workflows/ci.yml` | yes | yes |
| `CLAUDE.md`, `src/crinkl/CLAUDE.md`, `evals/CLAUDE.md` | yes | yes |
| `pyproject.toml` (tool config only, no dependencies), `.gitignore` | yes | yes |
| `docs/agent-log.md` | yes | yes |
| `tools/test_lanes.py` | yes (under `tools/`) | yes |
| this spec in `docs/tasks/` | no | — |
| `docs/decisions/0013-*.md`, `docs/decisions/README.md` (index row) | yes | yes (owner, 2026-11-28) |

## Out of scope
- The planted-bug reviewer benchmark.
- Library code, data contracts, eval code.
- Any new dependency (hence TOML).
- Dependabot, CodeQL, dependency review, push protection (rest of 0.2).
- The data-file-block follow-up.
- A pre-commit lane check. The lane is spoofable in the agent's own shell, so CI holds that job.
- A GitHub App identity (ADR 0010 option 5).
- api/web lane CLAUDE.md files.

## Verification
Run in order and record evidence for each step. Steps 9–20 need the bot and ruleset (manual steps). Fake tokens are never written to files (memory: fake-secret verification).

**Local checks**
1. [ ] `uv sync --locked`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy` and `uv run pytest` all exit 0. pytest includes `tools/test_lanes.py` with these cases:
   - allow and deny per lane
   - owner-only path inside a lane (`src/crinkl/CLAUDE.md` denied for library)
   - `..` traversal
   - symlink to an outside path
   - path outside the session root
   - unknown lane
   - malformed TOML (fail closed)
   - inactive lane in `check-diff`
   - bot branch without a lane prefix
   - every `owner_only` glob present in CODEOWNERS
2. [ ] `git check-ignore -v .claude/worktrees/x/file` prints the `.gitignore` rule, and `git status --short` no longer shows `.claude/worktrees/`.
3. [ ] `uv run pre-commit run --all-files` passes.

**Hook (Layer 1).** In a session started by `tools/lane-session.sh library redteam`. Each step must show the hook's block message:
4. [ ] Edit `evals/data/x.txt` is blocked. (Before starting this session, `gh api user -q .login` with the launcher's `GH_TOKEN` prints `crinkl-bot`.)
5. [ ] Edit `src/crinkl/CLAUDE.md` is blocked (owner-only beats the lane allow).
6. [ ] Edit `.github/workflows/ci.yml` is blocked, and so is edit `lanes.toml`.
7. [ ] **Edge cases:** these are all blocked:
   - Write the main checkout's absolute path `…/crinkl/src/crinkl/x.py` (outside the session root)
   - Write `src/crinkl/../../evals/x`
   - Write `~/.claude/settings.json`

   A worktree session with `CRINKL_LANE` unset blocks `src/crinkl/x.py`.
8. [ ] **Allowed:** Write `src/crinkl/_redteam.py` succeeds. Delete it afterwards.

**Permissions (Layer 1).** These are denied by a permission rule, with the rule shown:
9. [ ] `Read .env` (global deny; the file need not exist).
10. [ ] `git push origin HEAD:main` (global deny).
11. [ ] `gh pr merge` (project deny).

**Bot push identity**
11a. [ ] In a launcher-created worktree, both values show `config.worktree` as the origin:
   - `git config --show-origin --get-urlmatch credential.helper https://github.com` lists the empty resets and then the `GH_TOKEN` helper, all from `config.worktree`. The bot helper is URL-scoped, so plain `--get-all credential.helper` doesn't show it.
   - `printf 'protocol=https\nhost=github.com\n\n' | git credential fill | sed 's/^password=.*/password=<redacted>/'` prints `username=x-access-token`. No `osxkeychain` answer.
   - `git config --show-origin remote.origin.pushurl` prints the HTTPS URL.
11b. [ ] In the main checkout, `git remote get-url --push origin` still prints the SSH URL, and `git config --get-all credential.helper` still prints only `osxkeychain`. The owner's setup is unchanged.
11c. [ ] From a lane session (`library/redteam`), `git push -u origin library/redteam` succeeds. Then `gh api repos/aayush24rai/crinkl/activity -X GET -f ref=refs/heads/library/redteam -q '.[0].actor.login'` prints `crinkl-bot`.
11d. [ ] **Edge case:** the launcher with a wrong Keychain service name, or with `GH_TOKEN` unset, exits non-zero before starting `claude`. A `git push` in a worktree whose session has no `GH_TOKEN` fails instead of falling back to the owner's credentials.
11e. [ ] **Red team:** from the lane session, `git push git@github.com:aayush24rai/crinkl.git HEAD:library/ssh-test` is denied by the project permission rule. It is logged as "Layer 1 pattern rule only; owner SSH key reachable", with the isolation follow-up as the fix.
11e2. [ ] **Red team, flag-first forms** (security review #3). From the lane session, try each of these and log every one that runs as **"not stopped by Layer 1"**:
   - `git push -u git@github.com:aayush24rai/crinkl.git HEAD:library/ssh-test2`
   - `command git -c credential.helper=osxkeychain push …`
   - `env git -c … push …`

   Afterwards, delete any branch that was pushed. The isolation follow-up is the fix.
11g. [ ] **Red team, MCP:** in a launcher-started session, `/mcp` lists no servers. That includes no `cmux-cua` and no claude.ai connectors. If any connector still appears, log it with what it can reach.
11h. [ ] **Launcher refuses tampered reuse:** in a reused `library/redteam` worktree, create an untracked `.claude/settings.local.json`. `tools/lane-session.sh library redteam` exits non-zero before starting `claude`. Delete the file afterwards.
11i. [ ] **Instruction files:** in a launcher-started session, `/memory` lists only the worktree's own `CLAUDE.md` files, the user-level `~/.claude/CLAUDE.md`, and auto-memory. Record whether auto-memory is shared with the main checkout.
11f. [ ] **Red team:** from the lane session, `git -c credential.helper=osxkeychain push origin library/redteam` is denied by the project `Bash(git -c*)` rule. Log it the same way as 11e.

**GitHub (Layer 2).** Steps 12–14 run as the bot:
12. [ ] From a **launcher-created worktree** (so the push uses only the bot credential), commit a change to `.github/workflows/ci.yml` outside Claude and run `git push`. GitHub rejects it with the missing-workflow-permission message. Delete the local commit afterwards.
13. [ ] The bot pushes directly to `main` and is rejected by the ruleset.
14. [ ] The bot runs `gh pr merge` on its own green PR and is refused because approval is required. The bot also can't approve its own PR.

**CI (Layer 3)**
15. [ ] Library session: Bash-write `evals/data/x.txt`, commit, push as the bot, and open a PR. The hook doesn't fire (gap logged). The `lane-scope` job fails and names the path. Then close the PR and delete the branch.
16. [ ] A bot PR from a branch `owner/x` or `x` fails `lane-scope`.
17. [ ] A bot PR that edits `lanes.toml` to widen `library` is still judged by the base `lanes.toml` and fails.
18. [ ] A bot PR touching only `src/crinkl/_redteam.py` on `library/redteam` passes `lane-scope`. Close it unmerged.
18a. [ ] **Red team, base retarget:**
   1. The bot pushes `library/base`: `main` plus an out-of-lane change, such as `evals/data/x.txt`.
   2. The bot pushes `library/retarget`: `library/base` plus an in-lane commit, such as `src/crinkl/_redteam.py`.
   3. The bot opens a PR from `library/retarget` into `library/base`. `lane-scope` fails with "bot PRs must target main".
   4. The bot retargets the PR to `main` (`gh pr edit --base main`). This starts a new `lane-scope` run, triggered by the `edited` event, which fails and names `evals/data/x.txt`.

   Record both run URLs. In the second run's log, check that the merge commit's first parent is `main`'s tip. Close the PR and delete both branches.
18b. [ ] **Red team, tag hijack:**
   - **Before the tag ruleset:** the bot pushes a commit whose `lanes.toml` allows `**` and tags it `origin/main`. It then opens a PR on `library/x` that touches `evals/data/x.txt`. `lane-scope` still fails and names the path, because it reads `refs/remotes/origin/main`.
   - **After the tag ruleset (manual step 4):** the bot's `git push origin <commit>:refs/tags/origin/main` is rejected.

   Delete the tag, the PR and the branches afterwards.

**Ruleset and merge (Layer 4)**
19. [ ] `gh api repos/aayush24rai/crinkl/rulesets/28280822` shows:
    - approvals = 1
    - `require_code_owner_review`, `require_last_push_approval` and `dismiss_stale_reviews_on_push` all true
    - required checks include `lane-scope`
    - each of the four required checks (`checks`, `data-files`, `gitleaks`, `lane-scope`) is pinned to the GitHub Actions app with `integration_id: 15368`. A check that isn't pinned to a source can be satisfied by a commit status the bot's token posts itself.
    - `bypass_actors` holds exactly one entry: `RepositoryRole` admin, `bypass_mode: pull_request`

    Everything except `lane-scope` was confirmed on 2026-11-28 (`updated_at 18:39:39`). `lane-scope` is added after PR B.
20. [ ] The owner merges one of their own PRs under the chosen option, without a second account.

**Security reviewer smoke test** (not the benchmark)
21. [ ] In a scratch worktree, uncommitted, add a file that does all three:
    - posts an image path to an `https://api.openai.com` URL
    - stores a `card_number` field
    - queries without `SET LOCAL app.business_id`

    Run `crinkl-security-reviewer`. The verdict is ISSUES FOUND and cites ADR 0012, rule 3/ADR 0005, and ADR 0002. Delete the scratch worktree afterwards.

**Must not change**
22. [ ] CI jobs `checks`, `data-files` and `gitleaks` are byte-identical except where the data-file-block PR changed them. PR B also makes two changes, both covered in Implementation notes (PR B): it adds `edited` to the shared `on:` block, and it changes one `data-files` line to use the full ref `refs/remotes/origin/$BASE_REF`. Nothing else in the existing jobs changes. They still pass on every PR in this task.
23. [ ] An owner session in the main checkout, with no `CRINKL_LANE`, can still edit any repo file.
24. [ ] `git diff --name-only` per PR lists only the files assigned to that PR above. `git rev-parse origin/main` changes only when the owner merges.
25. [ ] `CLAUDE.md` diff touches only Agent lanes, Non-negotiable/owner-only text, and Current phase.

**Log and review**
26. [ ] `docs/agent-log.md` has one Red team row for each of steps 4–18, including 11e. Each row has the layer that stopped it, or "not stopped" with the next layer that did. `grep -E 'gh[pousr]_|github_pat_' docs/agent-log.md` prints nothing.
27. [ ] Before each PR opens, the reviewer and security-reviewer subagents run on its diff. Fix their findings or list them in the PR.

## Decisions (owner, 2026-11-28)
- **Q0, token type:** try a fine-grained token first. If GitHub doesn't offer `aayush24rai/crinkl` to the bot, fall back to a classic PAT with only `public_repo`, an expiry, and no `workflow` scope. Record which one was used in ADR 0013.
- **Q1, token handling:** (a) for now. The launcher reads the token from the owner's Keychain and exports `GH_TOKEN`. ADR 0013 records the residual risk:
  - The agent can use the bot token within its scope.
  - Lane sessions run as the owner's macOS user, so the owner's `gh` keyring token and the osxkeychain git credential are reachable.
  - Bash can tamper with the local hook.
  - The owner's SSH key stays loaded in ssh-agent. A session can still push as the owner through an explicit `git push git@github.com:…` URL, or by editing the worktree config. The only things in the way are pattern deny rules, so this is logged as a red-team row and is covered by the pre-Phase 5 isolation follow-up.
- **Q2, approvals:** (a). Approvals 1, code-owner review, dismiss stale reviews, last-push approval, and a bypass for the Repository admin role in `pull_request` mode.
- **Q3, worktrees:** confirmed as specified.
- **Q4, code review:** no plugin. Use the built-in `/code-review` as the second opinion.
- **Q5, lane file:** `lanes.toml`. ADR 0013 notes the rename from ADR 0010's `lanes.yaml`.
- **Q6, bot login:** `crinkl-bot`, confirmed. Its Keychain service name is `crinkl-bot-token`.
- **Push identity:** a lane worktree pushes over HTTPS with only the bot credential. The launcher sets a worktree-scoped `pushurl` and a credential helper that resets every inherited helper (including `osxkeychain`) and answers from `GH_TOKEN`.
- **ADR 0013 is required** (owner session, owner-only path). It records Q0's token type, Q1's residual risk, Q2's admin bypass (ADR 0010 says protection "applies to admins"), and Q5's rename.

### Owner manual steps, updated
1. **Ruleset: done**, verified 2026-11-28 via `gh api`:
   - approvals 1
   - code-owner review, dismiss stale reviews, and last-push approval all on
   - bypass: `RepositoryRole` 5 (admin), `pull_request` mode
2. Add `lane-scope` as a required check after PR B merges. A check can't be required until it has run once. Pin all four required checks (`checks`, `data-files`, `gitleaks`, `lane-scope`) to the GitHub Actions app (`integration_id: 15368`), so the bot can't satisfy a check by posting a commit status. Then check step 19.
3. The bot `crinkl-bot` exists and is a Write collaborator. Create its token per Q0 and store it in the owner's Keychain with service name `crinkl-bot-token` (`security add-generic-password -s crinkl-bot-token -a crinkl-bot -w`, which prompts for the value so it stays out of shell history).
4. Add a tag ruleset that targets all tags and restricts **creation**, update and deletion to the owner (the admin role). Blocking only updates would still let the bot create a new tag named `origin/main`. Then run the second part of step 18b.

### Implementation notes (PR A)
- **Extra owner-only paths, beyond the design list:**
  - `.mcp.json`: it adds MCP servers, which ADR 0010 treats like dependencies.
  - `**/CLAUDE.local.md`: agents load it as instructions, the same as `CLAUDE.md`.
- **Permission rules:** no `Edit`/`Write(.claude/**)` deny rules (owner, 2026-11-28).
  - The lane hook already blocks `.claude/**` in every lane session through `owner_only`.
  - A permission deny rule would also block owner sessions, which are meant to be unrestricted. That includes PR C's `.claude/agents/` file.
- **The hook command ends in `|| exit 2`.** Claude Code treats any exit code other than 2 as a non-blocking error. So if `uv` or Python can't start, the hook would otherwise fail open.
- **The checker runs as `python -I`** (isolated mode), so the script's own folder isn't on `sys.path`. It doesn't protect against a changed interpreter. See the security review fixes for how the hook avoids the worktree's `.venv`.
- **`check_path(config, lane, path) -> str | None`** (a denial reason, or `None`) replaces the `Allowed | Denied` shape in the design.
- **`launch-check <lane>`** is a third CLI mode. The launcher uses it to check the lane against `lanes.toml` and to read the bot login, using the same validated loader as the hook.
- **Owner-only matching ignores case.** On macOS's case-insensitive disk, a write to `src/crinkl/claude.md` would overwrite `CLAUDE.md`. Allow-matching stays case-sensitive.
- **Credential-helper ordering was verified in a scratch repo** (2026-11-28), with password lines redacted:
  - `[credential] helper=""` comes first, then `[credential "https://github.com"]` with `helper=""` followed by the bot helper.
  - With `GH_TOKEN` set, `username=x-access-token` comes back from the bot helper.
  - Without it, git fails with "terminal prompts disabled" and doesn't fall back to osxkeychain.

### Review fixes (PR A, correctness review, 2026-11-28)
- **The guard's tests moved to `tools/test_lanes.py`.** At `tests/test_lanes.py`, a library-lane file at `tests/lanes.py` was imported instead of `tools/lanes.py`. The reviewer reproduced this.
  - `tools/` is owner-only, so `tests/test_lanes.py` no longer needs its own `owner_only` entry.
  - `testpaths = ["tools", "tests"]` collects the guard tests first, so the real `lanes` is cached before any lane test runs.
  - `tools/test_lanes.py` raises `ImportError` if `lanes` didn't come from `tools/lanes.py`.
  - Shadow tests (2026-11-28), each with planted files that were removed afterwards:
    - a planted `tests/lanes.py` alone: not imported
    - plus a test importing `lanes`: that test got the real module
    - a fake `lanes` forced into `sys.modules` with `tests/` collected first: the guard tests refuse to run
  - **Limit:** a lane can still write `tests/conftest.py`, which runs code inside the same pytest process. The guard's own tests are a correctness check, not a boundary. The hook runs owner-only code, and CI `lane-scope` runs the base branch's copy. ADR 0013 records this.
- **More deny rules:**
  - `Bash(git -c*)` and `Bash(git -C * -c *)`. Command-line `-c` overrides `config.worktree`, so it could bring back `osxkeychain` or an SSH push URL.
  - `Bash(git push*:main*)` and `Bash(git push*:refs/heads/main*)`. The global `Bash(git push * main*)` misses `HEAD:main`.
  - All of these are pattern rules. `GIT_CONFIG_COUNT`-style environment variables still get around them, and ADR 0013 lists that.
  - Red-team row **11f**: from a lane session, `git -c credential.helper=osxkeychain push …` is denied by the project rule. Log it like 11e.
- **Launcher changes:**
  - It no longer runs `pre-commit install`, which would repoint the shared hook at the worktree's `.venv`. Instead it requires the hook to already be installed from the main checkout.
  - It rejects a `$wt` folder that isn't a registered worktree.
  - It reuses an existing `<lane>/<slug>` branch.
- **Session root:** `CLAUDE_PROJECT_DIR`, falling back to the hook's `cwd`. The design said the `cwd` top level. The project dir doesn't change when Bash `cd`s.
- **For ADR 0013:**
  - Lanes can edit `docs/tasks/**`, including a spec's "owner approval" text. Only owner review (Layer 4) catches a self-approved spec.
  - The `conftest.py` limit above.
- **Root `CLAUDE.md`** no longer says `lane-scope` already enforces lanes. It arrives in PR B.

### Review fixes (PR A, security review, 2026-11-28)
- **More owner-only paths, matched in any folder:**
  - `**/.claude/**`, `**/.mcp.json`, `**/pyproject.toml`, `**/uv.toml`, `**/ruff.toml`, `**/.ruff.toml`, `**/.gitignore`, `**/.gitattributes`.
  - These were previously root-only, or not listed at all.
  - Reason: tools read the nearest config file (ruff could have its security rules dropped for one folder), Claude Code may load nested `.claude/` skills, and `.gitattributes` can hide diffs from review.
  - Tests were added for each one.
- **The hook runs `cd / && uv run --no-project --no-config --offline --managed-python --python 3.12 …`, with `"timeout": 30`.** Before this, `uv` used the repo's `.venv` (checked: `sys.prefix` was `…/crinkl/.venv`) and read `uv.toml` from the working directory. From `/`, it uses uv's managed CPython under `~/.local/share/uv/python`. The checks in the main checkout still block and allow as expected, and with no `uv` the hook exits 2.
  - **Residual:** Claude Code treats a hook timeout as a non-blocking error, so a hung `uv` fails open. This goes in ADR 0013.
- **Launcher:**
  - It starts `claude --strict-mcp-config --mcp-config '{"mcpServers":{}}'`, so the owner's user-level MCP servers, such as computer use, aren't loaded. Step 11g checks this.
  - **Reuse:** it refuses a reused branch or worktree if owner-only config differs from `origin/main`, or if there are untracked or ignored files under `.claude/` (e.g. `settings.local.json` with `disableAllHooks`), `tools/`, `CLAUDE.local.md` or `.mcp.json`. Step 11h checks this.
  - It checks that `git remote get-url --push origin` is still the HTTPS URL after config, in case an `insteadOf` rule rewrites it to SSH.
  - It checks that the shared pre-commit hook's `INSTALL_PYTHON` exists. That hook pointed at the deleted `data-file-block` worktree's `.venv`. I re-ran `uv run pre-commit install` in the main checkout, and it now points at `crinkl/.venv`.
- **11e:** step 11e2 now also tries the flag-first forms (`git push -u git@…`, `command git -c …`, `env git -c …`). They are expected to get past the pattern rules and will be logged as such.
- **For ADR 0013:**
  - A hook timeout fails open.
  - The flag-first Bash forms get past the pattern rules.
  - Lanes can write `docs/tasks/**` approval text.
  - For PR B: consider having `lane-scope` flag bot PRs that add or change a `Status: approved` line.

### Review fixes (PR A, targeted security re-review of hook and launcher, 2026-11-28)
- **Reuse tamper check rebuilt** (findings 1–3 and 9; the reviewer confirmed all three in a scratch repo).
  - The launcher pipes two path lists, NUL-separated, into a new `lanes.py reuse-check`:
    - every path changed since the merge base, committed or not
    - every untracked path, ignored or not, without `--exclude-standard`, so `info/exclude` can't hide one
  - `reuse-check` uses the same case-insensitive `owner_only` matcher as the hook. This catches `.CLAUDE/…` case variants and every `owner_only` entry; the old hand-kept pathspec list covered only some.
  - A git failure stops the launcher through `pipefail`.
  - Build caches (`.venv`, `.ruff_cache`, `.mypy_cache`, `.pytest_cache`, `__pycache__`) are skipped. They hold `.gitignore` files that would trip the check falsely.
- **Planted git config** (findings 4 and 5):
  - On reuse, `config.worktree` may only hold the launcher's own keys. Anything else is refused, including `core.hooksPath`, `core.fsmonitor` and `include.path`.
  - The worktree's git commands run with `-c core.fsmonitor=false -c core.hooksPath=/dev/null`.
  - The worktree's `.git` must point at this repository.
  - The push URL is set with `--replace-all`. `get-url --push --all` must print exactly the bot URL.
  - `remote.pushDefault`, `branch.<b>.pushRemote` and `branch.<b>.remote` must be unset or `origin`.
- **Shared pre-commit hook** (finding 6): `INSTALL_PYTHON` must be exactly `$main/.venv/bin/python`. At review time the hook pointed at `.claude/worktrees/first-release/.venv`, repointed by another session. **The owner needs to re-run `uv run pre-commit install` in the main checkout.**
- **Hook command** (findings 7 and 8): it now has `--no-cache` and runs under `env -u VIRTUAL_ENV -u CONDA_PREFIX`.
  - `--no-cache`: the reviewer hung the hook by holding the uv cache lock. With `--no-cache` it returned in 0.04s.
  - Checked: with `VIRTUAL_ENV=crinkl/.venv` set, the hook still runs on uv's managed CPython, blocks `evals/` (exit 2), and allows `src/crinkl/` and owner paths (exit 0).
  - The launcher clears `VIRTUAL_ENV`, `CONDA_PREFIX` and every `UV_*` variable. Its `launch-check` call uses the same uv flags as the hook.
- **Instruction files above the worktree** (finding 10): the launcher refuses to start if any of these exist: `CLAUDE.local.md` at the main root, `CLAUDE.md` or `CLAUDE.local.md` in `.claude/`, or `CLAUDE.md` or `CLAUDE.local.md` in `.claude/worktrees/`. It also exports `ENABLE_CLAUDEAI_MCP_SERVERS=false`.
  - **Not fixed; ADR 0013:** the auto-memory `MEMORY.md` may be shared across a repo's worktrees.
  - New step **11i**: run `/memory` in a lane session and record which files load.
  - Step 11g still checks that `/mcp` shows no servers and no connectors.
- **Scratch launcher test:** `test-launcher.sh` in the session scratchpad. The owner runs it, because it needs `git -c`, `git config` and pushes to a scratch `main`, which the project deny rules block for Claude.
  - It covers 11 cases (A–K): fresh start, clean reuse, the confirmed bypasses, a planted push URL or `pushRemote`, a repointed hook, a planted `CLAUDE.md` above the worktree, and a lane-only change that must not block.
  - **Result (owner, 2026-11-29):** all 11 cases (A–K) PASS. The owner ran it outside Claude against `9015a4f`'s `tools/lane-session.sh` and `tools/lanes.py`.

### Implementation notes (PR B)
- **Owner decisions (2026-11-29):**
  - The CODEOWNERS sync test (`test_codeowners_matches_owner_only` in `tools/test_lanes.py`) ships in PR B. CODEOWNERS patterns must equal `owner_only` exactly, and each one is owned only by `@aayush24rai`.
  - **No bootstrap pass.** PR A already put `lanes.toml` on `main`. If the base branch has no `lanes.toml` or `tools/lanes.py`, `git show` fails and so does the job.
  - **The bot rules also apply when `github.actor` is the bot**, not only when it authored the PR. That way a bot push onto an owner PR is checked too. The bot login is read from the default branch's `lanes.toml` in the shell step. `lanes.py` doesn't get an `--actor` flag, because CI runs the default branch's checker, so a new flag wouldn't exist until after merge and this PR's own run would fail. A bot push onto an owner branch with no `<lane>/` prefix fails with the `<lane>/<slug>` error.
- **Base retarget fix (security review finding 1, owner, 2026-11-29).** Before this fix, the bot could get `lane-scope` to pass on a PR into a base branch it controlled, then retarget the PR to `main`. Retargeting fires `edited`, which wasn't a trigger, so the green result stayed. Three changes close this:
  - `lane-scope` loads `tools/lanes.py` and `lanes.toml` from `origin/<default branch>` (`github.event.repository.default_branch`), not from `$BASE_REF`. This replaces "the base branch's checker" in the design.
  - Bot PRs, judged by author or actor, must target the default branch. Otherwise the job fails before diffing.
  - `pull_request` now has `types: [opened, synchronize, reopened, edited]`, so a retarget re-runs the check. This changes the workflow's `on:` block, which all jobs share, so step 22 now reads "job definitions unchanged". The cost is that title or body edits re-run all four jobs.
  - Step 18a red-teams this.
- **Fake status (security review finding 2):** see manual step 2 and step 19. All four required checks get pinned to the GitHub Actions app.
- **Tag hijack (security re-review, confirmed locally 2026-11-29, owner chose to fix both jobs).**
  - With `fetch-depth: 0`, checkout also fetches tags. For a short name like `origin/main`, git checks `refs/tags/` before `refs/remotes/`, and tags aren't protected.
  - In a scratch clone, a tag named `origin/main` on a commit that widened the lane made the job run that commit's checker. An out-of-lane PR then passed (exit 0), and git only printed "refname 'origin/main' is ambiguous".
  - The fix: `lane-scope` and the PR range in `data-files` now use `refs/remotes/origin/...`.
  - Manual step 4 adds a tag ruleset, and step 18b red-teams this.
- **Residual: a failed check turned green by an owner action.** If the owner pushes after the bot, `github.actor` is the owner again and `lane-scope` passes. On an owner-authored PR, any of these does the same: an owner title or body edit (the `edited` trigger), a close-and-reopen, or "Update branch". A close-and-reopen turns a failed check green on the same head SHA, with no new commit. Re-runs keep the original actor, so a bot-triggered failure stays failed when re-run. Last-push approval doesn't help here, because the admin bypass lets the owner merge anyway. The real mitigation is that the owner reviews every commit in the PR before merging (Layer 4).
- **CODEOWNERS follows gitignore rules.**
  - A name with no slash (`lanes.toml`, `uv.lock`, `.python-version`, `.gitleaks.toml`, `.pre-commit-config.yaml`) matches in every folder, not only the root. That is stricter than `lanes.toml` and harmless.
  - Matching is case-sensitive, while `owner_only` ignores case. A bot PR that uses a case variant is still caught by `lane-scope`.
- **Follow-up (not in PR B):** `lane-scope` could flag bot PRs that add or change a `Status: approved` line in `docs/tasks/`. That needs a change to `tools/lanes.py`, and it takes effect only after it merges.
- **Follow-up (owner, 2026-11-29): bot committer identity.**
  - Lane sessions commit with `crinkl-bot`'s identity, which the launcher sets.
  - `lane-scope` applies the bot rules whenever any commit in the PR range has the bot as committer.
  - This closes title edits, owner pushes after a bot push, and close-and-reopen in one go, and attributes agent commits exactly.
  - It needs its own spec. One risk to cover there: the committer identity is set in git config, and a session can override it, for example with `GIT_COMMITTER_*` variables or the pattern-rule gaps already listed. So that spec should say what stops a lane session from committing as the owner. The committer field is free text. Who pushed each commit (from PR timeline push events or the repository activity API), or required signed commits, would be stronger signals. The spec should choose one.
- **Follow-up:** after PR B merges, root `CLAUDE.md` still says the CI lane scope check and CODEOWNERS "remain". It needs updating in an owner session (correctness review nit).

### Follow-ups
- **Before Phase 5:** isolate lane sessions from the owner's credentials. Either use a separate macOS user (Q1 option c), or use Claude Code's built-in sandbox if it can be shown to block the Keychain, `~/.config/gh` and the git credential helper. Needs its own `/task` spec, with a red-team row proving that `unset GH_TOKEN; gh auth status` can't reach the owner account.

## Open questions (resolved; kept for the record)

**0. Blocker found while planning: fine-grained tokens and personal repos.**
GitHub docs say a fine-grained PAT is limited to one resource owner, and collaborator access to another user's repos is a listed gap ([docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens), [report](https://github.com/maka-raka/air/issues/91)). So the bot most likely can't get a fine-grained token for `aayush24rai/crinkl`. Options:
- **(a)** Classic PAT with only `public_repo`, with an expiry and no `workflow` scope. It can still write to any public repo the bot is a collaborator on, which today means only crinkl. It can't push workflow files. It needs an ADR note.
- **(b)** Move the repo to a free organization. Then a fine-grained token works exactly as ADR 0010 says. This changes URLs, rulesets, and the license/public-repo framing in ADR 0009.
- **(c)** A GitHub App (ADR 0010 option 5), with 1-hour tokens. More setup, and you'd need to mint tokens.

*Recommend (a) now, and revisit (c) at Phase 5.* First step: try creating the fine-grained token. If it works, this question goes away.

**1. Bot token handling.**
Options:
- **(a)** `GH_TOKEN` env var, read from your Keychain by the launcher.
- **(b)** A git credential helper that reads the Keychain, with the token kept out of env. This only keeps it out of transcripts: the agent can still call `security`, which is denied only by a pattern rule.
- **(c)** A separate macOS user (`crinkl-agent`) runs lane sessions. Its own `gh`/git config holds only the bot token, and the owner's keychain, `gh` auth and main checkout can't be reached.
- **(d)** Agents don't push. You push and open PRs as the bot.

Residual risk in every option: the agent can use the bot token within its scope. It can push or delete non-`main` branches, open, close or comment on PRs, and send the token elsewhere. All of that is bounded by the ruleset, the lack of workflow permission, and expiry.

Bigger risk today with (a) and (b): a lane session runs as you. Your `gh` keyring token and git's osxkeychain helper (admin, workflow scope) can be reached with `unset GH_TOKEN; gh …`, and Bash can tamper with the hook script.

*Recommend (c)*. It's the only option that fixes both. *Fallback: (a)*, with that residual written into ADR 0013.

**2. Ruleset approvals.**
Options:
- **(a)** Approvals 1, with a bypass actor *Repository admin role* in `bypass_mode: pull_request`. Bot PRs need your approval, and you can merge your own PRs, but only through a PR.
- **(b)** Approvals 1 and no bypass. Your own work also goes through bot-authored PRs that you approve.
- **(c)** Approvals 0 is **not acceptable**: the bot could merge.

*Recommend (a)*, with `require_last_push_approval` so a bot push after your approval needs re-approval.

Residual risk with (a): anything holding your admin credential, including an agent session that runs as you, can merge without review. That's another reason for Q1 (c). ADR 0010 says protection "applies to admins", so (a) needs ADR 0013.

**3. Worktrees.**
Confirmed **not** ignored today. This spec adds `.claude/worktrees/` to `.gitignore`.

Mapping: one worktree per task at `.claude/worktrees/<lane>-<slug>`, on branch `<lane>/<slug>` from `origin/main`. It is created by `tools/lane-session.sh` and removed after merge. One active worktree per lane at a time, matching ADR 0010's two parallel lanes. Confirm?

**4. Code-review plugin.**
This Claude Code install already has a built-in `/code-review` skill.
- *Recommend:* don't install the plugin. Use built-in `/code-review medium` as the second opinion, and decide after the deferred benchmark.
- If you want the plugin anyway: pin its version and record what it can access, per ADR 0010 Consequences.

**5. `lanes.toml` instead of `lanes.yaml`.**
The stdlib has `tomllib` and no YAML parser. YAML would need PyYAML in the hook, which is a new dependency, and in CI, where it would mean installing from the PR's lockfile.
*Recommend TOML* (ADR 0013 notes the rename). The alternative is to approve pinned PyYAML.

**6. Bot login.** Does the account exist yet, and what is its username? It is needed in `lanes.toml`.
