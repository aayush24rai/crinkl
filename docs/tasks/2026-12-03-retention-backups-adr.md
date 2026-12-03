# Task: ADR 0018 (record retention, backups and the yearly archive), its doc updates, and the licenses script entry

**Date:** 2026-12-03
**Status:** done (PR #37; approved by the owner 2026-12-03)
**Risk:** medium (no code; this decides how client data is backed up, where copies live and who holds which key, but only in docs, and it's easy to revert)

## Goal

Write down the owner's 2026-12-03 decisions on retention, backups and the yearly archive as ADR 0018, so the Release 1 build PRs (keep-alive, backup, storage watch, yearly archive, cropped stored photos) have a decision to point to. Bring ADR 0015, the decisions index, STATUS and manual-config in line with it. Separately, add the `licenses` npm script for `web/scripts/licenses.mjs`, which #36 added.

Done means one owner PR from a branch off the latest `origin/main` (`owner/retention-adr`), reviewed once by the `reviewer` subagent after all edits, with no push to `main`.

## Context

- `docs/decisions/README.md`: ADR rules (never edit an accepted decision; dated notes under `## Notes`; `Departs from (<stage> only): NNNN` header line, with a dated note added to the earlier record), the index table, and the template.
- `docs/decisions/0015-pilot-stack.md`: the pilot stack. It says "No backups during the pilot" and that no receipt data goes to an outside processor beyond Supabase and Cloudflare. It lists the free-plan limits (pauses after 1 week inactive, 1 GB files, 500 MB database). ADR 0018 departs from its backup line.
- `docs/decisions/0007-receipt-archive.md`: the audit pack (one zip per year, `year/month/` folders, `2026-03-14_HomeDepot_84.12.jpg` names, CSV index, originals only) and "Crinkl should not decide retention for users". ADR 0018 departs from its audit-pack format for the pilot.
- `docs/decisions/0012-extraction-data-policy.md`: covers third-party **LLMs** only. ADR 0015 states the pilot's wider "no processor beyond Supabase and Cloudflare" rule, and widening 0012 is a deferred item in STATUS. R2 and Workers are Cloudflare services and not LLMs, so ADR 0018 records them as processors under 0015's rule and checks them against 0012's terms (no LLM, no third-party use of the data).
- `docs/tasks/2026-12-02-web-auto-crop.md` and `docs/journal/2026-12-02.md`: the 2026-12-02 owner decision that the detected box is used only for OCR, so the stored photo stays whole. ADR 0018 reverses this.
- `docs/tasks/2026-12-03-web-legibility.md` (#35): density-based sizing (about 8 px per mm, short side at least 640 px, 1600 px floor, 4000 px cap, 2 MB) and the required "whole receipt and every number readable" checkbox before Confirm. That check is what makes cropping the stored photo safe.
- `docs/STATUS.md`: the "Release 1 done" checklist (backups, keep-alive, storage watch unticked; ops runbook says "tick after merge", and #34 is merged), and the Deferred items "Backups" and "Upload".
- `docs/manual-config.md:74`: "Production deploys from `main` on every merge _(verify)_". The owner has confirmed it.
- `docs/brief.md:59,202` and `docs/roadmap.md:10,49`: say the backup mechanism "needs an ADR".
- `web/package.json`: the scripts block. `web/scripts/licenses.mjs` came with #36 (`0ab22ea`, merged 2026-12-03). It writes `src/licenses/licenses.generated.json`, and `--check` exits 1 if that file is out of date. Adding a script entry doesn't change `package-lock.json`.
- CLAUDE.md rule 8: the service-role key never goes to agents, the repo or the app. A backup Worker that reads every file and row needs a credential that gets past RLS (see Open questions).

### Facts to cite in ADR 0018

From the storage spike (owner, 2026-12-03):
- Supabase's database backups never include Storage files (only the database).
- A free-plan project pauses after 7 days of low activity.
- GitHub disables scheduled workflows in public repos after 60 days without repository activity. That's why the cron jobs are Cloudflare Workers, never GitHub Actions.
- Cloudflare R2's free tier is 10 GB of storage.

Legal sources, each checked against the primary text before it's cited:
- IRS retention periods ("How long should I keep records?", Pub. 583): 3 years in general; 6 years if income is underreported by more than 25%; 7 years for a bad-debt or worthless-securities loss; 4 years for employment tax records; no limit if no return was filed or a return was fraudulent; property records until the limitations period runs out for the year the property is disposed of.
- Rev. Proc. 97-22 (1997-13 I.R.B. 9), electronic storage systems: §4.01 (system requirements: integrity and accuracy controls, an index and retrieval system; §4.01(3) is the legibility and readability test), §4.02 (the indexing system), §7 (when the original paper records may be destroyed). Checked during implementation: the draft wrongly put legibility in §4.02.
- 16 CFR 314.4(c)(6) (FTC Safeguards Rule): (i) dispose of customer information no later than two years after it was last used for the customer, unless it's needed for business operations or another legitimate business purpose, retention is required by law, or targeted disposal isn't reasonably feasible; (ii) review the retention policy from time to time.

### Owner decisions to record (2026-12-03)

1. Stay on the Supabase free plan for now, and revisit with the firm when storage requires it.
2. A daily keep-alive and a weekly encrypted backup of files and data to Cloudflare R2, both as Cloudflare Worker cron jobs, never GitHub Actions.
3. A storage watch that warns well before 1 GB.
4. A firm-owned yearly archive per client, built in the browser: photos, `index.csv`, `SHA256SUMS`, `README`.
5. Stored photos are cropped to the detected receipt plus a margin, reversing 2026-12-02. This is safe now because of #35's confirm-screen check, and it keeps #35's density-based sizing.
6. The firm writes its own retention policy: 10 years by default, longer for property records, a stated business reason (the Safeguards disposal rule's exception), and what happens when a client leaves.

ADR 0018 header: `Departs from (pilot only): 0015 (backups), 0007 (audit pack format)`. It also states that the build specs pick the libraries (zip, encryption) and that any new dependency still needs owner approval.

## Out of scope

- Any code: the Workers, the archive, the crop change, the storage watch. These are separate build PRs.
- `CLAUDE.md`, `lanes.toml`, `.github/`, `supabase/`, any `wrangler.toml`. If ADR 0018 implies a change to any of them (for example rule 8 or a new owner-only `workers/` path), record it as a STATUS follow-up instead of making it.
- `web/scripts/licenses.mjs` and anything else #36 added.
- Editing an accepted ADR's decision text. 0015 and 0007 get dated notes only.
- `evals/`, `src/`, and `web/` apart from `package.json`.

## Verification

- [x] After `git fetch`, branch `owner/retention-adr` is cut from `origin/main` at `0ab22ea` (#36) or later, and rebased again on `origin/main` if it moves before the PR opens. `git log --oneline origin/main..HEAD` shows only this task's commits, and nothing is pushed to `main`. Evidence: `origin/main` is `0ab22ea` after fetch; `git log --oneline origin/main..HEAD` shows only this task's commit; nothing pushed to `main`.
- [x] `docs/decisions/0018-record-retention-backups-archive.md` exists and follows the template: Status Accepted, Date 2026-12-03, Decider, the `Departs from (pilot only): 0015 (backups), 0007 (audit pack format)` line, then Context, Options considered, Decision, Consequences. Inspect the file. Evidence: header has Status, Departs from, Date, Decider, followed by Context, Options considered, Decision and Consequences.
- [x] ADR 0018's Decision has all six owner decisions above. Each one is findable with `grep -n` (`free plan`, `keep-alive`, `R2`, `storage watch`, `SHA256SUMS`, `index.csv`, `margin`, `10 years`, `client leaves`), and the text says "Cloudflare Worker" and "never GitHub Actions". Evidence: all the listed terms grep in the ADR (20 matching lines), including "Cloudflare Worker" and "never GitHub Actions" in decisions 2 and 3.
- [x] ADR 0018 states all four spike facts, and says the crop reverses the 2026-12-02 decision with links to the auto-crop spec and to #35's spec. Evidence: the four bullets at the top of Context. Decision 6 and Options link the auto-crop spec and #35's spec.
- [x] Citations: every legal claim in ADR 0018 matches its primary source. Read Rev. Proc. 97-22 §4.01, §4.02 and §7, IRS Pub. 583 / the IRS "How long should I keep records" page, and 16 CFR 314.4(c)(6) (eCFR). For each, the session reply gives the source URL and a short quote of the sentence relied on. Edge case: if a cited section doesn't say what the ADR claims (for example §7 is about something else), stop and report it to the owner instead of rewording the claim to fit. Evidence: IRS https://www.irs.gov/businesses/small-businesses-self-employed/how-long-should-i-keep-records (each period quoted in the ADR). Rev. Proc. 97-22 §4.01 and §4.02 come from text extracted from https://www.irs.gov/pub/irs-irbs/irb97-13.pdf (§4.01(3) "a high degree of legibility and readability"; §4.02 "Requirements of an Indexing System"). Legibility is §4.01(3), not §4.02 as drafted, and the ADR was corrected. §7's heading is in the IRB PDF, but its body page wasn't readable, so its two conditions are quoted from IRS FSA 200229011 (https://www.stayexempt.irs.gov/pub/irs-wd/0229011.pdf). 16 CFR 314.4(c)(6)(i)-(ii) were read verbatim from https://www.govinfo.gov/content/pkg/CFR-2025-title16-vol1/xml/CFR-2025-title16-vol1-sec314-4.xml, because eCFR redirected. Also checked: Supabase's S3 authentication guide (https://supabase.com/docs/guides/storage/s3/authentication), quoted on S3 access keys.
- [x] ADR 0018 names R2 and Workers as Cloudflare processors under ADR 0015's processor rule. It confirms they aren't LLMs, so ADR 0012's terms hold, and it says which data each one sees (Worker: everything it backs up; R2: encrypted copies only). Evidence: the "Processors" paragraph at the end of Decision.
- [x] ADR 0018 Consequences covers: a deleted receipt survives in backups until the oldest backup ages out (matters for the firm's disposal policy); restore isn't proven until a restore drill passes (a Release 1 item); the backup credential and where it's held (per the Open question's answer); the revisit triggers (storage near the watch threshold, the firm wants a paid plan, R2 near 10 GB). Evidence: Consequences has the deletion lag, the restore drill, the credential and key-loss bullets, and the Revisit bullet.
- [x] ADR 0015 has a new `**2026-12-03:**` note under `## Notes` pointing to 0018 for backups. ADR 0007 gets the same kind of note for the audit pack format, as the decisions README requires for every record departed from. `git diff` on both files shows only lines added under `## Notes`. Evidence: `git diff --cached origin/main` on 0015 and 0007 removes 0 lines; each adds one dated note (0015's also names the Keys departure and the yearly archive, after review).
- [x] `docs/decisions/README.md`: the index has a 0018 row (Accepted), and the 0015 row's status mentions 0018 the same way it does 0016. The diff touches only those rows. Evidence: diff adds the 0018 row; the 0015 cell reads "Accepted (OCR engine: see 0016; backups: see 0018)".
- [x] `docs/STATUS.md`: in the Release 1 checklist, Backups, Keep-alive and Storage watch point to ADR 0018 and stay unticked. The Deferred "Backups" item says the mechanism is decided in ADR 0018. The "Last updated" line is new. No Release 1 item is ticked without a PR or evidence on its line. Evidence: backup, restore drill, keep-alive, storage watch, archive, crop and retention policy are unticked with ADR 0018 links. Ticked are the runbook (#34) and licenses (#36), both merged per `gh pr view`. The Deferred Backups item now lists the follow-ups. Last updated is new.
- [x] `docs/manual-config.md`: the production deploy line no longer says `_(verify)_`. It says "confirmed by the owner, 2026-12-03". Evidence: line 74 reads "(confirmed by the owner, 2026-12-03)".
- [x] `web/package.json` has `"licenses": "node scripts/licenses.mjs"` in `scripts`. `node -e "JSON.parse(require('fs').readFileSync('web/package.json'))"` exits 0, `cd web && npm run` lists `licenses`, and `npm run licenses -- --check` exits 0 (the script exists and the committed file is current). Evidence: `JSON.parse` printed json-ok, `npm run` lists `licenses → node scripts/licenses.mjs`, and `npm run licenses -- --check` exited 0.
- [x] Must not change: `git diff main -- web/package-lock.json` is empty; no other key in `web/package.json` changes (`git diff` shows one added line plus at most a comma); `cd web && npm ci && npm run typecheck && npm test` pass. Evidence: lockfile diff 0 lines; package.json diff is one added line; `npm ci`, `npm run typecheck` (exit 0) and `npm test` (19 files, 406 tests passed).
- [x] Must not change: the accepted Decision sections of 0015, 0007 and 0012 are byte-identical to `main`. Check with `git diff main -- docs/decisions/0012-extraction-data-policy.md` (empty) and by reading the 0015 and 0007 diffs. Evidence: 0012 diff 0 lines; 0015 and 0007 diffs have no removed lines.
- [x] Public-repo hygiene: no firm name, client name, email, project ref or key in the diff (`git diff main | grep -iE 'supabase\.co|sb_|@|service_role='` shows nothing new beyond role names in prose). `uv run pre-commit run --all-files` passes. Evidence: the grep over added lines matches only this spec's own grep command; `uv run pre-commit run --all-files` passed (ruff, gitleaks; the data-file block had no files).
- [x] Owner-only paths: the diff changes owner-only files only under `docs/decisions/`, `web/package.json` (and no lockfile change). `git diff --name-only main` lists only: the four ADR-folder files, `docs/STATUS.md`, `docs/manual-config.md`, this spec, `web/package.json`, plus the files the Open questions approve. Evidence: `git diff --cached --name-only origin/main` lists the four ADR-folder files, STATUS, manual-config, brief, roadmap, the 2026-12-03 journal, this spec and `web/package.json`. Brief, roadmap and journal were approved in Open question 2.
- [x] The `reviewer` subagent runs once, after all edits, against this spec. Its findings are fixed or reported to the owner. The PR description has what, why, how tested, and "no eval delta (docs only)". Evidence: one run, which found 4 should-fix items and 4 nits, all fixed: the 0015 Keys and audit-pack departure in the header and note; Rev. Proc. wording softened; the template promise dropped; a runbook deletion-lag follow-up; the keep-alive and watch credentials named; the 6-week wording; the brief's 7 days; the roadmap ticks. The PR description covers the rest.
- [x] CI on the PR: `lane-scope` and `web` pass (tick only after the run passes). Evidence: #37 run 47052162908, where `lane-scope`, `web`, `checks`, `gitleaks`, `data-files` and CodeQL all passed.

## Open questions

None. The owner answered on 2026-12-03 ("yes to all three"):

1. **Backup credential and encryption:** the service-role key goes in a Cloudflare Worker secret that only the owner sets. ADR 0018 records it as a stated exception to rule 8, and STATUS gets a follow-up for rule 8's wording. Public-key encryption with the private key offline. 6 weeks of restore points. **Added by the owner:** a follow-up in ADR 0018 and STATUS to replace the key with least-privilege backup credentials (Supabase S3 access keys for the files, a read-only database role for the rows), so the backup job can read but never change anything.
2. **Extra docs:** update `docs/brief.md` and `docs/roadmap.md`, add to `docs/journal/2026-12-03.md`, tick the ops runbook (#34), record #36 (it includes the "Most Compatible" tip, so the licenses item is ticked), and add #34 to #36 to Merged PRs.
3. **Release 1:** unticked items for the yearly archive, cropped stored photos, the firm's retention policy and a restore drill. The storage watch warns at 70% (700 MB of files, 350 MB of database).
