# Task: edit-conflict protection on receipt saves (web lane)

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02, in the web lane session: receipts only, with a two-line change to `web/e2e/support.ts`)
**Lane:** web (`web/src/receipts/`, `web/e2e/support.ts`)
**Risk:** low. One extra filter on an existing update, a new error message, and tests. No change to RLS, storage, upload, OCR or the database.

## Goal
MVP backlog item: when two staff edit the same draft receipt, the second save fails instead of overwriting.
- When staff save a draft ("Save for later") or confirm it, the update only applies if the receipt's `updated_at` still matches the version the screen loaded.
- If nothing was updated, staff see "This was changed somewhere else. Reload to see the latest." and the values they typed stay on screen.
- After a successful save, the screen holds the returned row, so a second save from the same tab uses the new `updated_at` and succeeds.

## Context
- `receipts.updated_at` and its `before update` trigger already exist (`supabase/migrations/20261129120000_pilot_schema.sql`). No database change.
- `saveDraft` (`web/src/receipts/api.ts`) already filters on `status = 'draft'` and asks for the updated row back, because RLS hides a blocked update as zero rows. A stale `updated_at` also returns zero rows. Edited, confirmed or deleted elsewhere can't be told apart without another query, so one message covers all three. After a reload, staff see the latest draft, the confirmed view, or "not found".
- PostgREST returns `updated_at` with microseconds, and the filter sends that same string back, so the comparison is exact.
- `web/e2e/support.ts`: the receipts PATCH mock honors an `updated_at` filter and bumps `updated_at`, like the trigger, so e2e runs the real query shape.
- Files: `web/src/receipts/api.ts`, `web/src/receipts/ReceiptPage.tsx`, `web/src/receipts/receipts.test.tsx`, `web/e2e/support.ts`.

## Out of scope
- `web/src/ocr/` and `web/src/photo/` (another session is changing them). No other e2e file.
- Client rename: `clients` has no `updated_at`, and there is no rename screen. Not needed for the pilot; a backlog note only.
- The OCR prefill update in `captureReceipt` (the row was inserted moments earlier in the same flow) and `deleteDraft`. See Known limits.
- `docs/STATUS.md` and the journal (proposed in the PR).

## Verification
Evidence is from local runs on 2026-12-02 in the lane worktree, after the review fixes.

- [x] `saveDraft` sends `eq('updated_at', <loaded value>)` along with `eq('id')` and `eq('status', 'draft')`, for both Save for later and Confirm. Evidence: "Save for later, then Confirm in the same tab: each update filters on id, draft and the latest version" passes; it checks all three filters on both updates.
- [x] Two saves from the same loaded version: against a fake that applies an update only when `updated_at` matches and then bumps it, the first `saveDraft` succeeds and the second throws the conflict message. Evidence: "two saves from the same loaded version: the first applies, the second fails" passes.
- [x] The same through the UI: two review pages render the same loaded row; the first page's save succeeds and the second page shows the conflict message. Evidence: "two review pages loaded from the same version: the second save shows the conflict" passes.
- [x] When the update returns no rows, Save for later and Confirm each show the conflict message, and the vendor, total and payment method inputs still hold the typed values. Evidence: both "a conflict on … shows the message and keeps the typed values" cases pass.
- [x] Save for later, then Confirm in the same tab: the second update sends the `updated_at` returned by the first and succeeds. Evidence: the same-tab test above passes; it ends on the confirmed view.
- [x] Mutation check: removing the `updated_at` filter, or passing the stale value after a save, makes the matching tests fail. Evidence (`npx vitest run src/receipts`, 48 tests): `updated_at` filter removed, 5 failed; `DraftForm` holding the first-loaded row, 1 failed; `id` filter removed, 1 failed; `status` filter removed, 2 failed. Every file was restored afterwards, and all 48 pass.
- [x] No changes under `web/src/ocr/` or `web/src/photo/`, and `web/e2e/support.ts` is the only e2e file changed. Evidence: `git status --short -- web/src/ocr web/src/photo web/e2e` lists only `web/e2e/support.ts`.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0, 232 tests pass in 8 files, and `vite build` ends "✓ built".
- [x] `npm run test:e2e` passes. Evidence: with `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`, 36 passed, 3 skipped, exit 0.
- [x] The reviewer and security-reviewer subagents have checked the diff, and every finding is fixed or listed here. Evidence: reviewer APPROVE, no must-fix; fixed: a test now checks the `id` and `status` filters, and the fake's versions stay valid timestamps past 9 saves. Security reviewer PASS; its note that the check runs only in the client is under Known limits.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- The check guards against accidental overwrites, not a hostile client: a request without the `updated_at` filter still updates the draft. RLS and the draft-only lock still apply. Enforcing it in the database (a trigger or RPC) would be an api-lane change.
- The conflict message also shows when the draft was confirmed or deleted elsewhere. Reloading shows which.
- `deleteDraft` has no version check: a draft edited elsewhere can still be deleted from a stale screen.
- The OCR prefill update has no version check. Staff could only race it by opening the draft during the few seconds of OCR.
