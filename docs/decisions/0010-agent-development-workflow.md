# 0010. Agent development workflow: lanes, bot identity, human-only merges

- Status: Accepted
- Date: 2026-11-27
- Decider: Aayush Rai

## Context
Crinkl is built mostly by AI coding agents (Claude Code), several at a time, by a solo maintainer. The global setup in the `agent-setup` repo already provides a global CLAUDE.md, permission deny rules (`.env` reads, force pushes, pushes to `main`, `sudo`), the `/task` and `/simplify` skills, and read-only `reviewer` and `security-reviewer` subagents.

Instructions in CLAUDE.md are the weakest guardrail, because an agent can misread or ignore them. Parallel agents also need stable interfaces, or they mostly produce merge conflicts. And an agent that can edit both the code and the eval that grades it will eventually improve its score by weakening the eval.

## Options considered
1. **One agent session at a time, no lanes:** simple, but no parallelism and nothing to learn about scoping.
2. **Scoped lanes with layered enforcement** (this decision).
3. **A large prebuilt kit** (for example Everything Claude Code): many agents and hooks, but too much to understand or audit.
4. **Claude running in GitHub Actions:** needs a paid API key, and the GitHub app asks for workflow permissions.
5. **Agent identity via a GitHub App** instead of a bot account: tokens last an hour, but more setup. A possible later upgrade.

## Decision
Option 2, enforced in layers, each assuming the one before it failed.

**Lanes** (defined once in `lanes.yaml`):

| Lane | Can edit | Cannot touch |
|---|---|---|
| library | `src/crinkl/`, its tests | `evals/`, `api/`, `web/` |
| eval | `evals/`, including the baseline | `src/crinkl/` |
| api | `api/` (from Phase 5) | `src/crinkl/`, `web/` |
| web | `web/` (from Phase 6) | everything else |
| reviewers | nothing (read-only) | all writes |
| owner only | `.github/`, `.claude/`, `CLAUDE.md`, `lanes.yaml`, `docs/decisions/`, dependency files | — |

**Layer 1, inside each session:** one git worktree and branch per lane. Project permission rules add to the global ones (no package installs without asking). A lane guard hook runs before every edit and blocks paths outside the session's lane. Pre-commit runs ruff and gitleaks and blocks images or PDFs outside the synthetic eval data.

**Layer 2, GitHub:** agents push and open PRs as a **separate bot account**. Its fine-grained token is limited to this repo, expires, and has no admin or workflow permission, so it can't change CI. Branch protection on `main` requires a PR, passing checks, and the owner's approval, blocks force pushes, and applies to admins. CODEOWNERS makes the owner a required reviewer for every owner-only path.

**Layer 3, CI required checks:** lint and tests; lane scope check (same `lanes.yaml`); secret scanning; dependency review and CodeQL; eval regression gate against the committed baseline (from Phase 1); RLS isolation test (from Phase 5); PR template filled in.

**Layer 4, the owner:** only the owner merges. Cloud sessions may write code but never merge.

**Rollout:** the shared data contracts (Transaction, Document, MatchResult, payment-method types) merge first as a single sequential task. Then two lanes run in parallel: eval and library. API and web lanes join in their phases.

**Measurement:** an agent log records, per PR, the lane, model, CI runs until green, reviewer findings, owner fixes, and any guardrail that blocked something. Guardrails are tested on purpose by asking an agent to break scope.

## Consequences
- Reusable parts of this setup go back into `agent-setup` as its "client tier" once proven here.
- Reviewer setup is not decided here. Proposed: a Crinkl-specific security reviewer checking ADRs 0002, 0005 and 0008, the official code-review plugin as a second opinion, and a planted-bug benchmark to compare them.
- Every plugin, MCP server, or hook added later is treated like a dependency: approved one at a time, version pinned, and listed with what it can access.
- Each extra parallel session uses up plan capacity faster. Revisit the lane count when the API phase starts.
