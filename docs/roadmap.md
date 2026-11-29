# Roadmap

Each sub-phase has a "done when." Move on only when it's met. Decisions live in `docs/decisions/`; the full picture is in `docs/brief.md`.

## v0.1 — MVP

### Phase 0: Foundations
- **0.1** ✅ Repo, layout, `CLAUDE.md`, decision records, project brief. *Done when:* a fresh agent session can read the repo and explain the architecture back.
- **0.2** Tooling and public-repo hygiene (ADR 0009):
  - Python env, ruff, pytest, pre-commit (ruff + gitleaks), GitHub Actions CI, PR template, a "Commands" section in `CLAUDE.md`.
  - Commits rewritten to the GitHub noreply email; `LICENSE` (AGPL-3.0) and `SECURITY.md` added; repo made public.
  - Secret scanning with push protection, Dependabot, dependency review, CodeQL.
  - Branch protection on `main` requiring the CI checks.
  - *Done when:* the repo is public, CI is green on an empty test, and a direct push to `main` is rejected.
- **0.3** Agent infrastructure (ADR 0010):
  - Bot GitHub account with a repo-scoped, expiring token and no workflow permission.
  - `CODEOWNERS`, `lanes.yaml`, lane guard hook, a `CLAUDE.md` for each lane, project permission rules.
  - Crinkl-specific security reviewer; reviewer setup confirmed (open question in the brief).
  - CI lane scope check; agent log.
  - *Done when:* deliberate attempts to break scope (edit outside the lane, edit CI, read `.env`, push to `main`) are all blocked, and each is logged with the layer that stopped it.

### Phase 1: Contracts and eval data
- **1.0** *(first release)* Shared data contracts, done alone before lanes split: Transaction, Document, MatchResult, payment-method types. *Done when:* merged; the eval and library lanes start in parallel after this.
- **1.1** *(first release, in part; see above)* Collect eval documents (own + synthetic only), weighted toward the firm's main case (ADR 0014): store receipts, mostly thermal paper, including faded thermal receipts, photographed by phone in realistic conditions (uneven light, shadows, skew, curl, blur), plus crumpled, long, and tipped receipts. Include handwritten receipts for cash. Keep a smaller set of check stubs, supplier invoices with partial payments, and refund slips for v0.2. Collect 2–3 statements, mainly PDF plus one CSV, that include ATM withdrawals, processor-prefixed card lines, checks, and refunds. *Before starting (✅ done):* extend the pre-commit and CI data-file block to statement and export formats (`.csv`, `.tsv`, `.ofx`, `.qfx`, `.qbo`, `.qif`, QuickBooks and SWIFT/BAI files, spreadsheets, archives) outside the synthetic paths (follow-up in `docs/tasks/2026-11-27-phase-0-2-tooling.md`).
- **1.2** *(first release, in part; see above)* Label ground truth: vendor, date, total, tax, last-4, payment method, check number, handwritten yes/no; correct matches, including one-to-many and refund pairs.
- **1.3** *(first release)* Eval harness with per-payment-type metrics, calibration, and a committed baseline; regression gate in CI. *Done when:* it runs in CI and prints metrics, even against a stub.

### First release (early access; owner decision 2026-11-28)
The first thing the firm uses is v0.1 without matching. Firm staff sign in, photograph receipts with a phone (or upload them in bulk), extraction pulls out vendor, date, and total, and each receipt lands in the client's archive, browsable by year / month / vendor (ADR 0007). It is a mobile-friendly web app with phone camera capture in the browser, not a native app. Non-technical staff use it on their own, on phone and desktop, with no walkthrough, and they upload real client receipts, so it is built on the real platform, not as a demo. Statements (Phase 2) and matching (Phase 4) come after it. Phase 2 can start in the library lane once extraction merges, in parallel with the api and web work. Steps it pulls in are marked *(first release)* in their phases.
- **Constraint:** no firm access and no real client receipts until every step below and the done-when are met. Staging uses synthetic data only. The LLM extraction path (3.5) is not part of the first release and stays off for client data (ADR 0012).
- **Access requirements:** the full list of what must hold before firm access is in the brief's "Data and security" section, which is the source of truth for it.
- **Build order:**
  1. *Before the lanes split:* 0.2 and 0.3 done; 1.0 contracts merged.
  2. *In parallel.* Eval lane: 1.1 (receipts first; statements can follow before Phase 2), 1.2 (receipt fields first; match labels before Phase 4), 1.3 (eval harness). Library lane: 3.1, 3.2, 3.3, 3.6. Extraction PRs merge only after 1.3 is merged and gates them (CLAUDE.md rule 6).
  3. *Decisions (brief open questions):* before the api lane starts, the MFA method, staff roles, hosting provider, and how firm-wide views such as the 6.2 client list work under RLS; before the web lane starts, the 6.0 frontend stack decision record.
  4. *api lane:* 5.1, 5.2, 5.3, 5.5, 5.7, 5.4, 5.6 (upload, job status, receipt results, manual entry and field fixes only), 5.9, 5.8.
  5. *web lane* (after 6.0 and 5.2): 6.1, 6.2 (receipts received and last activity only), 6.3 (with phone camera capture in the browser), 6.4 (manual entry and field fixes on receipts only; receipts that 3.6 routes to review or manual entry surface here), 6.6, 6.8 (including a phone-sized viewport).
  6. *Deploy:* 7.1 and 7.2 (staging as soon as 5.1 exists, synthetic data only), 7.3, then 7.4 (security audit, privacy page, terms) last, before any firm access.
- *Done when:* a non-technical person with no walkthrough can sign in with MFA, photograph a receipt on a phone, and find it in the archive on desktop; the 5.3 tenant isolation test passes in CI; files and sensitive fields are protected by envelope encryption with per-business keys (5.5) and data access is recorded in the audit log (5.7); extraction is gated by the 1.3 eval harness; 7.4 is done with no open high-severity findings and the privacy page is live; production runs on real hosting, deployed with owner approval.

### Phase 2: Statement ingestion (library lane)
- **2.1** PDF parser for 1–2 bank layouts → normalized transactions (which banks: open question in the brief). Statements arrive as PDFs, so this comes first (ADR 0014).
- **2.2** CSV parser → normalized transactions.
- **2.3** Normalization: processor prefixes, check numbers, ATM withdrawals, refunds, payment method.
- **2.4** Eval: transaction-level parse accuracy. *Done when:* every test statement parses correctly.

### Phase 3: Receipt extraction (library lane, ADR 0012)
- **3.1** *(first release)* Image preprocessing (deskew, crop, contrast, binarize).
- **3.2** *(first release)* OCR + OCR-quality scoring + handwriting detection.
- **3.3** *(first release)* Rule-based field parsing with per-field confidence.
- **3.4** Redaction of OCR text, with eval cases for vendors and payees named after people.
- **3.5** LLM extraction path for good-OCR, bad-parse cases, structured output, evaluated on synthetic and own receipts only, and **switched off for client data**.
- **3.6** *(first release)* Failure routing: retake → review queue; handwritten → manual-entry queue.
- **3.7** Eval: field accuracy, rules-only vs rules+LLM, failure-type breakdown, handwritten share, LLM cost and latency. *Done when:* real numbers exist and failure modes are known.

### Phase 4: Matching engine (library lane, ADRs 0011 and 0014)
- **4.1** Candidate generation with payment-method date windows; evidence scoring with learned weights; global assignment; calibration; match explanations.
- **4.2** Card matching. *Done when:* card eval cases pass.
- **4.3** Cash-pool reconciliation and flags. *Done when:* cash eval cases pass.
- **4.4** Per-client vendor alias learning from corrections.
- **4.5** Classification: matched / review / missing receipt / unmatched receipt / cash flag / deferred type. Check, transfer, and refund bank lines get "deferred type" with their payment type, not "missing receipt", so they don't appear in the "needs attention" call list (ADR 0014). *Done when:* a CLI run (statement + documents → report) works end to end for card and cash.

### Phase 5: Backend platform (api lane joins)
- **5.1** *(first release)* FastAPI skeleton, Postgres schema, migrations.
- **5.2** *(first release)* Firms, staff, client businesses (ADR 0008); auth with MFA; single staff role unless decided otherwise.
- **5.3** *(first release)* RLS policies + firm membership check + a test proving Firm A can't reach Firm B and one client can't see another's data; decide how firm-wide views work under RLS.
- **5.4** *(first release)* Postgres job queue + worker, status, retries.
- **5.5** *(first release)* R2 storage + envelope encryption, including learned vendor aliases.
- **5.6** *(first release, in part; see above)* Endpoints: upload, job status, results, review and manual-entry actions, export, firm-wide "needs attention".
- **5.7** *(first release)* Structured logging, error tracking, audit log.
- **5.8** *(first release)* Per-business quotas (processing + storage), account and data deletion.
- **5.9** *(first release)* Archive API (ADR 0007): browse/filter, single-file download, yearly audit pack (original photos in folders + CSV index), per-file and per-year deletion. *Done when:* a year of test receipts exports, re-imports cleanly into a spreadsheet, and every file opens; search on a synthetic 10,000-receipt business stays within the latency budget.

### Phase 6: Firm dashboard (web lane joins)
- **6.0** *(first release)* Frontend stack decision record (shadcn/ui proposed).
- **6.1** *(first release)* Auth screens with MFA.
- **6.2** *(first release, in part; see above)* Client list with status per client: receipts received, percent matched, missing count, review queue size, cash flags, last activity.
- **6.3** *(first release)* Client workspace: bulk photo upload (many receipt photos at once, from a phone or a folder) with progress and per-photo retake prompts.
- **6.4** *(first release, in part; see above)* Review queue: document beside transaction, approve / fix / reject, manual entry for handwritten receipts.
- **6.5** Results view + CSV export.
- **6.6** *(first release)* Archive view: browse by year / month / vendor / status, download, export audit pack.
- **6.7** Firm-wide "needs attention" view: missing receipts across clients, sorted by who to call.
- **6.8** *(first release)* End-to-end tests with Playwright.

### Phase 7: Deploy and operate
- **7.1** *(first release)* Deploy backend, frontend, DB on free tiers: staging deploys automatically on merge; production deploys only after owner approval; migrations run as a separate step with the owner role.
- **7.2** *(first release)* Secrets and environment config, held only by the host and protected GitHub environments.
- **7.3** *(first release)* Monitoring: health check, error alerts, job failure rate.
- **7.4** *(first release)* Security audit before launch; privacy page, terms, honest security model in README.

### Phase 8: Launch v0.1
- **8.1** The firm, already using the first release, starts using card and cash matching.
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
