# Task: Replace the demo slice with a secure first release (early access) in the roadmap and brief (docs only)

**Date:** 2026-11-28
**Status:** done (replaced by the pilot, [ADR 0015](../decisions/0015-pilot-stack.md); see the roadmap's Pilot section)
**Risk:** low. Docs only, two files plus this spec, one revert undoes it. It plans security work but changes no code, auth, data, or config.

## Goal
Record the owner's decisions of 2026-11-28:

- The first thing the firm uses is a **secure early version: v0.1 without matching**. Non-technical firm staff use it on their own, on phone and desktop, with no walkthrough. They upload real client receipts, so firm login with MFA, tenant isolation, encryption, the audit log, real hosting, and a privacy page are required before any firm access.
- It is a **mobile-friendly web app** with phone camera capture in the browser, not a native app.
- The **eval harness (eval lane) and extraction (library lane) are built in parallel**. Extraction can't merge until the harness exists.
- **Matching comes after the first release.**

Done means: the roadmap's "Demo slice" section is gone and a "First release (early access)" section in its place lists, in build order, the steps it pulls from Phases 1, 3, 5, 6 and 7, with a "done when". The brief's scope, decisions, risks, success criteria and open questions match. Lane activation timing is proposed, not decided.

## Context
- `docs/roadmap.md`: phases with "done when"s. The "Demo slice" section (D.1–D.4, local/synthetic-only constraint) sits between Phase 1 and Phase 2 and is replaced in place. Phase and step numbers stay.
- `docs/brief.md`: scope, decisions table, rejected options, open questions, risks, success criteria. Demo-slice text is in Scope/In, the Decisions table, Open questions (Interface A/B/C, steps pulled forward, lane activation, CORD/SROIE) and Risks.
- `docs/tasks/2026-11-28-demo-slice.md`: the spec this supersedes. Not edited (not an allowed file).
- ADRs (read, not changed): 0002 RLS, 0005 envelope encryption + R2, 0007 archive (year/month/vendor, audit pack), 0008 firm → clients + MFA, 0010 lanes and rollout ("API and web lanes join in their phases"; lanes file is owner-only; revisit lane count when the API phase starts), 0012 LLM path off for client data, 0014 card + cash.
- `CLAUDE.md`: pure-library rule, rules 1–7, owner-only paths. Not changed; its "Current phase" line stays as is.
- Wording: say "the lanes file", not its file name (owner's wording from the demo-slice PR).

### Owner answers (2026-11-28)
- Include manual entry and fixing of extracted receipt fields (receipt half of 5.6 and 6.4, no bank-line side).
- Include all of 5.8 (quotas, account and data deletion) and 5.9 (archive API, audit pack, 10,000-receipt latency test).
- Keep CORD/SROIE as a short eval-lane open question.
- After the security review, add three items to the brief: no client data to any outside service beyond the approved hosting, database and storage providers (ADR 0012 note proposed); staging fully separate from production (own database project, bucket, master key, secrets; synthetic data only); the usability test runs on staging with synthetic or printed receipts only. The other security follow-ups stay in the PR body for the MFA ADR and the upload step's spec.

### Roadmap change
Replace the Demo slice section with `### First release (early access; owner decision 2026-11-28)`, same position (after Phase 1, before Phase 2). Content:

- One-paragraph summary: v0.1 without matching; real client receipts; mobile-friendly web app with in-browser camera capture, not native; matching (Phase 4) and statements (Phase 2) follow. Phase 2 can run in the library lane once extraction merges, in parallel with the api and web work.
- **Constraint:** no firm access and no real client receipts until every step below and the done-when are met. Staging uses synthetic data only. The LLM path (3.5) is not deployed and stays off for client data (ADR 0012).
- **Build order**, by step number:
  1. *Before lanes split:* 0.2 and 0.3 done; 1.0 contracts merged.
  2. *In parallel, eval lane:* 1.1 (receipts first; statements can follow before Phase 2), 1.2 (receipt fields first; match labels before Phase 4), 1.3 harness. *Library lane:* 3.1, 3.2, 3.3, 3.6. Extraction PRs merge only after 1.3 is merged and gates them (CLAUDE.md rule 6).
  3. *Decisions before the api and web lanes start:* MFA method, staff roles, hosting provider, 6.0 frontend stack ADR (brief open questions).
  4. *api lane:* 5.1, 5.2, 5.3, 5.5, 5.7, 5.4, 5.6 (upload, job status, receipt results, manual entry and field fixes only), 5.9, 5.8.
  5. *web lane* (after 6.0 and 5.2): 6.1, 6.2 (receipts received and last activity only), 6.3 (with phone camera capture in the browser), 6.4 (manual entry and field fixes on receipts only), 6.6, 6.8 (including a phone-sized viewport).
  6. *Deploy:* 7.1 and 7.2 (staging as soon as 5.1 exists, synthetic data only), 7.3, then 7.4 (security audit, privacy page, terms) last before access.
- *Done when:* a non-technical person with no walkthrough can sign in (with MFA), photograph a receipt on a phone, and find it in the archive on desktop; the 5.3 isolation test passes in CI; extraction is gated by the 1.3 harness; 7.4 is done with no open high-severity findings; the privacy page is live; production is deployed with owner approval.

Elsewhere in the roadmap:
- Pulled steps get a short suffix in their phase, e.g. `*(first release)*` or `*(first release: receipt side only)*` for 5.6, 6.2, 6.4, so remaining v0.1 work stays visible. No other step text changes, except:
- 8.1 becomes: the firm, already on the first release, starts using card and cash matching.
- Phase 2, Phase 4, v0.2, v0.3, v1.0: unchanged.

### Brief change
- **Success criteria:** add the no-walkthrough criterion; add "no firm access before MFA, the isolation test, encryption, the audit log, real hosting and the privacy page are in place".
- **Scope / In:** replace the demo-slice bullet with a first-release bullet (what's in, real data, required security, mobile web with in-browser camera). **Out:** add native mobile apps; statements and matching in the first release (they follow).
- **Decisions table:** replace the demo-slice row with rows for: first release before matching, with required security; mobile-friendly web app, not native; eval harness and extraction in parallel, extraction merges after the harness. Record column: "Roadmap". Existing ADR rows unchanged.
- **Options explored and rejected:** add the local synthetic-only demo slice and its interface options A/B (a real firm needs to use it; demo code would be thrown away) and a native app (two app stores, more work, camera works in the browser). Option C (start of the real dashboard) is what the first release does.
- **Open questions:** remove the Demo slice block. Add/update:
  - **Frontend stack:** shadcn/ui proposed; needs an ADR (6.0) before the web lane starts, now in the first release.
  - **Hosting provider** for the API and web app on free tiers: candidates are compared in an ADR on data terms, cold starts, limits, region and fit with the Safeguards Rule. No provider named in this PR.
  - **Usability test:** how the no-walkthrough goal gets tested (e.g. who, which tasks, which devices, pass bar).
  - **MFA method** and **staff roles:** note they are needed before 5.2, now in the first release.
  - **Lane activation** (proposal, owner-only change to the lanes file later): *Proposed:* activate the api lane once 1.0 is merged and the MFA method and hosting provider are chosen; activate the web lane once 6.0 is accepted and 5.2 is merged. *Alternative:* activate the api lane only after extraction merges, so at most three lanes run at once (cheaper on plan capacity, slower). Either way, a note on ADR 0010 records the timing and the lane-count revisit.
  - **Public receipt datasets (CORD, SROIE):** short eval-lane question; unused until license check, a rule 5 note, and an ADR 0012 note (for the LLM path); downloads never committed.
- **Risks:** replace the demo-slice risk with: real client data in an early release (mitigated by the required security steps, 7.4 before access, synthetic-only staging); usability for non-technical staff with no walkthrough; phone browser differences (iOS Safari vs Android Chrome camera capture) and large photo uploads on mobile networks; phone photos carry EXIF metadata including location (decide stripping in 5.5/6.3); the first release delays matching, the portfolio core (mitigated by limiting pulled steps, Phase 2 in parallel); free-tier hosting with real data (part of the hosting question).

### ADRs to propose (not written here)
- Frontend stack (6.0).
- Hosting provider for API and web app.
- MFA method (security model).
- Note on ADR 0010: api and web lane activation timing, lane count vs plan capacity.

## Out of scope
- `docs/decisions/`, the lanes file, `CLAUDE.md`, `.github/`, `.claude/`, code, eval data, `docs/tasks/2026-11-28-demo-slice.md`.
- Choosing a frontend stack, hosting provider, MFA method, or lane timing.
- Renumbering phases or steps.
- Changing v0.2, v0.3, v1.0, Phase 2 or Phase 4.

## Verification
- [ ] `git merge-base --is-ancestor origin/main HEAD` exits 0 right before the commit.
- [ ] `git diff --name-only origin/main...HEAD` lists exactly `docs/brief.md`, `docs/roadmap.md`, `docs/tasks/2026-11-28-first-release.md`.
- [ ] Must not change, numbering: `diff <(git show origin/main:docs/roadmap.md | grep -oE '^(### Phase [0-9]+|- \*\*[0-9]+\.[0-9]+\*\*)') <(grep -oE '^(### Phase [0-9]+|- \*\*[0-9]+\.[0-9]+\*\*)' docs/roadmap.md)` prints nothing.
- [ ] Must not change, later versions: `diff <(git show origin/main:docs/roadmap.md | sed -n '/^## v0.2/,$p') <(sed -n '/^## v0.2/,$p' docs/roadmap.md)` prints nothing.
- [ ] Must not change, Phases 2 and 4: `diff <(git show origin/main:docs/roadmap.md | sed -n '/^### Phase 2/,/^### Phase 3/p;/^### Phase 4/,/^### Phase 5/p') <(sed -n '/^### Phase 2/,/^### Phase 3/p;/^### Phase 4/,/^### Phase 5/p' docs/roadmap.md)` prints nothing.
- [ ] Must not change, ADR rows: `diff <(git show origin/main:docs/brief.md | grep '| ADR') <(grep '| ADR' docs/brief.md)` prints nothing.
- [ ] Demo slice gone: `grep -niE 'demo slice|\*\*D\.[1-4]\*\*' docs/roadmap.md` prints nothing, and `awk '/^## Options explored/{f=1} /^## Constraints/{f=0} !f && tolower($0) ~ /demo slice/' docs/brief.md` prints nothing (mentions only under rejected options).
- [ ] `grep -n '^### ' docs/roadmap.md` shows "First release" after "Phase 1" and before "Phase 2".
- [ ] Section lists every pulled step: with `S=$(sed -n '/^### First release/,/^### Phase 2/p' docs/roadmap.md)`, each of `1.0 1.1 1.2 1.3 3.1 3.2 3.3 3.6 5.1 5.2 5.3 5.4 5.5 5.6 5.7 5.8 5.9 6.0 6.1 6.2 6.3 6.4 6.6 6.8 7.1 7.2 7.3 7.4` is found by `grep -F` in `$S` (loop prints any missing; must print nothing).
- [ ] Section names every required safeguard: each of `MFA`, `isolation`, `encryption`, `audit log`, `privacy page`, `no walkthrough`, `camera`, `not a native` / `not native` is found in `$S` (case-insensitive).
- [ ] Edge case, matching and LLM excluded: in `$S`, `grep -nE '\b4\.[1-5]\b|\b2\.[1-4]\b|3\.5'` shows only lines that say these steps are not in the first release or stay off (inspect output).
- [ ] Edge case, parallel lanes with merge gate: `$S` states extraction merges only after 1.3 (inspect the line).
- [ ] Brief success criteria and open questions: `grep -n 'no walkthrough' docs/brief.md` hits under Goals and success criteria; the Open questions section contains frontend stack with "before the web lane starts", hosting provider, usability test, lane activation (with "the lanes file" and "owner-only"), and CORD/SROIE (inspect with `sed -n '/^## Open questions/,/^## Risks/p' docs/brief.md`).
- [ ] Nothing decided that the owner hasn't: `git diff origin/main...HEAD -- docs/brief.md docs/roadmap.md | grep '^+' | grep -E '\b(Render|Fly\.io|Vercel|Netlify|Railway|Koyeb|Heroku|Cloudflare Pages)\b'` prints nothing; no Decisions row picks a frontend stack, MFA method, or lane timing (read the diff).
- [ ] Edge case, lanes file name: `git diff origin/main...HEAD -- docs/brief.md docs/roadmap.md | grep '^+' | grep -E 'lanes\.(toml|yaml)'` prints nothing.
- [ ] Security additions: `grep -nE 'any other outside service|own master key|testers never photograph' docs/brief.md` finds all three, the first two under Data and security.
- [ ] No ADR written: `git diff --name-only origin/main...HEAD -- docs/decisions` is empty.
- [ ] `uv run pre-commit run --all-files` passes.
- [ ] The reviewer and security-reviewer subagents report no blocking findings on the diff.
- [ ] A PR is open against `main` from `worktree-first-release` (`gh pr view --json baseRefName,headRefName`), with no attribution trailer; PR body lists the proposed ADRs and the lane-activation proposal. Nothing pushed to `main`.

## Open questions
None for this docs task. The new product questions are recorded in the brief for the owner.
