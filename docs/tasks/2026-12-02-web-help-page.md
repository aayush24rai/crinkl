# Task: in-app Help page

**Date:** 2026-12-02
**Status:** approved (owner, 2026-12-02, with the wording decisions below)
**Lane:** web (`web/src/help/`, `web/src/App.tsx`, `web/src/ui.tsx`, `web/src/auth/SignIn.tsx`, `web/src/auth/Verify.tsx`, `web/src/auth/Waiting.tsx`, `web/src/receipts/ReceiptPage.tsx`)
**Risk:** low. Static text only: no data access, no auth, RLS, storage or upload changes. `/help` is the one route open without signing in, and it shows no firm data.

## Goal
A short Help page in plain language for non-technical staff, linked from the main navigation and from the sign-in screen. Staff who lost their phone or forgot their password can't sign in, so `/help` opens without signing in.

Sections:
1. **Taking good photos:** frame just the receipt. On iPhone, set Settings > Camera > Formats > Most Compatible, or upload HEIC photos from Safari.
2. **Check every field** before confirming. A confirmed receipt can't be changed.
3. **What Crinkl stores:** cleaned photos (shrunk, turned black and white, cropped, and saved again without location data), the receipt details (vendor, date, total), the payment method, the card type, and only the last 4 digits of a card.
4. **Where:** photos and receipt details are stored in Supabase, in the US. The app itself is delivered by Cloudflare.
5. **Who can see it:** your firm's staff, and the person who set up your Crinkl account, who has admin access for support.
6. **No AI or outside services** read your receipts.
7. **No backups yet:** keep the paper receipts.
8. **Help with your account:** staff can delete a receipt they haven't confirmed yet. To delete a confirmed receipt, or if you forget your password or lose your phone, contact the person who set up your Crinkl account.

## Owner decisions (2026-12-02)
- The iPhone setting is in the Settings app, not the Camera app.
- The Supabase region is us-east-2 (Ohio), so "in the US" is correct. Receipts don't pass through Cloudflare; it only serves the app.
- One name for the owner throughout: "the person who set up your Crinkl account". No name or contact details (the repo is public). The sign-in screen's existing "Ask the owner…" hint uses the same name.
- `/help` opens without signing in. Signed-in, set-up users see it inside the normal header and nav; everyone else sees it with a link back to Crinkl.
- Never name the pilot firm.
- Added after the first review (owner, 2026-12-02): the code-entry screen (`/verify`, where someone who lost their phone lands) and the waiting screen also link to Help, and every user-facing "the owner" (verify, waiting, receipt pages) becomes "the person who set up your Crinkl account".
- Styles go in `web/src/help/help.css`, not `styles.css`, to avoid conflicts with the auto-crop lane.

## Verification
Evidence is from local runs on 2026-12-02 in the lane worktree, after the review fixes.

- [x] `/help` renders its heading and all eight sections for a signed-in, set-up user, inside the header and nav. Evidence: `help.test.tsx` "a signed-in user sees every section inside the header and nav" passes.
- [x] The nav has a "Help" link to `/help`. Evidence: "the nav links to it" passes.
- [x] `/help` loads signed out, without redirecting to sign-in, and makes no table queries. Evidence: "it loads signed out, without queries or redirect" passes (`fake.from` is never called).
- [x] The sign-in screen has a "Help" link to `/help`. Evidence: "the sign-in screen links to it" passes.
- [x] The code-entry and waiting screens link to `/help`, and their text says "the person who set up your Crinkl account", never "owner". Clicking Help on the code-entry screen opens the page without the nav. Evidence: the two `links to it and names no "owner"` tests and the `code-entry screen's Help link opens the page, without the nav` test pass. All 3 fail with `Verify.tsx` and `Waiting.tsx` reverted.
- [x] No user-facing text says "the owner". Evidence: `grep -rn "Ask the owner\|owner if something" web/src web/e2e` finds nothing. The remaining "owner" hits in `web/src` are code comments only.
- [x] The page text has no email address, phone number or URL. Evidence: "the text has no email address, phone number or URL" passes.
- [x] The new tests fail without the change. Evidence: with `App.tsx`, `ui.tsx` and `SignIn.tsx` reverted, all 5 help tests fail.
- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. Evidence: the chain exits 0; 186 tests pass (after the follow-ups; 183 before); `vite build` ends "✓ built". The help tests passed 5 runs in a row.
- [x] `npm run test:e2e` passes. Evidence: 33 passed, 3 skipped (same as before the change), with the mocked Supabase origin.
- [x] A screenshot of the page at phone width (390 × 844). Evidence: the signed-out `/help` and `/sign-in` pages were screenshotted from the production build in Chromium; `scrollWidth` is 390, so there is no horizontal scroll. Not committed (no images outside `evals/data/synthetic/`).
- [x] The reviewer subagent has checked the diff, and every finding is fixed or listed here. Evidence: changes needed, with 3 should-fix items and 5 nits. Fixed: drafts' details are stored too (the text no longer says "you confirm"), card type is mentioned, the signed-in test waits for the header, the deletion text separates drafts (staff can delete them) from confirmed receipts, and the URL check is stricter. The rest are under Known limits.
- [ ] The CI `web` job and `lane-scope` pass on the PR.

## Known limits
- While the session check runs, a signed-in user sees the page for a moment without the header, then with it.
- "Black and white" is the plain-language word for the stored grayscale photo; only the OCR copy, which is never stored, is pure black and white.
- No test checks the receipt page's confirmed-receipt wording; it is a one-line text change.
