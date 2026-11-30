# Task: Add the demo-slice milestone to the roadmap and brief, with its open options (docs only)

**Date:** 2026-11-28
**Status:** superseded (by the first release, #6, which the pilot later replaced; [ADR 0015](../decisions/0015-pilot-stack.md))
**Risk:** low. Docs only, additions only, and one revert undoes it. No code, auth, or data paths.

## Goal
Record the owner's decision of 2026-11-28:

- **Decision:** add a "demo slice" milestone before the matching engine: phone photo upload → receipt extraction (vendor, date, total) → a searchable, organized archive, shown in a simple interface. Matching stays the core of v0.1 and comes after the demo.
- **Constraint:** the demo runs locally with synthetic receipts and public receipt datasets only (no real client data). Auth, MFA, RLS and encryption stay required before any client data, as in v0.1.

The demo's open choices go into the brief as options with tradeoffs, not as decisions: the interface, which roadmap steps it pulls forward from Phases 3, 5 and 6, whether it needs the api or web lane activated in the lanes file, and a license check for public receipt datasets (CORD, SROIE).

Done means: a reader of the roadmap sees the demo milestone between Phase 1 and Phase 2 with a "done when", and a reader of the brief finds the decision, the constraint, and the four open questions, each with options the owner can pick from.

## Context
- `docs/roadmap.md`: phases and "done when"s. The new section is unnumbered (items D.1–D.4) and sits between Phase 1 and Phase 2, so references like "Phase 5.9" stay valid. The demo needs 1.0 (contracts) and synthetic receipts from 1.1, and nothing from Phase 2 (statements).
- `docs/brief.md`: scope, decisions table, open questions, risks.
- `docs/decisions/0002-row-level-security.md`: RLS on every tenant-owned table. It applies if the demo starts real api tables.
- `docs/decisions/0007-receipt-archive.md`: archive layout (year / month / vendor) and decrypt-then-filter search. The demo archive borrows the layout, not the storage or encryption.
- `docs/decisions/0010-agent-development-workflow.md`: lanes and rollout. The api lane joins in Phase 5 and the web lane in Phase 6. The lanes file is owner-only.
- `docs/decisions/0012-extraction-data-policy.md`: the LLM path runs only on synthetic receipts and the developer's own receipts. Public datasets aren't in that list.
- `docs/decisions/0014-v0-1-card-and-cash.md`: v0.1 matches card and cash. Not changed here.
- `CLAUDE.md`: `src/crinkl/` is a pure library with no network, rule 2 (no client data to LLMs), rule 5 (no real user data in tests or evals), owner-only paths.
- `.pre-commit-config.yaml`: blocks images and data files outside `evals/data/synthetic/`, so public dataset files can't be committed elsewhere.
- Lanes file name: ADR 0010 says `lanes.yaml`. The owner asked for the neutral wording "the lanes file" in these docs.

### ADR impact (proposed, not written)
- Interface option A needs no ADR.
- Options B and C activate the api and/or web lane before Phase 5/6. That amends ADR 0010's rollout and needs a note or new record.
- Running the LLM path on CORD or SROIE goes beyond ADR 0012's "synthetic and own receipts only" and needs a note on ADR 0012.

## Out of scope
- `docs/decisions/`, the lanes file, `CLAUDE.md`, `.github/`, `.claude/`, code, eval data.
- Deciding any of the demo's open options.
- Renumbering phases, or changing or deleting existing roadmap or brief lines.
- Stating any dataset's license as fact.

## Verification
- [ ] `git merge-base --is-ancestor origin/main HEAD` exits 0 right before the commit.
- [ ] `git diff --name-only origin/main...HEAD` lists exactly `docs/brief.md`, `docs/roadmap.md`, `docs/tasks/2026-11-28-demo-slice.md`.
- [ ] `git diff --numstat origin/main...HEAD -- docs/brief.md docs/roadmap.md` shows 0 deleted lines for both files (additions only).
- [ ] Must not change: `diff <(git show origin/main:docs/roadmap.md | grep -E '^(### Phase|- \*\*[0-9]+\.[0-9]+\*\*)') <(grep -E '^(### Phase|- \*\*[0-9]+\.[0-9]+\*\*)' docs/roadmap.md)` prints nothing. Phase headers and numbered steps are unchanged.
- [ ] `grep -n '^### ' docs/roadmap.md` shows "Demo slice" after "Phase 1" and before "Phase 2".
- [ ] The demo section has a *Done when:* line, plus the local-only constraint and the auth/MFA/RLS/encryption constraint. `grep -c 'MFA, RLS' docs/brief.md docs/roadmap.md` is ≥ 1 for each file.
- [ ] The brief's Open questions contain the interface options A, B and C with tradeoffs, the pulled-forward steps from Phases 3, 5 and 6, lane activation naming "the lanes file" as owner-only, and CORD and SROIE license checks. `grep -nE 'CORD|SROIE|lanes file' docs/brief.md` finds each one under Open questions.
- [ ] Nothing is decided: no new Decisions-table row picks an interface, a pulled-forward step, or a lane (check by reading the diff).
- [ ] Edge case, no license asserted: `git diff origin/main...HEAD -- docs/brief.md docs/roadmap.md | grep '^+' | grep -iE 'cc[- ]by|creative commons|apache|mit licen|[^a]gpl'` prints nothing.
- [ ] Edge case, ADR implications appear only as proposals: options B and C mention ADR 0010, the LLM-on-public-data item mentions ADR 0012, and `git diff --name-only origin/main...HEAD -- docs/decisions` is empty.
- [ ] Edge case, lanes file name: `git diff origin/main...HEAD -- docs/brief.md docs/roadmap.md | grep '^+' | grep -E 'lanes\.(toml|yaml)'` prints nothing.
- [ ] `uv run pre-commit run --all-files` passes.
- [ ] The reviewer and security-reviewer subagents report no blocking findings on the diff.
- [ ] A PR is open against `main` from `worktree-demo-slice` (`gh pr view --json baseRefName,headRefName`), with no attribution trailer. Nothing was pushed to `main`.

## Open questions
None for this docs task. The demo's own options are recorded in the brief for the owner to decide.
