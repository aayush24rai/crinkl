# Task: form limits to match the database text checks (web lane)

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02, in the web lane session, with the 23514 message added)
**Lane:** web (`web/src/clients/`, `web/src/receipts/`, `web/src/lib/`)
**Risk:** low. Form validation, error wording and tests only. No change to data access, RLS, storage, upload or OCR.

## Goal
Match the client name and vendor fields to the api lane's text checks (#25, [spec](2026-12-02-api-text-limits.md)):
- Client name and vendor inputs have `maxLength` 200 and are trimmed before saving.
- An empty or whitespace-only client name shows a plain error and is not saved.
- A blank vendor is sent as `null`, never `''`.
- When a save fails with check-constraint code `23514`, staff see a plain message ("That name or store has characters Crinkl can't save. Please retype it.") instead of the raw database error. The message never repeats the typed value.

## Context
- The first three rules were already in place, but nothing tested them: `ClientsPage.tsx` has `maxLength={200}`, trims, and shows "Type the client name."; `ReceiptPage.tsx` has `maxLength={200}` and sends `vendor.trim() || null`. The work for them is tests.
- The OCR prefill's vendor (`web/src/ocr/parse.ts`, `parseVendorFound`) is `null` or 3 to 80 characters, already trimmed, so `captureReceipt` can't break the checks. Not changed.
- JS `trim()` and Postgres `[[:space:]]` don't match exactly the same characters, so a name the form accepts can still fail the database check. That case gets the 23514 message.
- Files: `web/src/lib/errors.ts` (new), `web/src/clients/ClientsPage.tsx`, `web/src/receipts/api.ts`, `web/src/clients/clients.test.tsx` (new), `web/src/receipts/receipts.test.tsx`, `web/src/test/fakeSupabase.ts` (an optional `details` on fake errors).

## Out of scope
- `web/src/ocr/` and `web/src/photo/` (another session is changing them).
- Firm names (no web form), the pilot contract, `docs/STATUS.md` and the journal (proposed in the PR).

## Verification
Evidence is from local runs on 2026-12-02 in the lane worktree, after the review fixes.

- [x] The client name input has `maxLength` 200. Evidence: `clients.test.tsx` "the name input allows at most 200 characters" passes.
- [x] `"  Sample Client  "` is inserted as `"Sample Client"`. Evidence: "the name is trimmed before saving" passes.
- [x] `""`, `"   "` and `"\t\n "` each show "Type the client name." and send no insert. Evidence: the three "a blank name" cases pass.
- [x] A client insert that fails with `23514` shows the plain message, and the page text contains neither the typed name, the failing row in `details`, nor the raw database message. Evidence: "a check-constraint failure shows a plain message…" passes, with a name made only of U+0085 (JS `trim()` keeps it). "other failures keep the database message" passes.
- [x] The vendor input has `maxLength` 200. Evidence: `receipts.test.tsx` "the vendor input allows at most 200 characters" passes.
- [x] `"  Sample Hardware  "` is saved trimmed. Evidence: "the vendor is trimmed before saving" passes.
- [x] A vendor cleared to `""` or `"   "` is saved as `null`. Evidence: both "a blank vendor" cases pass.
- [x] A draft loaded with `vendor: ''` is saved back as `null`. Evidence: "a draft loaded with an empty vendor is saved back as null" passes.
- [x] A receipt save that fails with `23514` shows the plain message, without the typed vendor, the failing row or the raw database message. Other errors keep their "Could not save: …" text. Evidence: the two receipt failure tests pass.
- [x] Mutation check: removing each `trim()`, the `|| null`, each `maxLength` and the 23514 mapping makes the matching test fail. Evidence (`npx vitest run src/clients src/receipts`, 50 tests): client trim removed, 1 failed; client blank check removed, 3 failed; client `maxLength` removed, 1 failed; vendor trim removed, 2 failed; vendor `|| null` removed, 3 failed; vendor `maxLength` removed, 1 failed; 23514 mapping removed, 2 failed (rerun after the review fixes). Every file was restored afterwards, and all 50 pass.
- [x] No changes under `web/src/ocr/` or `web/src/photo/`. Evidence: `git status --short -- web/src/ocr web/src/photo` prints nothing. `git diff --name-only HEAD` plus the untracked files list only this spec and the 6 files under Context.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0, 227 tests pass in 8 files, and `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`, 36 passed, 3 skipped, exit 0.
- [x] The reviewer subagent has checked the diff, and every finding is fixed or listed here. Evidence: APPROVE, with no must-fix items. Fixed: the receipt 23514 test now checks the typed vendor isn't shown; both fake 23514 errors carry a `details` field with the typed value, as PostgREST sends it, so a later change that shows `details` would fail; the scope check uses `HEAD`, not a stale local `main`; the client test uses a name made only of U+0085. The receipt-wording nit is under Known limits.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- `maxLength` counts UTF-16 code units and the database counts characters, so an emoji uses 2 of the 200. That's stricter than the database, so it can't cause a rejection.
- The receipt save maps any `23514` to the same message. The review screen already checks the card fields before saving, so in practice staff shouldn't hit any check there. If the form's own checks ever drift from the database, a card or total check would show this message, which points to the wrong field.
