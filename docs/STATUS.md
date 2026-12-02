# Status

_Last updated: 2026-12-01 (owner docs: payment fields contract, hosted setup). Update this file at the end of every session and after every merge._

This is the single place to answer "where are we, and what's next?" Details live in the linked docs. A new chat or agent session should read this first.

## Where things stand

- **Phase 0.2** (tooling, public-repo hygiene): done.
- **Phase 0.3** (agent infrastructure): PR A (#5) and PR B (#7) merged. The GitHub settings for 0.3 are done; see [manual-config.md](manual-config.md). Remaining: PR C, the red-team run, PR D (agent log), PR E (ADR 0013).
- **Product code:**
  - The pilot scaffold (#9): the `web/` app shell, `supabase/` config, the pilot contract, and the web and api lane files.
  - The pilot database (#10): tables, RLS, grants, the receipts bucket, the audit trigger, and pgTAP tests.
  - The pilot web app (#11): sign-in with TOTP, first login, clients, capture, OCR prefill, review, and the archive.
  - The Safari photo fix (#12): photos upload in Safari and on iPhones, including HEIC.
- **Hosted:** the #10 migration is applied to `crinkl-pilot` (2026-11-29), the dashboard checklist is done except one item to verify, and the app is on Cloudflare Pages at `crinkl.pages.dev` ([manual-config.md](manual-config.md)). The owner's real-iPhone test passed on 2026-12-01 (OCR misread one date).
- **Decided, not built:** payment fields on receipts (method, card brand, card last 4), owner decision 2026-12-01, in the [pilot contract](tasks/2026-11-29-pilot-contracts.md#payment-fields).
- **Current goal:** a managed-services **pilot** for the firm by Tue 2026-12-01, decided 2026-11-29 ([journal](journal/2026-11-29.md)). The stack is [ADR 0015](decisions/0015-pilot-stack.md) (#8). The data and RLS contract is [docs/tasks/2026-11-29-pilot-contracts.md](tasks/2026-11-29-pilot-contracts.md) (#9).

## Merged PRs

| PR | What |
|---|---|
| crinkl #1 | Phase 0.2 tooling: uv, ruff, mypy, pytest, pre-commit, CI, PR template |
| crinkl #2 | Data-file block for statements, exports, spreadsheets, archives; AGPL license field |
| crinkl #3 | ADR 0014: v0.1 is card and cash; PDF statements first; bulk photo upload |
| crinkl #4 | Demo slice roadmap (superseded by #6 the same day) |
| crinkl #5 | Phase 0.3 PR A: lanes, lane guard hook, lane launcher |
| crinkl #6 | First release (early access) roadmap |
| crinkl #7 | Phase 0.3 PR B: CODEOWNERS, lane-scope CI job |
| crinkl #8 | Pilot owner docs: ADR 0015, documentation rules, web and api lanes |
| crinkl #9 | Pilot scaffold: web app, Supabase config, pilot contract (owner-only), lane files, web CI job |
| crinkl #10 | Pilot database: tables, RLS, grants, receipts bucket, audit trigger, pgTAP tests |
| crinkl #11 | Pilot web app: sign-in with TOTP, first login, clients, capture, OCR prefill, review, archive |
| crinkl #12 | Safari photo fix: strip encoder metadata, iOS-safe decode of large photos, HEIC; Playwright in Chromium and WebKit in CI |
| agent-setup #1 | Commit and PR attribution off; incremental reviewers |

## Next steps, in order

1. ✅ **Verified before choosing the stack:** Vercel Hobby is non-commercial only, so the host is the Cloudflare Pages free plan (commercial use allowed). The Supabase free plan has TOTP MFA and private storage; projects pause after 1 week inactive (ADR 0015).
2. ✅ **Owner:** Supabase project `crinkl-pilot` and Cloudflare Pages project `crinkl` created ([manual-config.md](manual-config.md)). Agents never get the Supabase service-role key or the database password.
3. ✅ **Owner docs PR** (#8): ADR 0015, notes on ADRs 0001, 0005 and 0007, the Pilot section in the roadmap and brief, the web and api lanes active in `lanes.toml`, JavaScript dependency files owner-only, the documentation rules in CLAUDE.md, the stale docs fixed.
   - ✅ **Owner:** web dependency list approved; added by the owner in #9.
4. ✅ **Contracts PR** (#9): tables, storage layout, RLS, grants, required tests, staff onboarding, who builds what. ✅ The hosted dashboard checklist (one item left to verify; see Deferred).
5. ✅ **Lanes in parallel**, via `tools/lane-session.sh`:
   - **api** (#10): migrations, RLS policies, isolation tests. Every table has RLS plus a test.
   - **web** (#11): the mobile-first UI (Vite + React + TypeScript, ADR 0015).
6. ✅ **Finish the pilot:** browser OCR prefill (Tesseract.js) plus manual entry (#11), deploy, a no-walkthrough usability test, one security review. Inviting the firm is now step 10.
7. ✅ **Real-iPhone check after #12** (2026-12-01): Safari upload, OCR, confirm and lock work. OCR misread the date, fixed by hand (follow-up below).
8. ✅ **Owner docs catch-up** ([spec](tasks/2026-12-01-payment-fields-docs.md)): the contract records #10's four departures and the payment fields; manual-config records the hosted migration, the dashboard checklist and Cloudflare Pages; the lanes' work is in the 2026-11-29 journal.
9. **Payment fields** ([contract](tasks/2026-11-29-pilot-contracts.md#payment-fields)), via `tools/lane-session.sh`:
   - **api** first: the migration (columns, checks, backfill of confirmed rows to `unknown`, index, grants) and pgTAP tests. The owner applies it to `crinkl-pilot` after merge.
   - **web** in parallel, once the api lane has started, against the contract's hand-written types: review-screen fields, OCR prefill of method, brand and last 4, archive filters.
10. **Onboard the firm** with witnessed TOTP enrollment (staff onboarding in the [pilot contract](tasks/2026-11-29-pilot-contracts.md)).

## Pilot scope

- **In:** sign in with MFA → pick a client → photograph a receipt on a phone → OCR prefill plus manual entry → find it in a searchable, organized archive.
- **Out (after the pilot):** matching, the eval harness, the audit pack, quotas.

## Deferred and follow-ups

- **Phase 0.3 remainder:** PR C (Crinkl security reviewer), the red-team run, PR D, PR E (ADR 0013 records the residual risks listed in the Phase 0.3 spec).
- **Lane-scope:**
  - Attribute bot commits by who pushed them, or by signed commits. The committer field is free text.
  - Flag a "Status: approved" line added by a bot.
- **ADR 0012:** widen it from LLMs to all outside data processors (the brief already states the rule).
- **Upload:** EXIF/GPS stripping is decided for the pilot (ADR 0015). ADR 0007's "original never touched" and ADR 0005 are revisited before the MVP.
- **ADR 0010:** its lane table still says api is `api/` from Phase 5, web from Phase 6, and `lanes.yaml`. Add a note pointing to `lanes.toml` and ADR 0015.
- **Phase 0.2 gaps:** the dependency-review CI job and Dependabot version updates are not set up.
- **Stale text outside the docs PR:** `README.md` still calls `api/` the FastAPI backend; `src/crinkl/CLAUDE.md` and `evals/CLAUDE.md` don't list `supabase/` among denied paths.
- **Task specs:** every lane can edit `docs/tasks/**`, including other lanes' specs and their status lines.
- **CLAUDE.md Conventions** says to run `pre-commit install` once per worktree; manual-config says never to run it inside a worktree. Reconcile.
- **Now, since the api and web lanes are active (was "before Phase 5"):** isolate lane sessions from the owner's credentials (a separate macOS user or sandbox), including any Supabase login on the owner's Mac.
- **gitleaks:** a CI canary self-test at the next gitleaks upgrade.
- **Before Phase 1.1:** a content-based data-file check (magic numbers).
- **Before Phase 2.1:** decide the synthetic test-fixtures path (PDF fixtures).
- **Eval data:** check the CORD and SROIE licenses before use.
- **Bot token:** renew crinkl-bot's token by 2026-12-27.
- **typescript-eslint:** bump `web/` from 8.72.2 to 8.74.0 or later once 8.74.0 is 14 days old. It fixes a moderate `minimatch` advisory in this dev-only lint tool (accepted for now; it reads only our own config).
- **Hosted auth settings (owner):** verify that "Secure email change" is on in `crinkl-pilot`; the rest of the checklist is done ([manual-config.md](manual-config.md)).
- **MVP backlog from the pilot** (details in the [roadmap](roadmap.md)):
  - HEIC in Chromium desktop browsers: needs a self-hosted decoder (owner dependency decision, 14-day rule, license check). Pilot workaround: Safari on a Mac, or the iPhone camera set to "Most Compatible".
  - OCR date misreads: collect synthetic examples for the eval harness.
  - A per-client card list for matching (MVP).
- **#10 known gaps** (2026-11-29 journal): the confirm/delete race, signed-URL expiry enforced only by the client, no text length limits. The delete-marker test goes in the api lane's payment-fields PR.
- **`supabase/CLAUDE.md` (owner-only):** line 17 still allows only the audit trigger as a security definer function. The contract now has two (#10). Update it before the api lane's payment-fields session.

## Where things live

| What | Where |
|---|---|
| Product: users, scope, requirements, open questions, risks | [brief.md](brief.md) |
| Plan and phase status | [roadmap.md](roadmap.md) |
| Architecture decisions | [decisions/](decisions/) |
| Task specs and their verification evidence | [tasks/](tasks/) |
| What happened each working day, findings, lessons | [journal/](journal/) |
| Settings that live outside the repo | [manual-config.md](manual-config.md) |
| Agent and repo rules | [../CLAUDE.md](../CLAUDE.md) |
