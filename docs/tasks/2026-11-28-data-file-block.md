# Task: Phase 0.2 wrap-up — extend the data-file block, add the license field, mark the roadmap line

**Date:** 2026-11-28
**Status:** done
**Risk:** medium. A data-file block that's too weak lets a real client statement into a public repo; one that's too strong only blocks a commit. Every change is a one-line revert.

## Goal
Before roadmap 1.1 (collecting eval documents) starts, the pre-commit hook and the CI `data-files` job block statement, accounting-export, spreadsheet and archive formats outside `evals/data/synthetic/`, case-insensitively. This closes the follow-up in `docs/tasks/2026-11-27-phase-0-2-tooling.md` (security review #2): bank statements arrive as CSV, and gitleaks won't flag a real client CSV.

The task also adds `license = "AGPL-3.0-only"` to `pyproject.toml` (owner decision, 2026-11-28) and marks the roadmap's "before starting" line under 1.1 as done.

## Context
- `.pre-commit-config.yaml`, local hook (`language: fail`). Before this change it was `no-binaries-outside-synthetic`, covering images and PDFs only.
- `.github/workflows/ci.yml`, `data-files` job. A plain-shell copy of the same pattern runs over the HEAD tree plus every file added in the PR or push range.
- `docs/roadmap.md:24`, the 1.1 "Before starting" note.
- `uv.lock` has no license field in its root package entry, so the license change shouldn't touch it.

### Files changed
| File | Owner-only? | Authorized? |
|---|---|---|
| `.pre-commit-config.yaml` | yes | yes (owner, 2026-11-28) |
| `.github/workflows/ci.yml` | yes | yes (owner, 2026-11-28) |
| `pyproject.toml` | yes | yes (owner, 2026-11-28) |
| `docs/roadmap.md` (the 1.1 line only) | no | yes (owner, 2026-11-28) |
| `docs/tasks/2026-11-28-data-file-block.md` | no | — |

### Design
- **Extensions blocked.** The pattern is the same in both places.
  - Already there: `pdf png jpg jpeg gif webp heic heif tif tiff bmp`
  - Statements and exports: `csv tsv ofx qfx qbo qif mt940 sta bai bai2`
  - QuickBooks: `iif qbw qbb`
  - Spreadsheets: `xls xlsx xlsm xlsb xlt xltx ods fods numbers`
  - Archives: `zip gz bz2 xz zst 7z rar tar tgz tbz tbz2 txz`
  - `.tar.gz`, `.tar.xz` and `.tar.bz2` are covered by their last extension.
- **The pattern.**
  - Pre-commit: `(?i)(\.(…)$|\.numbers/)`.
  - CI: `grep -iE '(\.(…)"?$|\.numbers/)'`.
  - The `\.numbers/` branch exists because older Numbers files are macOS package folders. Git tracks the files inside them, such as `x.numbers/Index/Document.iwa`.
  - The `^evals/data/synthetic/` exclude stays case-sensitive, so the allowed path can't be widened by changing its case.
- **Git's path quoting (security review, fixed here).**
  - By default `git ls-files` and `git log --name-only` C-quote paths, so `docs/Müller.csv` comes out as `"docs/M\303\274ller.csv"`. The end-anchored CI pattern never matched those paths, so CI missed them. Pre-commit was unaffected, because it gets raw filenames.
  - CI now runs both git commands with `-c core.quotePath=false`.
  - The optional closing quote `"?$` catches the paths git still quotes: tab, `"` and `\`.
  - These two parts are CI-only, and the comment in `ci.yml` says so.
- **Hook rename.** The id becomes `no-data-files-outside-synthetic`, because CSV and OFX aren't binary. The name and message now say "images, PDFs, statements, spreadsheets and archives".

## Out of scope
- An allowed synthetic test-fixtures path, and a content-based check. Both are proposals; see Open questions.
- Push protection, Dependabot, CodeQL, branch protection (the rest of 0.2).
- The gitleaks job.

## Verification
**Local hook.** All the files below were staged together under `docs/t/`. The test set was:
- 46 data files covering every extension above, including `.tar.gz`, `.tar.xz`, `.tar.bz2` and `y.numbers/Index/Document.iwa`
- the uppercase variants `up.CSV`, `up.QIF`, `up.TGZ`, `up.XlSx`, `up.IIF`, `up.TAR.XZ`, `up.MT940` and `up.JPG`. These use separate basenames, because macOS's case-insensitive filesystem merges `x.CSV` into `x.csv`.
- the awkward names `Müller statement.csv`, `José.QBO`, ``t<TAB>ab.csv``, `q"uote.csv` and `back\slash.xlsx`
- two controls, `ok.txt` and `Müller.txt`

1. [x] `uv run pre-commit run no-data-files-outside-synthetic` exits 1 and lists 52 files. That's every data file, including the awkward names and every uppercase file. Neither `.txt` control is listed.
2. [x] Staging `evals/data/synthetic/Müller.csv`, `x.iif`, `X.TGZ` and `x.mt940` gives `(no files to check) Skipped`.
3. [x] All test files are unstaged and deleted, and `git status --short` shows only the intended changes.

**CI pattern, on real git output**
4. [x] The exact `bad=` line was taken from `ci.yml` and run over `git -c core.quotePath=false ls-files` output for the same staged set.
   - It blocks 52 of 52 data files. That includes `Müller statement.csv`, `José.QBO`, and the still-quoted `"docs/t/t\tab.csv"`, `"docs/t/q\"uote.csv"` and `"docs/t/back\\slash.xlsx"`.
   - It allows both `.txt` controls.
   - Run over the synthetic files, it blocks 0.
5. [x] Reproduced the bug the quoting fix closes: with default settings, `git ls-files` prints `"docs/M\303\274ller.csv"`. With `-c core.quotePath=false` it prints `docs/Müller.csv`.
6. [x] The range logic was not re-tested in scratch repos: the add-then-delete case, the rename-from-synthetic case, and push ranges. This session's worktree guard refuses git in repos outside the worktree. Those cases were verified in step 16 of the 2026-11-27 task. The only change since is the `-c core.quotePath=false` option, which changes how paths are printed, not which commits are scanned. CI on the PR runs the real job.

**Other checks**
7. [x] `uv lock --check` exits 0, and `uv.lock` is unchanged.
8. [x] `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy` and `pytest` (1 passed) all pass. `uv run pre-commit run --all-files` passes.
9. [x] `git diff --name-only main...HEAD` lists exactly the files in the table.
10. [x] The commit message and the PR body have no `Co-Authored-By` and no `Generated with` line.
11. [ ] `gh pr checks <n> --watch` exits 0 for `checks`, `data-files` and `gitleaks`.

**Review**
12. [x] The reviewer approved. The security reviewer found the path-quoting bypass, which is fixed above. Their other findings are listed under Follow-ups.

## Decisions (owner, 2026-11-28)
- License: `AGPL-3.0-only`.
- Extra formats approved:
  - first round: `.qif`, `.tsv`, `.xlsm`, `.ods`, `.numbers`, `.gz`, `.7z`, `.rar`, `.tar`, `.tgz`
  - after review: `.bz2`, `.xz`, `.zst`, `.tbz`/`.tbz2`, `.txz`, `.iif`, `.qbw`, `.qbb`, `.xlsb`, `.xltx`, `.xlt`, `.fods`, `.mt940`, `.sta`, `.bai`, `.bai2`
- Fix the path-quoting bypass in this PR with `core.quotePath=false` plus `"?$`, rather than rewriting the listing to `-z`.

## Follow-ups (from security review, not done here)
- **Merge commits.** CI doesn't see files added only in a merge commit. `git log --name-only` without `-m` or `--diff-merges` shows no files for merges, so a file added during conflict resolution and then deleted escapes. This was already true before this PR, and exploiting it takes deliberate effort. The fix would be `--diff-merges=first-parent`.
- **Workflow commands in the log.** `echo "$bad"` prints raw paths into the job log. A matching filename that starts with `::` could inject a workflow command, though the job has only read permission and still exits 1. The fix would be to prefix each line, for example `sed 's/^/  - /'`.
- **Formats still allowed** (scope call for the owner):
  - `.doc`, `.docx`, `.odt`, `.rtf` (invoices sent as documents)
  - `.eml`, `.msg` (email with receipt attachments)
  - `.avif`, `.jfif`, `.dng` (photos)
  - `.camt` / `.camt.053.xml`

## Open questions (proposals for the owner, not implemented)
1. **An allowed synthetic test-fixtures path.** I recommend not adding one yet.
   - No test needs a fixture file until 2.1 (the CSV parser). Until then, tests can build CSV or OFX text inline and write it to `tmp_path`.
   - When 2.1 starts, the options are:
     - (a) add `^tests/fixtures/synthetic/` to both excludes, through an owner-approved change
     - (b) keep fixtures inline
     - (c) read from `evals/data/synthetic/`. I don't recommend this, because it couples library tests to the eval lane (ADR 0010).
2. **A content-based check.** I recommend one small follow-up PR before 1.1 starts.
   - CI only, plain shell like `data-files`, over the same file list. It would read each file's first bytes and fail outside the synthetic path on:
     - the magic numbers for PDF, PNG, JPEG, GIF, ZIP/OOXML (`PK\x03\x04`), OLE `.xls` (`D0CF11E0`) and HEIC (`ftyp`)
     - an `OFXHEADER` or `<OFX>` header
   - That catches renamed binaries and renamed OFX, QFX or QBO files.
   - A renamed CSV still gets through (`x.csv.bak`, or no extension), and nothing cheap can catch one.
   - Pre-commit could mirror the check with `pygrep`, but CI is the control a PR can't skip.
