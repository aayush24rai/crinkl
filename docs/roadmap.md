# Roadmap

Each sub-phase has a "done when." Move on only when it's met. Decisions live in `docs/decisions/`; the full picture is in `docs/brief.md`.

## Releases

Owner decision 2026-12-03. The phases below are the build plan; releases are what the firm gets.

- **Release 1: the capture product.** Everything built for the pilot so far: sign-in with TOTP MFA, clients, capture from phones and computers (HEIC included), auto-crop, in-browser OCR prefill with "Check this" marks, payment fields, review, a searchable archive, CSV export, edit-conflict protection, text limits, and the Help page. To finish it:
  - backups: a monthly manual export of each client's current-year archive, checked against its `SHA256SUMS` and stored in owner-controlled encrypted storage ([runbook](runbook.md#monthly-ops-checklist); owner decision 2026-12-08, [ADR 0018](decisions/0018-record-retention-backups-archive.md)). The automatic R2 backup moves to the MVP;
  - a keep-alive, so the free-plan project doesn't pause after 7 days of low activity (a daily Worker cron job, ADR 0018; deployed 2026-12-08, #40);
  - ✅ an ops runbook ([runbook.md](runbook.md), #34);
  - a storage check against the free-plan limits, by hand in the monthly ops checklist (warn the firm at 700 MB of the 1 GB). The storage-watch Worker moves to the MVP (owner decision 2026-12-08);
  - ✅ a firm-owned yearly archive per client, built in the browser (#39), and stored photos cropped to the detected receipt (#38) (ADR 0018);
  - the firm's written retention policy (ADR 0018);
  - ✅ a licenses page for the third-party code the app ships (#36);
  - the no-walkthrough usability test;
  - onboarding the firm.

  The checklist is "Release 1 done" in [STATUS.md](STATUS.md#release-1-done). The Pilot section below holds its scope, stack and constraints.
- **Release 2: statements and matching.** v0.1 (Phases 1 to 8: contracts and eval data, statement ingestion, receipt extraction, matching for card and cash, the backend, the firm dashboard, deploy and launch), then v0.2 (checks, invoices, refunds).

## v0.1 — MVP

### Phase 0: Foundations
- **0.1** ✅ Repo, layout, `CLAUDE.md`, decision records, project brief. *Done when:* a fresh agent session can read the repo and explain the architecture back.
- **0.2** ✅ Tooling and public-repo hygiene (ADR 0009):
  - Python env, ruff, pytest, pre-commit (ruff + gitleaks), GitHub Actions CI, PR template, a "Commands" section in `CLAUDE.md`.
  - Commits rewritten to the GitHub noreply email; `LICENSE` (AGPL-3.0) and `SECURITY.md` added; repo made public.
  - Secret scanning with push protection, Dependabot, dependency review, CodeQL. *Note:* Dependabot version updates are set up (2026-12-01, `.github/dependabot.yml`, 14-day cooldown); the dependency-review CI job is not yet (follow-up in `docs/STATUS.md`).
  - Branch protection on `main` requiring the CI checks.
  - *Done when:* the repo is public, CI is green on an empty test, and a direct push to `main` is rejected.
- **0.3** Agent infrastructure (ADR 0010). *In progress:* PR A (#5: lanes, lane guard hook, lane launcher, lane `CLAUDE.md` files) and PR B (#7: `CODEOWNERS`, CI lane scope check) are merged. Remaining: the Crinkl security reviewer, the red-team run, the agent log and ADR 0013 (see `docs/STATUS.md`).
  - Bot GitHub account with a repo-scoped, expiring token and no workflow permission.
  - `CODEOWNERS`, `lanes.toml`, lane guard hook, a `CLAUDE.md` for each lane, project permission rules.
  - Crinkl-specific security reviewer; reviewer setup confirmed (open question in the brief).
  - CI lane scope check; agent log.
  - *Done when:* deliberate attempts to break scope (edit outside the lane, edit CI, read `.env`, push to `main`) are all blocked, and each is logged with the layer that stopped it.

### Phase 1: Contracts and eval data
- **1.0** Shared data contracts, done alone before lanes split: Transaction, Document, MatchResult, payment-method types. *Done when:* merged; the eval and library lanes start in parallel after this.
- **1.1** Collect eval documents (own + synthetic only), weighted toward the firm's main case (ADR 0014): store receipts, mostly thermal paper, including faded thermal receipts, photographed by phone in realistic conditions (uneven light, shadows, skew, curl, blur), plus crumpled, long, and tipped receipts. Include handwritten receipts for cash. Keep a smaller set of check stubs, supplier invoices with partial payments, and refund slips for v0.2. Collect 2–3 statements, mainly PDF plus one CSV, that include ATM withdrawals, processor-prefixed card lines, checks, and refunds. *Before starting (✅ done):* extend the pre-commit and CI data-file block to statement and export formats (`.csv`, `.tsv`, `.ofx`, `.qfx`, `.qbo`, `.qif`, QuickBooks and SWIFT/BAI files, spreadsheets, archives) outside the synthetic paths (follow-up in `docs/tasks/2026-11-27-phase-0-2-tooling.md`).
- **1.2** Label ground truth: vendor, date, total, tax, last-4, payment method, check number, handwritten yes/no; correct matches, including one-to-many and refund pairs.
- **1.3** Eval harness with per-payment-type metrics, calibration, and a committed baseline; regression gate in CI. *Done when:* it runs in CI and prints metrics, even against a stub.

### Pilot (ADR 0015; owner decision 2026-11-29)
The first thing the firm uses is the **pilot**: receipt capture and an archive, with no matching, on managed services (ADR 0015). It replaces the earlier "first release" plan, which built the same scope on the custom platform (Phases 5–7). The MVP below (v0.1 with card and cash matching) is unchanged.
- **Scope in:** sign in with email, password and TOTP MFA (invite-only) → pick a client → photograph receipts on a phone, or upload many at once → in-browser processing (shrink, black and white, contrast, manual crop; re-encoding strips EXIF and GPS) → in-browser OCR (PP-OCRv5 mobile, ADR 0016) prefills vendor, date and total, staff fix fields by hand → find receipts in a searchable archive organized by client, year, month and vendor.
- **Stretch:** several receipts cropped from one photo.
- **Scope out (after the pilot):** matching, statements, the eval harness, the audit pack (the pilot gets a yearly archive instead, ADR 0018), quotas, the job queue, the LLM extraction path, app-level encryption (ADR 0005 is revisited before the MVP).
- **Stack:** Vite + React + TypeScript single-page app on the Cloudflare Pages free plan; Supabase free plan for auth, Postgres with RLS on every table (each with a test, policies require `aal2`) and a private storage bucket. No receipt data goes to any outside processor beyond Supabase and Cloudflare. Backups in Release 1 are a monthly manual export of each client's archive into owner-controlled encrypted storage (owner decision 2026-12-08, [ADR 0018](decisions/0018-record-retention-backups-archive.md)). The firm keeps the paper receipts until the MVP's automatic R2 backup runs.
- **Constraint:** no firm access and no real client receipts until the done-when below is met. The usability test runs on the pilot project with synthetic or printed sample receipts, deleted before the firm is invited. Once real firm data exists, a separate staging project is required before any change is tested (ADR 0015).
- **Write audit:** an append-only `audit_log` filled by triggers on clients and receipts (who, what, when), with no update or delete policy and a test. Read auditing is revisited before the MVP.
- **Build order:**
  1. *Owner docs PR:* ADR 0015, lanes activated (this step).
  2. *Contracts PR:* tables (firms, staff, clients, receipts), the storage layout, shared types.
  3. *In parallel,* via `tools/lane-session.sh`. **api lane** (`supabase/migrations/`, `supabase/tests/`): migrations, RLS and storage policies, isolation tests; every table has RLS plus a test. **web lane** (`web/`): the mobile-first UI, photo processing, upload, archive.
  4. Browser OCR prefill plus manual entry (PP-OCRv5 mobile since ADR 0016).
  5. Deploy to Cloudflare Pages.
  6. A no-walkthrough usability test (synthetic or printed receipts only).
  7. One security review.
  8. Invite the firm.
- *Done when:* a non-technical person with no walkthrough can sign in with MFA, photograph a receipt on a phone, and find it in the archive on desktop; every table's RLS test (including cross-firm and `aal1` denial) and the `audit_log` append-only test pass in CI; the storage bucket is private; the security review has no open high-severity findings; a privacy statement says plainly where data lives and that the operator can read it.
- **Payment fields** (owner decision 2026-12-01): payment method, card brand and card last 4 on each receipt, prefilled by OCR and filterable in the archive. Contract: `docs/tasks/2026-11-29-pilot-contracts.md`.

### MVP (v0.1) backlog from the pilot
Found while running the pilot (2026-12-01). Each is picked up in the phase named.
- **Automatic backups** (owner decision 2026-12-08): the weekly encrypted R2 backup Worker, the storage-watch Worker and the restore drill from an R2 backup ([ADR 0018](decisions/0018-record-retention-backups-archive.md) decisions 3 and 4). They must be running before the firm stops keeping paper receipts. R2 needs a card on file, which is why they wait for the MVP (phase to be set by the owner).
- ✅ **HEIC in Chromium desktop browsers** (top of this backlog, 2026-12-01: the pilot firm uploads from Chrome and Edge on computers). Done in #33, merged 2026-12-03: libheif-js in a same-origin worker, loaded only when the browser can't decode a HEIC ([ADR 0017](decisions/0017-browser-heic-decoder.md), [spec](tasks/2026-12-03-web-heic-chromium.md)). Follow-up web PR: a licenses page and a "Most Compatible" tip for browsers without HEIC support (see [STATUS](STATUS.md)).
- **OCR date misreads.** The real-iPhone test misread a date (fixed by hand). Collect synthetic examples of misread dates for the eval harness (Phases 1.1 and 3.7).
- **A per-client card list for matching.** The cards (brand and last 4) each client uses, built from confirmed receipts, so card matching can tell clients' cards apart (Phase 4.2).
- **Per-person staff accounts.** Each staff member gets their own account through plus-addressing on the firm's one work email (for example `office+name@...`), never a shared account. Up to 5 staff at once (Phase 5.2).
- ✅ **Edit-conflict protection.** Done for receipts in #27 (2026-12-02); client rename is a backlog note. When two staff edit the same receipt, the second save fails instead of overwriting: an optimistic check on `updated_at` (Phase 6.4).

### Phase 2: Statement ingestion (library lane)
- **2.1** PDF parser for 1–2 bank layouts → normalized transactions (which banks: open question in the brief). Statements arrive as PDFs, so this comes first (ADR 0014).
- **2.2** CSV parser → normalized transactions.
- **2.3** Normalization: processor prefixes, check numbers, ATM withdrawals, refunds, payment method.
- **2.4** Eval: transaction-level parse accuracy. *Done when:* every test statement parses correctly.

### Phase 3: Receipt extraction (library lane, ADR 0012)
- **3.1** Image preprocessing (deskew, crop, contrast, binarize).
- **3.2** OCR + OCR-quality scoring + handwriting detection.
- **3.3** Rule-based field parsing with per-field confidence.
- **3.4** Redaction of OCR text, with eval cases for vendors and payees named after people.
- **3.5** LLM extraction path for good-OCR, bad-parse cases, structured output, evaluated on synthetic and own receipts only, and **switched off for client data**.
- **3.6** Failure routing: retake → review queue; handwritten → manual-entry queue.
- **3.7** Eval: field accuracy, rules-only vs rules+LLM, failure-type breakdown, handwritten share, LLM cost and latency. *Done when:* real numbers exist and failure modes are known.

### Phase 4: Matching engine (library lane, ADRs 0011 and 0014)
- **4.1** Candidate generation with payment-method date windows; evidence scoring with learned weights; global assignment; calibration; match explanations.
- **4.2** Card matching. *Done when:* card eval cases pass.
- **4.3** Cash-pool reconciliation and flags. *Done when:* cash eval cases pass.
- **4.4** Per-client vendor alias learning from corrections.
- **4.5** Classification: matched / review / missing receipt / unmatched receipt / cash flag / deferred type. Check, transfer, and refund bank lines get "deferred type" with their payment type, not "missing receipt", so they don't appear in the "needs attention" call list (ADR 0014). *Done when:* a CLI run (statement + documents → report) works end to end for card and cash.

### Phase 5: Backend platform (api lane joins)
The pilot runs on Supabase (ADR 0015). Whether the MVP backend is the custom FastAPI platform below or extends Supabase is revisited before Phase 5.
- **5.1** FastAPI skeleton, Postgres schema, migrations.
- **5.2** Firms, staff, client businesses (ADR 0008); auth with MFA; single staff role unless decided otherwise.
- **5.3** RLS policies + firm membership check + a test proving Firm A can't reach Firm B and one client can't see another's data; decide how firm-wide views work under RLS.
- **5.4** Postgres job queue + worker, status, retries.
- **5.5** R2 storage + envelope encryption, including learned vendor aliases.
- **5.6** Endpoints: upload, job status, results, review and manual-entry actions, export, firm-wide "needs attention".
- **5.7** Structured logging, error tracking, audit log.
- **5.8** Per-business quotas (processing + storage), account and data deletion.
- **5.9** Archive API (ADR 0007): browse/filter, single-file download, yearly audit pack (original photos in folders + CSV index), per-file and per-year deletion. *Done when:* a year of test receipts exports, re-imports cleanly into a spreadsheet, and every file opens; search on a synthetic 10,000-receipt business stays within the latency budget.

### Phase 6: Firm dashboard (web lane joins)
- **6.0** Frontend stack decision record (shadcn/ui proposed).
- **6.1** Auth screens with MFA.
- **6.2** Client list with status per client: receipts received, percent matched, missing count, review queue size, cash flags, last activity.
- **6.3** Client workspace: bulk photo upload (many receipt photos at once, from a phone or a folder) with progress and per-photo retake prompts.
- **6.4** Review queue: document beside transaction, approve / fix / reject, manual entry for handwritten receipts.
- **6.5** Results view + CSV export.
- **6.6** Archive view: browse by year / month / vendor / status, download, export audit pack.
- **6.7** Firm-wide "needs attention" view: missing receipts across clients, sorted by who to call.
- **6.8** End-to-end tests with Playwright.

### Phase 7: Deploy and operate
- **7.1** Deploy backend, frontend, DB on free tiers: staging deploys automatically on merge; production deploys only after owner approval; migrations run as a separate step with the owner role.
- **7.2** Secrets and environment config, held only by the host and protected GitHub environments.
- **7.3** Monitoring: health check, error alerts, job failure rate.
- **7.4** Security audit before launch; privacy page, terms, honest security model in README.

### Phase 8: Launch v0.1
- **8.1** The firm, already using the pilot, starts using card and cash matching.
- **8.2** Feedback, published eval results per payment type, demo video, agent-log write-up.

## v0.2
- Check matching, including one check paying several invoices. *Done when:* check eval cases pass (ADR 0014).
- Invoices paid in parts and refund pairing. *Done when:* invoice and refund eval cases pass (ADR 0014).
- QuickBooks Online read-only connection: match documents against transactions already in the client's books (needs its own decision record and Intuit's production review).
- LLM agent with tools that resolves **ambiguous matches only**, kept only if it beats the engine on the eval.
- More bank layouts.

## v0.3 (candidates, not committed)
- QuickBooks write-back: attach receipts to matched transactions, create cash expense entries, each with preview and approval.
- Client upload links.
- Optional sync of the archive to the user's own Google Drive (ADR 0007).
- Multiple receipts per photo.
- Line items.

## v1.0
- Email ingestion, categorization.
