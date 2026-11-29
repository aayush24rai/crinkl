# Task: v0.1 scope to card and cash, PDF-first statements, phone-photo receipts (docs only)

**Date:** 2026-11-28
**Status:** approved
**Risk:** low. Docs only, no code, and one revert undoes it. It touches owner-only ADR files, so the owner reviews it anyway.

## Goal
Record the owner's decisions of 2026-11-28 in the docs, based on what the firm said about how it works:
- Most matching is store receipts against bank statements.
- Statements arrive as PDFs.
- Receipts arrive as original paper in a box covering months, and staff will photograph them with phones.
- Results are kept for records and entered into QuickBooks.

Decisions:
1. v0.1 matches **card and cash only**. Checks, invoices paid later, and refunds move to v0.2. This changes ADR 0011's build order, not its engine design.
2. The roadmap builds the PDF statement parser before CSV. Phase 4 builds card, then cash. Phase 1's eval set is weighted toward store receipts, faded thermal paper, and phone-photo conditions. Phase 6 supports bulk photo upload.
3. The brief and README match all of the above, and the brief's open questions are updated.

Done means: a reader of README, brief, roadmap, and the decisions index gets the same v0.1 scope (card and cash, PDF first, bulk phone photos), and ADR 0014 explains why.

## Context
- `docs/decisions/0011-matching-engine.md`: the engine design. Line 37 has the build order "card → check → cash → invoices and refunds" and says v0.1 is done when all four pass. It has no `## Notes` section yet.
- `docs/decisions/README.md`: the index, and the rules. An accepted record's decision is never edited. Dated notes go under `## Notes` and never change the decision. The template for new records is at the bottom.
- `docs/decisions/0012-extraction-data-policy.md`: the most recent record. Copy its format.
- `docs/roadmap.md`: the lines to change are
  - 1.1 (line 24, the eval documents and "use the firm's answers")
  - Phase 2 (lines 29–30, CSV before PDF)
  - Phase 4 (lines 45–50, steps 4.3, 4.5, and 4.7's "all four payment types")
  - 6.3 (line 67, the upload flow)
  - v0.2 (lines 84–87)
- `docs/brief.md`: the lines to change are
  - Problem (line 9)
  - Users (lines 20–25)
  - Goal 1 (line 31)
  - Success criteria (line 37)
  - Scope In (lines 50, 53)
  - Requirements › Matching (lines 74, 76, 78)
  - Decisions table (lines 112, 114)
  - Open questions (lines 152–155)
  - Risks (line 166, "Scope")
  - the header's Date line
- `README.md`: the lines to change are
  - the tagline paragraph (line 5, "card, check, cash, and invoice payments")
  - How it works, steps 2, 3, 5 and 7
- `docs/tasks/2026-11-28-data-file-block.md`: an earlier spec. Copy its style.
- Base: on 2026-11-28 this branch (`worktree-scope-update`) sat on `origin/main` at `cb2850d`. Another session works on `phase-0-3-lanes`. Fetch and recheck before committing.

### Files changed
| File | Owner-only? | Authorized? |
|---|---|---|
| `docs/decisions/0014-v0-1-card-and-cash.md` (new) | yes | yes (owner, 2026-11-28) |
| `docs/decisions/0011-matching-engine.md` (append `## Notes` + one dated note only) | yes | yes (owner, 2026-11-28) |
| `docs/decisions/README.md` (one new index row) | yes | yes (owner, 2026-11-28) |
| `docs/roadmap.md` | no | yes |
| `docs/brief.md` | no | yes |
| `README.md` | no | yes |
| `docs/tasks/2026-11-28-v0-1-card-cash-scope.md` (this spec) | no | — |

### Content to write
**ADR 0014: "v0.1 matches card and cash only; checks, invoices and refunds move to v0.2"**
- Status Accepted, Date 2026-11-28, Decider Aayush Rai. Add the line `- Amends: 0011 (build order only)`. Leave out `Supersedes`, because 0011 stays accepted.
- **Context:** the firm workflow facts above. Also, all four types in v0.1 was the brief's biggest scope risk.
- **Options considered:**
  1. Keep all four types. This gives full coverage, but it delays v0.1 on the hardest cases (one-to-many, checks clearing weeks later), and those aren't the firm's common case.
  2. Card only. This is fastest, but it leaves the cash-heavy clients out.
  3. Card and cash (this decision).
- **Decision:**
  - The v0.1 build order is card → cash. Each type is done when its eval cases pass, and v0.1 is done when both pass.
  - Check matching, invoices paid in parts, and refund pairing move to v0.2, in that order.
  - The engine design in ADR 0011 is unchanged (pipeline, learned weights, global assignment, calibration).
  - In v0.1, check, transfer, and refund bank lines are recognized and labeled by the normalizer. They are reported as unmatched with their payment type, and nothing tries to match them (see Open question 1).
- **Consequences:**
  - The eval set is weighted toward store receipts, faded thermal paper, and phone-photo conditions. Per-type metrics for check, invoice and refund become v0.2 gates.
  - The PDF statement parser comes before CSV.
  - Bulk photo upload becomes part of the v0.1 upload flow.
  - Revisit if the firm's mix turns out to be check-heavy.

**ADR 0011 note:** append at the end of the file:
```
## Notes
- 2026-11-28: ADR 0014 narrows v0.1 to card and cash; check, invoice and refund matching move to v0.2. The engine design above is unchanged.
```
Don't touch any line above the end of the file.

**Decisions index:** add a row after 0012:
`| [0014](0014-v0-1-card-and-cash.md) | v0.1 matches card and cash only; checks, invoices and refunds in v0.2 | Accepted |`
Don't add a 0013 row (see Open question 2). Leave 0011's status as "Accepted".

**Roadmap**
- **1.1:** weight the documents toward store receipts, mostly thermal, including faded thermal paper, photographed by phone in realistic conditions: uneven light, shadows, skew, curl, blur. Keep handwritten receipts for cash. Keep a smaller set of check stubs, invoices and refund slips for v0.2. Statements are mainly PDF, plus a CSV. Replace "Use the firm's answers on common payment cases to weight the set" with that weighting. Keep the "Before starting (✅ done)" sentence word for word.
- **Phase 2:**
  - 2.1 becomes "PDF parser for 1–2 bank layouts (which banks: open question in the brief)".
  - 2.2 becomes "CSV parser".
  - 2.3 and 2.4 stay as they are.
- **Phase 4:**
  - 4.1 stays.
  - 4.2 is card.
  - 4.3 is cash-pool reconciliation and flags.
  - 4.4 is alias learning.
  - 4.5 is classification. Its done-when becomes "a CLI run works end to end for card and cash". It also notes that check, transfer and refund lines are reported as unmatched with their type.
  - The old check (4.3) and invoice/refund (4.5) steps are removed.
- **6.3:** "Client workspace: bulk photo upload (many receipt photos at once, from a phone or a folder) with progress and per-photo retake prompts."
- **v0.2:** add as the first bullets:
  - "Check matching, including one check paying several invoices."
  - "Invoices paid in parts and refund pairing."
  - Each bullet gets its own per-type eval gate and a reference to ADR 0014.

**Brief**
- **Users:** add the firm workflow facts. Replace "Many clients are likely on QuickBooks" with "Results are kept for records and entered into QuickBooks by firm staff."
- **Goal 1:** stays the long-term goal, plus one clause: "v0.1 covers card and cash (ADR 0014)".
- **Success criterion (line 37):** "v0.1 is done when card and cash pass".
- **Scope In:**
  - Statement upload is "PDF first, CSV also".
  - Receipt upload is "bulk phone-photo upload".
  - Matching is "card and cash (ATM cash pool), built card then cash. Checks, invoices and refunds in v0.2".
- **Scope Out:** add "Check, invoice-paid-later and refund matching (v0.2)".
- **Requirements › Matching:** mark the check-number, one-to-many, and refund-pairing bullets "(v0.2)", or move them into a v0.2 sub-list.
- **Decisions table:**
  - Replace the row "All four payment types in v0.1…" with "v0.1 matches card and cash, built card → cash; checks, invoices, refunds in v0.2 | Store receipts against bank statements are the firm's main case; the hardest cases no longer block v0.1 | ADR 0014".
  - Add "PDF statement parser before CSV | Statements arrive as PDFs | ADR 0014".
- **Open questions:**
  - Remove the three "For the firm" questions. Their answers now live in Users.
  - Add "**Bank PDF layouts:** which banks' statement layouts to support first (Phase 2.1)."
  - Add "**QuickBooks import:** can a QuickBooks-importable CSV export cover v0.1? Verify QuickBooks Online's current bank-transaction and expense import formats, with their columns and limits, against Intuit's own docs before deciding."
- **Risks:**
  - Reword "Scope" to cover card and cash only, deferring the hard cases.
  - Add "**Phone-photo quality:** faded thermal paper and phone photos may lower OCR accuracy. The eval set measures it."
- **Header:** add `- Updated: 2026-11-28`.

**README**
- **Tagline (line 5):** "matches every bank line to its receipt, starting with card and cash purchases (checks and invoices come in v0.2)."
- **Step 2:** "PDF from online banking (CSV also accepted)."
- **Step 3:** "Bulk-upload receipt photos taken with a phone, one receipt per photo."
- **Step 5:** keep tips, processor prefixes, and cash from ATM withdrawals. Remove check numbers, invoices paid in parts, and refunds, or mark them "(v0.2)".
- **Step 7:** stays as it is. The QuickBooks question lives in the brief.
- **"Why it exists":** stays as it is.

## Out of scope
- Any code, config, CI, `pyproject.toml`, `uv.lock`, or `evals/`.
- `CLAUDE.md`. Its "What Crinkl is" line still says "card, check, cash, and invoice payments", and it's owner-only and not named by this task. Propose the one-line change in the PR description instead.
- Every ADR other than 0011 and 0014, and any line of 0011 above the new Notes section.
- Researching QuickBooks' import format. This task only records the open question.
- Pushing to `main`, and merging. The owner merges.

## Verification
Run each check from the worktree root after the edits, before the commit unless stated otherwise.

1. [ ] **Base.** After `git fetch origin`, `git merge-base --is-ancestor origin/main HEAD && echo ok` prints `ok`. If it doesn't, rebase onto `origin/main` and run it again. Don't touch `phase-0-3-lanes`.
2. [ ] **Only allowed files.** `git diff --name-only origin/main...HEAD` (after the commit) lists exactly the 7 files in the table above, and nothing else.
3. [ ] **Hooks pass.** `uv run pre-commit run --all-files` exits 0.
4. [ ] **ADR 0011 decision unchanged.** `git diff origin/main -- docs/decisions/0011-matching-engine.md` shows only added lines, all after the old last line ("The v0.2 LLM agent…"), and the added lines are exactly the `## Notes` heading plus one note dated 2026-11-28 that names ADR 0014. `git diff --numstat origin/main -- docs/decisions/0011-matching-engine.md` shows `0` in the deleted column, because no line was removed.
5. [ ] **ADR 0014 is well formed.** `docs/decisions/0014-v0-1-card-and-cash.md` exists and has the template headings: `grep -c -E '^## (Context|Options considered|Decision|Consequences)$'` prints `4`. It also has `Status: Accepted`, `Date: 2026-11-28`, and `Amends: 0011`.
6. [ ] **Index.** `grep -n '0014' docs/decisions/README.md` shows one row linking to `0014-v0-1-card-and-cash.md`, with status Accepted, placed after the 0012 row. The 0011 row still says `Accepted`.
7. [ ] **No "all four" left in the v0.1 scope.** `grep -n -i -E 'all four|four payment|four types' README.md docs/brief.md docs/roadmap.md` prints nothing.
8. [ ] **README and brief agree on card and cash.**
    - `grep -n -i 'card and cash' README.md docs/brief.md docs/roadmap.md` has at least one hit in each file.
    - `grep -n -i 'check, cash, and invoice' README.md` prints nothing.
9. [ ] **PDF before CSV.** In `docs/roadmap.md`, Phase 2's first sub-step (`2.1`) mentions PDF, and the CSV step is numbered after it. Check with `grep -n -E '^\- \*\*2\.[12]\*\*' docs/roadmap.md`.
10. [ ] **Phase 4.**
    - `sed -n '/### Phase 4/,/### Phase 5/p' docs/roadmap.md` shows card, then cash, and no check, invoice, or refund matching step.
    - `sed -n '/^## v0.2/,/^## v0.3/p' docs/roadmap.md` shows the check bullet and the invoice/refund bullet.
11. [ ] **Phase 1 and 6.**
    - The roadmap's 1.1 line mentions "store receipts", "thermal", and "phone".
    - The 6.3 line mentions "bulk".
    - 1.1 still contains the text "Before starting (✅ done)".
12. [ ] **Open questions.** In `sed -n '/## Open questions/,/## Risks/p' docs/brief.md`:
    - "For the firm" is gone.
    - There's an entry naming bank PDF layouts.
    - There's an entry naming a QuickBooks-importable CSV and saying the format must be verified.
    - Every other existing question (Reviewers, Staff roles, MFA method, Firm-wide views, QuickBooks write-back, Client upload links, Name redaction, LLM for client data, Search latency, Frontend stack, Tools) is still there. Count the `^- \*\*` lines: the old count was 11 bold entries plus "For the firm". The new count is 13 bold entries.
13. [ ] **Edge case: no ADR 0013 invented.** `ls docs/decisions/0013-* 2>/dev/null` prints nothing, and `grep -n '\[0013\]' docs/decisions/README.md` prints nothing.
14. [ ] **Edge case: links resolve.** Every relative markdown link in the changed files points to a file that exists. This includes `0014-v0-1-card-and-cash.md` from the index, and any `0011`/`0014` links inside the ADRs:
    `grep -o -E '\]\([^)#]+\.md\)' docs/decisions/README.md docs/decisions/0014-*.md docs/decisions/0011-*.md | sed -E 's/^([^:]*):\]\((.*)\)$/\1 \2/' | while read f l; do [ -e "$(dirname $f)/$l" ] || echo "BROKEN $f -> $l"; done`
    The command prints nothing.
15. [ ] **Must not change: other records and later versions.**
    - `git diff --stat origin/main -- docs/decisions/ ':!docs/decisions/0011-matching-engine.md' ':!docs/decisions/README.md' ':!docs/decisions/0014-*'` prints nothing.
    - `diff <(git show origin/main:docs/roadmap.md | sed -n '/^## v0.3/,$p') <(sed -n '/^## v0.3/,$p' docs/roadmap.md)` prints nothing.
16. [ ] **Must not change: security and data rules in the brief.** `git diff origin/main -- docs/brief.md` doesn't touch the "Data and security" section or the "Constraints" section. Inspect the hunks.
17. [ ] **Review.** The `reviewer` subagent checks the diff against this spec, and its findings are fixed or answered. The security-reviewer isn't needed, because no code, auth, data handling, or dependencies changed. Say so in the PR.
18. [ ] **PR.** There's one PR from `worktree-scope-update` into `main`, with no attribution trailers. Its description covers:
    - what changed and why (the owner decisions of 2026-11-28)
    - how it was tested (this list)
    - "no eval delta (docs only)"
    - the proposed `CLAUDE.md` one-line change
    Nothing is pushed to `main`.

## Open questions
None. The owner took every default on 2026-11-28:
1. Check, transfer, and refund lines in v0.1 are labeled by the normalizer and reported as unmatched with their payment type. Uploaded check stubs, invoices, and refund slips are archived but left unmatched.
2. ADR number 0013 is skipped, with no placeholder row in the index.
3. The QuickBooks import format is only recorded as an open question in the brief. No research in this task.
