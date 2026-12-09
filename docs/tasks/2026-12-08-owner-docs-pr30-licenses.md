# Task: #30 licenses regeneration, and the owner docs PR for #35–#40

**Date:** 2026-12-08
**Status:** approved (owner, 2026-12-08)
**Risk:** low. Job 1 commits one generated JSON file to a Dependabot branch. Job 2 changes only docs: two owner-only files the owner named, plus non-owner docs. No code, CI, migrations or settings change. The main risks: (a) privacy, since the repo is public, so no keys, URLs of the project or Worker, or firm details; (b) the ADR citation being misquoted.


## Goal
1. Dependabot PR #30's `web` check passes. Its drift test (`licenses.test.tsx` › "the npm components are exactly the production packages in package-lock.json") currently fails because `web/src/licenses/licenses.generated.json` predates the bump.
2. STATUS, the journal, the pilot contract, manual-config, the runbook and ADR 0018 match what happened in #35–#40 and in today's Worker deploy.

## Context
- **#30** (`dependabot/npm_and_yarn/web/minor-and-patch-55e1215264`, head `eb07edf`, based on `4d81bdd`): production bumps are `@supabase/supabase-js` 2.119.0→2.119.1 and `react-router-dom` 7.18.5→7.18.6. Dev bumps: `supabase` 3.2.0, `typescript-eslint` 8.73.0, `vitest` 5.1.1. `git merge-tree` against `origin/main` reports no conflicts.
- **Publish dates** (`npm view <pkg> time`, checked today): supabase-js 2.119.1 on 2026-11-18, react-router-dom and react-router 7.18.6 on 2026-11-18, supabase 3.2.0 on 2026-11-16, typescript-eslint 8.73.0 on 2026-11-16, vitest 5.1.1 on 2026-11-18. All are 20 to 22 days old, so the 14-day rule passes. cross-spawn 7.1.2 (#41) was published 2026-11-29 03:57 UTC, so it clears the rule on 2026-12-13.
- `web/scripts/licenses.mjs` with `npm run licenses` (`web/package.json:14`) and `--check`.
- PR descriptions: `gh pr view 35 36 38 39 40`.
  - #35: STATUS bullet (already added by #37), contract line 59 (superseded by #38's wording), journal size findings.
  - #36: no unapplied STATUS or journal proposal. Its only owner action, `npm run licenses`, shipped in #37.
  - #38: contract lines 17, 59, 157 and 181; STATUS line 19 plus a bullet; journal findings.
  - #39: STATUS bullet, Release 1 tick, follow-ups (`confirmed_at`, the `receipt_date` range, known limits); journal.
  - #40: after-merge items (deploy, record the commit, two-week watch).
- `docs/STATUS.md`: Last updated (l.3); Product code (l.19, 28–29); Retention (l.30); CI (l.32); Release 1 (l.52, 54–55); merged table (stops at #36); Next steps l.118; Deferred: Dependabot (l.135), npm audit (l.164), Backups (l.166–172).
- `docs/journal/2026-12-03.md`: append a "Later" block at the end, nothing above it edited (owner decision). `docs/journal/2026-12-08.md` is new.
- `docs/tasks/2026-11-29-pilot-contracts.md` (owner-only, named): Status l.4, Amendments l.9–18, Storage l.59, Upload order l.157, web auto-crop l.181, Help l.18 and Who builds what.
- `docs/manual-config.md`: Ruleset `main` required checks; Cloudflare Pages preview; Worker "Deployed version".
- `docs/runbook.md` l.118–147, Keep-alive Worker.
- `docs/decisions/0018-record-retention-backups-archive.md` (owner-only, named): §7 bullet l.22. The record has no `## Notes` yet; `docs/decisions/README.md:5` allows dated notes.
- **Official source for §7:** `https://www.irs.gov/pub/irs-irbs/irb97-13.pdf`. Text was extracted today with a stdlib zlib script. §7 is on bulletin page 11 (1997-13 I.R.B. 9 starts the Rev. Proc.). Verbatim: "This revenue procedure permits the destruction of the original hardcopy books and records and the deletion of the original computerized records (other than "machine-sensible" records required to be retained by Rev. Proc. 91-59, 1991-2 C.B. 841), after the taxpayer: (1) has completed its own testing of the electronic storage system that establishes that hardcopy or computerized books and records are being reproduced in compliance with all the provisions of this revenue procedure; and (2) has instituted procedures that ensure its continued compliance with all the provisions of this revenue procedure."
- **Verified today:** ruleset 28280822 already requires `workers`, along with the existing five checks (`gh api …/rulesets/28280822`). `workers` passed on `5f53eba`. The last commit to touch `workers/` is `5f53eba` (#40).

## Design

### Job 1: #30 (owner, outside the main checkout)
1. `git worktree add <scratchpad>/pr30 origin/dependabot/…-55e1215264`, then `git switch -c pr30-licenses` there. The worktree lives outside `~/dev/crinkl`.
2. `git merge --no-edit origin/main`. A conflict means stop and report.
3. In `web/`: `npm ci`, then `npm run licenses`, then `npm run licenses -- --check` (must exit 0), then `npm test`. Only `web/src/licenses/licenses.generated.json` may change.
4. Commit: "Regenerate licenses for the minor-and-patch bump (#30)". No trailers.
5. `git push origin HEAD:dependabot/npm_and_yarn/web/minor-and-patch-55e1215264`. This is a fast-forward, so no force push.
6. `git worktree remove` it (after `cd` to the main checkout), delete the local `pr30-licenses` branch, and `git worktree prune`.

### Job 2: owner docs PR (branch `owner/docs-2026-12-08` from `origin/main`, main checkout)
**STATUS**
- Last updated: 2026-12-08 (keep-alive Worker deployed; docs for #35–#40; #30 licenses; #41 waiting).
- Product code: l.19 says the stored photo is cropped since #38. Add bullets for cropped stored photo (#38) and yearly archive (#39, with #39's proposed wording: index.csv, README with the Rev. Proc. 97-22 §4.01(5) description, SHA256SUMS; Chrome and Edge only).
- Retention line: replace "Nothing built yet" with: keep-alive deployed 2026-12-08, archive and crop built; the backup change below.
- CI: `workers` is a required check. Cloudflare Pages preview branches are set to None.
- Release 1: tick the yearly archive "(#39, merged 2026-12-03)" and cropped photos "(#38, merged 2026-12-03)". Keep-alive stays unticked: "deployed 2026-12-08 from 5f53eba; tick after 2026-12-22 with no pause warning and a verified first run".
- Merged table: add rows #37, #38, #39 and #40.
- Next steps l.118: the first monthly ops checklist, then the remaining Release 1 items (the R2 backup, storage-watch Worker and R2 restore drill are MVP, per the decision below).
- Deferred:
  - Dependabot: #41 (cross-spawn 7.1.2, security) waits until 2026-12-13; #30 has regenerated licenses and awaits review. The npm audit line points to #41.
  - Keep-alive watch with dates 2026-12-08 to 2026-12-22, plus the open first-run check (log `keep-alive ok: 401 42501`, no `apikey` in the trace).
  - From #39: `confirmed_at` column (api lane, D1); `receipt_date` range check; known limits (unencrypted ZIP, signed URL expiry on slow links, no photo response size cap).
  - From #35/#38: real-iPhone memory check; confirm box not stored (api and contract change, proposal only); bad detection crops the only copy; Crop → Done drops density to about 6.3 px/mm.

**Journal**
- Append to `2026-12-03.md` a "Later: #35, #38 and #39 findings (recorded 2026-12-08)" block:
  - #35 size findings, and that WebKit encodes about 2x Chromium's bytes.
  - #38 size table summary: receipts per GB 1,336→3,158 on Chromium and 711→1,337 on WebKit; the narrow case no longer hits 2 MB.
  - #38 owner decisions 1–3, which reverse 2026-12-02.
  - #39 decisions D1–D4, the UTC year, the year range 1–9999, reviewer fixes, and the port-4173 clash.
- New `2026-12-08.md`:
  - Done: Worker deployed (5f53eba; workers.dev and preview off; logs on; cron `17 6 * * *`; key as Secret, URL as Text); #30 licenses regenerated (commit sha); this docs PR.
  - Decisions: journal placement; ticks for #38 and #39.
  - Findings:
    - The editor's Schedule test can't connect once workers.dev is off.
    - `workers` was already required.
    - Pages preview branches are None.
    - Correction to 2026-12-03: §7 is now read from the official IRB (page 11). Its conditions match the FSA's restatement, with "hardcopy or computerized" and "with all the provisions".
  - Next: the first 06:17 UTC run check; #41 on 2026-12-13; the first monthly ops checklist.

**Pilot contract** (owner-only, named)
- Status l.4: "… and 2026-12-03 (Amex rule; stored-photo crop and sizing, #35, #38; public `/licenses`, #36)".
- Amendments: add 2026-12-03 entries.
  - #35: sizing for about 8 px/mm, and Confirm needs the photo check.
  - #38: the stored photo is the detected box plus 4% of the photo per side, clamped. It's the whole photo only when nothing is found or "Use whole photo" is chosen. A manual crop wins. This reverses the #23 entry on l.17, which gets "(superseded 2026-12-03, #38)" appended.
  - #36: `/licenses` is public too. Fix l.18 and the Help line's "the only page open" so they stay accurate.
- l.59: "Processed images are about 0.2–2 MB; a detected receipt is stored cropped to its box plus 4%, sized for about 8 px/mm on the paper ([crop-stored spec](2026-12-03-web-crop-stored.md))."
- l.157 reading area: the detected box plus 2%, or the whole photo; a manual crop replaces it.
- l.181 auto-crop: the stored photo follows #38 as above; OCR reads paper plus 2%.

**manual-config**
- Required checks: add `workers` ("added by the owner; verified 2026-12-08 via the API").
- Cloudflare Pages: "Preview branches: None (owner, already set; recorded 2026-12-08)".
- Worker: "Deployed version: `5f53eba` (#40), 2026-12-08, pasted from `origin/main`." Confirm that the Routes, Logs, Cron and Variables lines match what the owner stated. First run not yet checked.

**Runbook** (Keep-alive Worker)
- First-run step 1: the editor's Schedule test can't connect once the workers.dev route is off. Check the first 06:17 UTC cron run in Observability → Logs instead.
- Keep the "check on first use" marks.

**ADR 0018** (owner-only, named)
- §7 bullet: quote §7 from "Rev. Proc. 97-22 §7 (1997-13 I.R.B. 11)", conditions (1) and (2) verbatim, and drop the FSA 200229011 sentence. The decision text is otherwise unchanged.
- Add `## Notes`: "2026-12-08: §7 is now quoted from the official Internal Revenue Bulletin (irs.gov, IRB 1997-13) instead of IRS FSA 200229011's restatement. The decision is unchanged."

### Owner decision 2026-12-08: Release 1 backups are a monthly manual export
The owner decided:
- Release 1 backups are a monthly manual export, made with the yearly archive tool (#39), into owner-controlled encrypted storage.
- The automatic R2 backup Worker (ADR 0018 decision 3) moves to the MVP, before the firm stops keeping paper receipts. R2 needs a card on file.
- The storage-watch Worker (decision 4, which reads usage with the backup Worker's secret) and the R2 restore drill move to the MVP with it.

Where this goes:
- **ADR 0018** (owner-only, named):
  - Under decision 3, add "Follow-up: Release 1 uses a monthly manual export instead (owner, 2026-12-08)". It covers the export, the move to MVP and why (card on file; before paper stops being kept), and points to the runbook.
  - Under decision 4, add a follow-up: "Moves to the MVP with the backup Worker; in Release 1 the monthly ops check reads storage in the dashboard (warn the firm at 700 MB of the 1 GB limit)".
  - The decision text itself is unchanged.
- **STATUS Release 1:**
  - Replace the "Weekly encrypted backup to R2" item with "Monthly manual backup: each client's current-year archive, SHA256SUMS verified, stored encrypted in owner-controlled storage (link to the runbook's `#monthly-ops-checklist`)". Tick it after the first monthly run.
  - Replace the restore drill with "Restore check: open a monthly export and verify SHA256SUMS".
  - Remove the storage watch item. The monthly check covers it.
  - Retention line and Next steps l.118: R2 backup, storage-watch Worker and R2 restore drill are MVP, before paper is dropped.
  - Deferred: the "least-privilege backup credentials", "CLAUDE.md rule 8", privacy statement R2 and runbook deletion lag items get "(MVP, with the backup Worker)".
- **Roadmap:**
  - l.10 (Release 1 backups): monthly manual export.
  - l.51 (Pilot stack): the same, plus "the firm keeps the paper receipts until the MVP's R2 backup runs".
  - MVP backlog (l.66): add "Automatic encrypted R2 backup Worker, storage-watch Worker and R2 restore drill (ADR 0018), before the firm stops keeping paper receipts; R2 needs a card on file."
- **Runbook:** a new `## Monthly ops checklist` section, after Keep-alive Worker:
  1. For each client, download the current-year archive (Chrome or Edge) and verify it (`shasum -a 256 -c SHA256SUMS`, as in the archive's README).
  2. Store it encrypted in owner-controlled storage. Name no specific service or location beyond "owner-controlled, encrypted"; where it's kept goes in manual-config by name only, once chosen.
  3. In the Supabase dashboard, check storage use against the 1 GB file limit, and warn the firm at 700 MB.
  4. In the keep-alive Worker's Observability → Logs, check for `keep-alive ok: 401 42501`.
- **Journal 2026-12-08:** add this decision under Decisions, with links.

**Then:** run the reviewer subagent once on the diff, fix its findings, then commit (no trailers), push the branch, and `gh pr create` (what, why, how tested, eval n/a). Never push to main.

### After the reviewer (2026-12-08)
The reviewer asked for changes: 1 blocker, 6 should-fixes and 8 nits. What was done:
- **Blocker:** the runbook's monthly export now runs where no agent session can reach the files. Exports are encrypted on that computer before storage, never go unencrypted to a cloud drive, and the unzipped folder is deleted. manual-config gets the key's location by name. ADR 0018's follow-up says the same.
- **Recorded, not decided:** what an export doesn't cover, and three open owner questions in STATUS: which years, who signs in, how long exports are kept (with deletion requests and the privacy statement).
- **ADR README conflict:** the dated Note now lists which lines of ADR 0018 describe the MVP rather than Release 1. The follow-up says why the "depends on a person remembering" objection is accepted for Release 1.
- **Restore check:** retrieve and decrypt a stored export, then verify.
- **Stale text:** `docs/brief.md:59` was updated.
- **Nits:** "Use whole photo"; the 9999 wording; the §7 wording note; `403 42501`; no database check in Release 1; "check that"; the roadmap phase is left for the owner; the spec's own contradictions.

## Out of scope
- Merging #30 or #41, and any change to `web/package.json` or the lockfile.
- Code, CI, `lanes.toml`, CLAUDE.md, and any ADR other than 0018.
- Editing anything already in `2026-12-03.md`, and the 2026-12-03 retention spec's evidence lines (historical).
- Removing the runbook's "check on first use" marks, and ticking keep-alive.

## Verification
**Job 1**
- [x] Each of the five bumped versions is at least 14 days old (`npm view … time`, dates above). Evidence: `npm view` dates 2026-11-16 to 2026-11-18 (20 to 22 days).
- [x] `git worktree list` shows the temporary worktree outside `~/dev/crinkl` during the work. Evidence: `git worktree list` showed `/private/tmp/…/scratchpad/pr30 adfb874 [pr30-licenses]`.
- [x] Merging `origin/main` exits 0 with no conflicts. Evidence: "Merge made by the 'ort' strategy", 37 files from main, no conflicts.
- [x] `npm run licenses -- --check` exits 0 after regeneration. Edge case: run before regeneration, it exits non-zero (proves the drift). Evidence: before regeneration, `--check` printed "src/licenses/licenses.generated.json is out of date" with exit 1; after, exit 0. The JSON diff is 8 version lines (supabase-js 2.119.0→2.119.1 ×6, react-router 7.18.5→7.18.6 ×2).
- [x] `npm test` passes in the worktree, including the `licenses.test.tsx` drift test. Evidence: "Test Files 22 passed (22), Tests 445 passed (445)".
- [x] The commit changes only `web/src/licenses/licenses.generated.json`. Must not change: package.json and the lockfile have no diff from `eb07edf` plus main (`git diff origin/main...HEAD --stat` shows only the two Dependabot files plus the JSON). Evidence: `git diff origin/main...HEAD --stat` shows `web/package-lock.json`, `web/package.json` and `web/src/licenses/licenses.generated.json` only.
- [x] `git log -1 --format=%B` has no `Co-Authored-By` or "Generated with". Evidence: the message is the subject plus one body line, with no trailer.
- [x] The push is a fast-forward. `gh pr checks 30` shows `web` passing (evidence after CI finishes). Evidence: push output `eb07edf..990479e`. On `990479e`, `web`, `checks`, `data-files`, `gitleaks` and `workers` pass; `lane-scope` was still pending at commit time.
- [x] The worktree is removed: `git worktree list` shows only the main checkout and lane worktrees, and the scratch path is gone. Evidence: `git worktree remove` and `git branch -D pr30-licenses` succeeded. `git worktree list` shows the main checkout and `.claude/worktrees/api-confirmed-at` only, and the scratch path is gone.

**Job 2**
- [x] `git diff --name-only origin/main...HEAD` lists only: STATUS, roadmap, brief (l.59, stale backup text found by the reviewer), journal/2026-12-03, journal/2026-12-08, the pilot contract, manual-config, runbook, ADR 0018, and this spec. Evidence: `git diff --cached --name-only origin/main` lists exactly these 10 files.
- [x] Backup decision recorded: Evidence: ADR lines 60, 63 and 99. The weekly lines left are STATUS l.33 (followed by "Changed 2026-12-08") and roadmap l.68 (MVP backlog). The runbook has `## Monthly ops checklist` and the anchor resolves (link check). The only removed ADR line is the §7 bullet.
  - `grep -n "2026-12-08" docs/decisions/0018-*.md` hits the decision 3 and 4 follow-ups and the Note.
  - `grep -n -i "weekly encrypted backup" docs/STATUS.md docs/roadmap.md` hits only lines that say it moved to the MVP.
  - `grep -n "Monthly ops checklist" docs/runbook.md docs/STATUS.md` hits both, and the anchor `#monthly-ops-checklist` resolves.
  - The runbook section has all four steps, including `keep-alive ok: 401 42501` and 700 MB.
  - Must not change: ADR 0018's numbered decision paragraphs are untouched (`git diff` shows only added follow-up lines, the §7 bullet and Notes). Must not change: the existing lines of `2026-12-03.md` (`git diff` shows only additions at the end of the file).
- [x] Each PR proposal applied, checked by grep: Evidence: 1 hit for `0.2–2 MB`, 0 for `100–300 KB`, and `stays whole` only on contract l.17 with "Superseded 2026-12-03 by #38".
  - `grep -n "0.2–2 MB" docs/tasks/2026-11-29-pilot-contracts.md` gets 1 hit.
  - The `100–300 KB` grep gets 0 hits.
  - `grep -n "stays whole" docs/STATUS.md docs/tasks/2026-11-29-pilot-contracts.md` hits only the dated superseded amendment.
- [x] `grep -n "workers" docs/manual-config.md` shows it in the required checks, and `grep -n "5f53eba"` hits manual-config, STATUS and journal 2026-12-08. Evidence: manual-config l.21 lists `workers`, and `5f53eba` is in manual-config, STATUS and journal 2026-12-08.
- [x] `grep -n "2026-12-13" docs/STATUS.md` names #41. Evidence: STATUS l.141 (Dependabot) and l.170 (npm audit).
- [x] `grep -n "FSA 200229011" docs/decisions/0018-*.md` hits only the Notes line. The §7 quote matches the extracted IRB text word for word (diffed against the extraction in the scratchpad). Evidence: only l.99 (Notes). Both quoted fragments matched the whitespace-normalised IRB extraction (`True`, `True`).
- [x] Every relative link in the changed files resolves. A small script checks that each relative link target and anchor exists. Evidence: link and anchor check over the 8 changed docs files: 0 bad links. The spec itself has no relative links.
- [x] Privacy: the added lines contain no Supabase key (publishable or secret prefix followed by key characters), no Supabase project hostname, no Worker hostname URL, and no email address or firm name. Evidence: a grep for those patterns over the added lines finds nothing apart from this line's own description (re-run 2026-12-08 after the reviewer fixes).
- [x] `uv run pre-commit run --all-files` passes. Evidence: ruff check and format passed, secrets passed, data-file block skipped (no files), after the reviewer fixes.
- [x] The reviewer subagent ran once, and its findings were fixed or answered in the PR. Evidence: one run, CHANGES NEEDED (1 blocker, 6 should-fix, 8 nits). Fixes and the open owner questions are under "After the reviewer".
- [x] The PR is open from `owner/docs-2026-12-08`, `main` is untouched (`git log origin/main -1` is still `5f53eba`), and the commit has no trailers. Evidence: #42 is open from `owner/docs-2026-12-08`; `origin/main` is still `5f53eba`; the commit message has no trailer.

## Open questions
None. Resolved by the owner on 2026-12-08:
- The journal gets an appended block in 2026-12-03 and a new 2026-12-08 entry.
- The first run is not yet checked, and the runbook gets the Schedule-test note.
- #38 and #39 get their ticks.
- Release 1 backups are the monthly manual export. The R2 backup Worker, the storage-watch Worker and the R2 restore drill move to the MVP.
