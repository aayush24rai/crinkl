# Task: owner docs — contract amendments for #10, payment fields, hosted setup, follow-ups

**Date:** 2026-12-01
**Status:** approved
**Risk:** medium. Docs only and easy to revert, but it changes the pilot contract (card data, grants, locks) that the api lane builds from.

## Goal
Bring the owner docs up to date so the api and web lanes can build the payment fields from the contract:
- The pilot contract records #10's four departures and the new payment fields (owner decision 2026-12-01).
- `manual-config.md` records the hosted migration, the dashboard checklist and the Cloudflare Pages project.
- The journal has the lanes' 2026-11-29 work and the 2026-12-01 real-iPhone test and decision.
- The roadmap and STATUS have the follow-ups and the next steps.

## Context
- `docs/tasks/2026-11-29-pilot-contracts.md`: the pilot contract (owner-only; this task names it, so it may change).
- `supabase/CLAUDE.md` (owner-only; added to this task by the owner on 2026-12-01): line 17 allowed only the audit trigger as a security definer function, which contradicts the amended contract.
- `docs/tasks/2026-11-29-pilot-schema.md`, "Owner decisions during the session": #10's departures. PR #10's description lists them plus the known gaps.
- `supabase/migrations/20261129120000_pilot_schema.sql`: the indexes (lines 27, 54), the lock trigger and its security definer function (around line 288), the archived-object checks and the pinned versioning (around lines 213–237).
- PR #11's description: the web lane's review findings and its five proposals for the owner.
- `docs/manual-config.md`, `docs/journal/2026-11-29.md`, `docs/journal/2026-12-01.md`, `docs/roadmap.md`, `docs/STATUS.md`.
- `docs/tasks/2026-12-01-safari-photo-strip.md`: the CI and lane-scope items are still unticked. Evidence: run 46775646531 on PR #12.
- CLAUDE.md rule 3 (last 4 only), ADR 0005, ADR 0015.

Owner answers (2026-12-01):
- The lanes' 2026-11-29 journal proposals were given in their chat sessions and aren't in the repo. The addendum is derived from the PR #10 and #11 descriptions.
- Confirmed rows already on the hosted project (from the owner's iPhone test) are backfilled to `payment_method = 'unknown'` by the migration, before the confirm check is added.
- Hosted dashboard, confirmed by the owner on 2026-11-29: TOTP enroll and verify on, anonymous sign-ins off, minimum password length 12, require current password on, secure password change off, one MFA factor, AAL1 session limit, GraphQL off, AI off. "Secure email change" was confirmed on 2026-12-01.

## Out of scope
- Any code, migration, test or config. The api and web lanes build the payment fields in their own PRs.
- ADRs, and owner-only files other than the contract and `supabase/CLAUDE.md`.
- Existing text in earlier journal days (2026-11-29 gets an appended addendum only).
- Fixing #10's known gaps; this PR only records them.

## Verification
- [x] `git diff --name-only main` lists only this spec, `docs/tasks/2026-11-29-pilot-contracts.md`, `docs/tasks/2026-12-01-safari-photo-strip.md`, `docs/manual-config.md`, `docs/journal/2026-11-29.md`, `docs/journal/2026-12-01.md`, `docs/roadmap.md`, `docs/STATUS.md` and `supabase/CLAUDE.md` (9 files).
- [x] Contract greps: `payment_method` (11), `card_last4` (11), `card_brand` (8), `'^[0-9]{4}$'` (1), `firm_id, client_id, card_last4` (2), `block_confirmed_photo_update` (2), `versioning_status` (2), `archived_at is null` (2); ``grep -n "only `security definer` function"`` finds nothing.
- [x] Contract: the `receipts` insert and update grant lists both include `payment_method`, `card_last4` and `card_brand`.
- [x] Edge case: the contract's required tests list a 16-digit value, a 5-digit value, a non-digit value and a card field with a non-card method or a null method as rejected, and confirming with a null method as rejected. The card checks use `coalesce(...)`, so a null method can't make them pass (reviewer finding, fixed).
- [x] Must not change: `git diff main -- docs/journal/2026-11-27.md docs/journal/2026-11-28.md docs/journal/2026-11-29.md | grep '^-[^-]'` prints nothing (append only).
- [x] Must not change: `git diff main --stat -- src web supabase api evals .github docs/decisions ':!supabase/CLAUDE.md'` prints nothing; the `supabase/CLAUDE.md` diff is the one line 17 change.
- [x] manual-config: the nine dashboard items confirmed on 2026-11-29 are marked done; "Secure email change" is marked confirmed 2026-12-01; no _(verify)_ is left in the Supabase section; no key, password or email in the diff.
- [x] `uv run pre-commit run --all-files` passes (ruff, ruff format, gitleaks; the data-file block had no files to check).
- [x] Roadmap backlog and STATUS follow-ups have (a)–(e), including per-person staff accounts and edit-conflict protection (added by the owner 2026-12-01).
- [x] Every relative link and anchor added resolves (checked with `ls` and the headings, and by the reviewer).
- [ ] PR opened from `docs/payment-fields-contract`, never pushed to `main`. `lane-scope` and the other required checks are green. The reviewer subagent ran once: CHANGES NEEDED with 1 blocker, 3 should-fix and 5 nits. Fixed: the NULL-passing card checks, the stale step number, the missing delete-marker test (now in the api lane's work), the "4 Playwright tests" count, the cross-reference, the `updated_at` note on the backfill, and the "always has its object" claim. Fixed after the owner added it to this task: `supabase/CLAUDE.md:17` now allows the contract's two security definer functions. Left as is: the AAL1 session limit's value isn't recorded (the owner didn't give it).

## Open questions
None. Choices for the owner to confirm in review: the web lane prefills last 4 only from a masked run (`XXXX1234`); a brand alone doesn't choose credit or debit.
