# Crinkl: project brief

- Date: 2026-11-27
- Updated: 2026-11-28
- Owner: Aayush Rai
- Status: decisions locked for v0.1; Phase 0 (foundations) in progress

## Problem

Small accounting firms that prepare taxes for small-business clients receive records in messy, non-standard forms: cash purchases, handwritten receipts, checks and bills paid by hand, supplier invoices paid weeks later, and bank statements, mostly as PDF. At tax time, someone matches each bank charge to its paper by hand and chases clients for whatever is missing.

Existing tools cover receipt capture and basic matching, but they fit this work poorly:

- **Pricing:** practice tools such as Dext and AutoEntry charge per client, which is worst for a firm with many small clients.
- **Client adoption:** most tools assume the client installs an app or already keeps books in Xero or QuickBooks. Many small clients do neither.
- **Messy inputs:** handwritten receipts are a known weak spot across the market, and cash- and check-heavy clients are treated as edge cases.
- **Accuracy claims:** vendors publish one headline accuracy number, not accuracy by input type.

## Users

- **Primary user: staff at small accounting and tax firms** serving many small-business clients. In v0.1 they are the only people who log in.
- **Their clients** are small businesses with non-standard records, for example:
  - Food trucks: lots of cash purchases and handwritten receipts.
  - Flooring and roofing contractors: supplier invoices, checks, payments spread over time.
- Clients do not use Crinkl directly in v0.1. The firm photographs and uploads their documents.
- **How the firm works today** (firm answers, 2026-11-28):
  - Most matching is store receipts against bank statements.
  - Statements arrive as PDFs.
  - Receipts arrive as original paper in a box covering months. Staff will photograph them with phones.
  - Results are kept for records and entered into QuickBooks by firm staff.

### Pilot firm facts (owner, 2026-12-08)

- **Size:** 60 to 80 clients, with hundreds of receipts per client per year: more than 20,000 receipts a year.
- **Who does the work:** firm staff do all of it. Clients don't use any software. They hand over paper receipts in person and send bank statements as PDFs by email.
- **Books:** the firm keeps every client's books in QuickBooks, including payroll and assets. The owner believes it's QuickBooks Desktop; to confirm.
- **Today's process:**
  - Receipts are cut out, taped onto sheets of paper and kept in binders, years of them per client.
  - Each receipt is matched to the bank statement by hand, and marked verified with a pen or highlighter.
- **Unreadable receipts:** some receipts can't be read. Staff keep them and work out the details later from other evidence.

**Consequences** (proposals, not decisions):
- **Release 2 as planned fits the real workflow:** PDF statement upload plus matching is the work the firm does by hand today.
- **Proposed: defer QuickBooks integration.** QuickBooks Desktop has no cloud REST API like QuickBooks Online's, so the planned QuickBooks Online connection (v0.2, under Requirements and Decisions below) and write-back (v0.3) may not apply to this firm. At most, an export that QuickBooks Desktop can import, later. The roadmap is unchanged until the firm confirms its edition.
- **Proposed: storage.** More than 20,000 receipts a year is about 3 to 16 GB a year, depending on photo size (150 to 784 KB), far beyond the Supabase free plan's 1 GB that ADR 0015 and ADR 0018 assumed. ADR 0020 (a draft in PR #50) proposes moving photos to R2.
- **Proposed requirement: an "Unreadable, verified by staff" path.** Today Confirm needs the "every number is readable" check (#35), which would block staff on these receipts. The on-screen hint today says to delete an unreadable receipt and take the photo again. It needs a design before it's built. The outline so far:
  - the photo is kept;
  - the values are entered from other evidence;
  - a note is required;
  - a clear flag shows in exports, the yearly archive and matching.

  An unreadable photo probably doesn't meet Rev. Proc. 97-22's legibility standard (§4.01(3)), so the design should also say whether the firm keeps the paper for these receipts. Backlog: UI PR 2 or Release 2.
- **Proposed: the Clients page scales to 80 clients.** A table instead of today's card list, in UI PR 2. It keeps today's name search, perhaps with #49's accent-insensitive matching.
- **Open questions for the firm** are under [Open questions](#open-questions): the QuickBooks edition, old binders, and the number of staff.

## Goals and success criteria

**Goals**

1. Give firms one place to match every form of payment (card, check, cash, invoices and refunds) to its documentation. Flag missing receipts so staff know who to call, send uncertain items to review, and keep every record archived and exportable. v0.1 covers card and cash (ADR 0014).
2. Build a portfolio project that shows industry-level AI engineering: a custom matching engine, measured evals, and a scoped multi-agent development workflow with enforced guardrails.
3. Learn CI/CD and agent scoping by building them one piece at a time, each one tested before the next is added.

**Success criteria**

- Each payment type counts as done only when its eval cases pass. v0.1 is done when card and cash pass.
- Accuracy is published per input type and per payment type, not as one headline number.
- Confidence is calibrated: a stated 90% matches about 90% observed accuracy on the eval set.
- The LLM extraction path's lift over rules alone is measured on synthetic and own receipts.
- An automated test proves one tenant cannot read or write another tenant's data.
- Deliberate attempts to break agent scope are blocked, and the agent log records which guardrail stopped each one.
- Search on a synthetic 10,000-receipt business stays within the latency budget (budget set in Phase 5.9).
- Pilot (ADR 0015): a non-technical person with no walkthrough can sign in, photograph a receipt on a phone, and find it in the archive on desktop. How this is tested is an open question.
- No firm gets access to the pilot, and no real client receipt is uploaded, until invite-only login with TOTP MFA, an RLS test for every table (including cross-firm and non-MFA denial), the private storage bucket, real hosting, one security review and a privacy statement are all in place (roadmap, Pilot section).
- The pilot has a write audit (an append-only `audit_log` filled by triggers on clients and receipts). Before the MVP gives a firm matching, encryption (ADR 0005) and read auditing are revisited and in place.

## Scope

### Pilot (before v0.1; ADR 0015)

- Capture and archive for the firm now, on managed services: invite-only email and password login with TOTP MFA, the client list, phone camera capture and many-photo upload, in-browser photo processing (shrink, black and white, contrast, manual crop; re-encoding strips EXIF and GPS), OCR in the browser (PP-OCRv5 mobile, ADR 0016) to prefill vendor, date and total with manual fixes, and a searchable archive by client, year, month and vendor. Stretch: several receipts cropped from one photo.
- Stack: a Vite + React + TypeScript single-page app on the Cloudflare Pages free plan; Supabase free plan for auth, Postgres with RLS on every table (each with a test, policies require MFA) and a private storage bucket.
- No receipt data goes to any outside processor beyond Supabase and Cloudflare. Release 1 has a daily keep-alive and a monthly manual export of each client's archive into owner-controlled encrypted storage, with storage use checked by hand. The automatic encrypted R2 backup and the storage-watch Worker come with the MVP (owner decision 2026-12-08, [ADR 0018](decisions/0018-record-retention-backups-archive.md)). Until the R2 backup runs, the firm keeps the paper receipts. The firm writes its own retention policy, and gets a yearly archive per client to keep. No app-level encryption; ADR 0005 is revisited before the MVP. A write audit log, no read auditing yet.
- One Supabase project and no staging before real firm data exists; the usability test runs on it with synthetic or printed receipts before any firm user is invited. A separate staging project is required before any change is tested after real firm data exists.
- Not in the pilot: statements, matching, the eval harness, the audit pack (a firm-owned yearly archive instead, ADR 0018), quotas. Statements and matching follow in v0.1 (roadmap).

### In (v0.1)

- Firm accounts with firm staff logins and MFA. Each firm has many client businesses.
- Bank statement upload (PDF first, CSV also) and bulk phone-photo upload of receipts.
- Extraction: image cleanup, OCR, rule-based parsing. Handwritten receipts go to a manual-entry queue.
- An LLM extraction path, built and evaluated on synthetic and own receipts only, and switched off for client data.
- Matching for card and cash (ATM cash pool), built card then cash. Checks, invoices and refunds move to v0.2 (ADR 0014).
- Review queue, results, CSV export.
- Archive: browse, search, single-file download, and a yearly audit pack containing original photos plus a CSV index.
- Firm dashboard: client list, a workspace per client (upload, review queue, results, archive, export), and a firm-wide "needs attention" view.
- Public AGPL-3.0 repo with CI, security scanning, and the agent workflow, starting with two parallel lanes.

### Out (v0.1)

- Client logins and client upload links.
- Native mobile apps. Staff use the web app in their phone's browser.
- Check, invoice-paid-later and refund matching (v0.2). Those bank lines are labeled with their payment type and reported as unmatched, not as missing receipts.
- QuickBooks connection. A read-only connection is planned for v0.2.
- Sending any client data to a third-party LLM.
- Handwriting OCR models and vision LLMs.
- Paid tools and services.
- Email ingestion and categorization (v1.0). Optional Google Drive sync (candidate). Multiple receipts per photo and line items (v0.3).
- Running Claude inside GitHub Actions.

## Requirements

### Matching

- Normalize every bank line and document into one schema: strip card-processor prefixes, and extract check numbers, card last-4, and payment method.
- Shortlist candidates using date windows that depend on payment method (days for cards; in v0.2, up to about two months for checks and invoice terms for invoices). In v0.2, a check-number match goes straight to the top.
- Score evidence (amount with tip tolerance, date, vendor similarity, last-4, check number) with weights learned from labeled eval data.
- Solve all matches together rather than one receipt at a time. In v0.2, this includes one payment covering several invoices.
- Treat ATM withdrawals as a cash pool and flag months where documented cash spending exceeds withdrawals.
- Pair each refund with its original charge (v0.2).
- Calibrate confidence and use it to send each item to auto-match, review, or unmatched.
- Learn vendor aliases from reviewer corrections, per client only. Nothing is shared across clients.
- Show the evidence behind every match.

### Data and security

- Row-Level Security on `business_id` for every tenant-owned table, plus a check that the user's firm owns the client being accessed.
- App-level envelope encryption with per-business keys. Store card last-4 only.
- MFA for all firm staff. Audit log of data access.
- No real user data in tests, fixtures, logs, or evals.
- No client data sent to any third-party LLM in v0.1.
- No client data sent to any other outside service either (hosted OCR or vision APIs, error tracking, analytics), except the approved hosting, database and storage providers. A note on ADR 0012 is proposed to say this, since the ADR names only LLMs. For the pilot, ADR 0015 names them: Supabase and Cloudflare only.
- **Pilot (ADR 0015):** RLS policies check firm membership through `auth.uid()` and require MFA (`aal2`); no app-level encryption (Supabase encryption at rest, RLS and a private bucket instead); the publishable key may be in the web app, the service-role key and database password never go to agents, the repo or the app.
- Staging and production are fully separate: their own database project (never a branch or restore of production), their own storage bucket, their own master key, and their own secrets. Staging holds synthetic data only.

### Engineering

- The eval suite runs in CI. PRs that touch extraction or matching report their metric change. Only the eval lane can update the eval baseline, and only with owner approval.
- Agent lanes are enforced by permission rules, a lane guard hook, and a CI scope check.
- Agents push through a bot account. Branch protection, CODEOWNERS, secret scanning with push protection, Dependabot, and CodeQL are all on.
- Everything runs on free tiers.

## Decisions and why

| Decision | Why | Record |
|---|---|---|
| Postgres (Neon) as the single source of truth | Relational data, transactions, RLS; also hosts the job queue | ADR 0001 |
| Tenant isolation with Postgres RLS | A forgotten filter, possibly agent-written, still can't leak another tenant's data | ADR 0002 |
| Postgres-backed job queue, no Redis | One fewer service to host on free tiers | ADR 0003 |
| App-level envelope encryption, per-business keys | Protects database dumps and backups, not just stolen disks | ADR 0005 |
| Archive: original + cleaned copy stored, decrypt-then-filter search, export + yearly reminder | Crinkl becomes a system of record; users must never lose their records | ADR 0007 |
| Audit pack contains original photos only, plus the CSV index | Originals are what auditors want, at half the size | ADR 0007 note |
| Users are small accounting firms, firm staff only, MFA, firm → many clients | The real users serve many clients; the Safeguards Rule expects MFA | ADR 0008 |
| AGPL-3.0, public repo | Security rests on keys and access control, not hidden code; a public repo is visible for the portfolio and inspectable by firms; AGPL discourages closed hosted forks | ADR 0009 |
| Agent workflow: lanes, bot account, two lanes first, only the owner merges | Parallel agents need enforced scope, and the guardrails themselves must be human-owned | ADR 0010 |
| Matching engine: record linkage with global assignment, cash pool, calibrated confidence, per-client learning | Messy multi-method payments are the industry's weak spot and Crinkl's core bet | ADR 0011 |
| v0.1 matches card and cash, built card → cash; checks, invoices and refunds in v0.2 | Store receipts against bank statements are the firm's main case; the hardest cases no longer block v0.1 | ADR 0014 |
| PDF statement parser before CSV | Statements arrive as PDFs | ADR 0014 |
| Handwritten receipts go to manual entry; LLM path evaluated on synthetic data only, off for client data | Free servers can't run handwriting models; free-tier LLMs may train on inputs, which firms can't accept | ADR 0012 |
| v0.1 output is CSV + audit pack; QuickBooks read-only in v0.2 | Production QuickBooks access needs Intuit's app review, a privacy policy, a EULA, and encrypted token storage | Roadmap |
| Firm dashboard in v0.1 | Staff work across many clients; the firm-wide "needs attention" view is the core value | Roadmap |
| Pilot before matching: capture → OCR prefill → archive on managed services (Vite SPA on Cloudflare Pages, Supabase auth with TOTP MFA, Postgres with RLS, private storage), replacing the first-release plan on the custom platform | The firm needs to start now; buy generic plumbing (auth, database, storage), build what differentiates Crinkl; real client receipts still need MFA and tested RLS from day one | ADR 0015 |
| Pilot photo processing and OCR in the browser; only the processed image is stored, EXIF and GPS stripped | Nothing goes to an outside processor; the firm keeps the paper originals | ADR 0015 |
| Browser OCR with PaddleOCR: official PP-OCRv5 mobile models on onnxruntime-web, self-hosted and hash-checked | Reads photographed receipts far better than the pilot's first engine, and still nothing leaves the device | ADR 0016 |
| Mobile-friendly web app with phone camera capture in the browser, not a native app | Staff photograph receipts on phones and review on desktop; one codebase, no app store review | Roadmap |
| Eval harness (eval lane) and extraction (library lane) built in parallel; extraction merges only after the harness exists | Keeps both lanes busy while every extraction change is still measured (CLAUDE.md rule 6) | Roadmap |

## Options explored and rejected

- **One business per account** (original ADR 0006): would force a firm with 40 clients into 40 logins. Superseded by ADR 0008.
- **Apache-2.0 or MIT license:** allow closed hosted forks. **Private repo:** hides the work from hiring managers and from firms evaluating the tool.
- **Client logins or upload links in v0.1:** more auth surface than v0.1 needs.
- **Local handwriting OCR model:** too heavy for a free server. **Vision LLM:** sends client images to a third party.
- **Keeping ADR 0004 as is** (opt-in, redacted text to a free-tier LLM): hard for a firm to justify under the Safeguards Rule. **No LLM at all:** loses the measured AI engineering work.
- **QuickBooks in v0.1**, read-only or with write-back: production approval and token handling are too much for v0.1.
- **Single-client workspace only, or a minimal upload page:** doesn't fit firm staff working across many clients.
- **A local demo slice before matching** (synthetic data only, as a CLI with a generated archive page or a minimal local upload server): replaced by the first release, because the firm needs to use it on real receipts and demo code would be thrown away. The third option considered, starting the real dashboard, is what the first release did. The first release was in turn replaced by the pilot (ADR 0015).
- **A first release on the custom platform** (FastAPI, custom auth and MFA, R2, envelope encryption) for the firm's first use: weeks of generic plumbing before the firm could use anything. Replaced by the pilot on managed services (ADR 0015).
- **Vercel Hobby for pilot hosting:** non-commercial use only. **Next.js:** server rendering isn't needed for a signed-in app. **Server-side or third-party OCR in the pilot:** receipt images would leave Supabase and Cloudflare (ADR 0015).
- **A native mobile app:** app store review and a second codebase, while phone browsers can already capture photos.
- **GitHub App for agent identity:** more secure through short-lived tokens, but more setup. Kept as a later upgrade.
- **One lane at a time, or three or more lanes:** too slow, or too much coordination before the API phase.
- **Greedy one-at-a-time matching:** an early receipt can claim a bank line that fits a later one better. **Hand-tuned weights:** not measurable.
- **Search with unencrypted date and amount, or a blind index:** more exposure or more complexity. The hybrid stays as the revisit path (ADR 0007).
- **Storing only the original or only the cleaned image; including cleaned copies in the audit pack** (ADR 0007).
- **MongoDB or Elasticsearch as the primary store; Redis-based queues** (ADRs 0001, 0003).
- **Provider-only encryption, password-derived keys, or all processing in the browser** (ADR 0005).
- **Tools:** Everything Claude Code (too large to understand or audit), the Claude Code GitHub Action and security-review Action (need paid API tokens and wide repo permissions including workflows), claude-mem and Context Mode (sign-ins, telemetry), and the GitHub MCP server (the `gh` CLI with a scoped token does the job without issue text steering the agent).

## Constraints

- **Free tiers only:** the pilot uses Supabase (free plan: pauses after 1 week inactive, 1 GB storage, 500 MB database) and Cloudflare Pages (ADR 0015); the MVP plan uses Neon, Cloudflare R2, GitHub Actions (free for public repos), Intuit's Builder tier (unlimited writes, 500,000 reads a month, blocked rather than billed past that).
- **Small free servers:** limited CPU and memory.
- **Solo maintainer**, learning CI/CD and agent scoping while building. Claude plan usage limits how many sessions can run in parallel.
- **FTC Safeguards Rule:** firms must have a written security program covering encryption, MFA, activity logging, and oversight of service providers. Crinkl is one of those service providers.
- **QuickBooks API limits:** the bank feed "For Review" queue isn't available through any public API, and reconciliations can't be done through it. Production access requires app details, a privacy policy, a EULA, and Intuit's App Assessment Questionnaire.
- **Encryption:** encrypted fields can't be filtered in SQL, so matching and search run in application code (ADRs 0005, 0007).

## Open questions

- **Reviewers:** a Crinkl-specific security reviewer, the official code-review plugin as a second opinion, and a planted-bug benchmark to compare them. Proposed, not confirmed.
- **Staff roles:** a single staff role was assumed as the default but not confirmed. Needed before the pilot's contracts PR (tables for firms, staff, clients, receipts).
- **MFA method:** decided for the pilot: TOTP through Supabase, enforced in RLS with `aal2` (ADR 0015). Revisit with the MVP backend.
- **Firm-wide views under RLS:** in the pilot, policies check firm membership through `auth.uid()`, so the client list can span the firm's clients without a per-request `business_id` (ADR 0015); the RLS tests cover it. Stays open for the MVP if it moves to a custom API that sets one `business_id` per request.
- **QuickBooks write-back in v0.3:** attaching receipts to matched transactions and creating cash expense entries. Proposed, not confirmed.
- **Client upload links in a later version:** proposed, not confirmed.
- **Bank PDF layouts:** which banks' statement layouts to support first (Phase 2.1).
- **Pilot firm questions** (owner, 2026-12-08; see [Pilot firm facts](#pilot-firm-facts-owner-2026-12-08)):
  - Which QuickBooks edition does the firm use: Desktop or Online?
  - Should the old binders be digitized? That would add years of receipts per client, which affects storage (ADR 0020, a draft in PR #50).
  - How many staff will use Crinkl?
- **QuickBooks import:** can a QuickBooks-importable CSV export cover v0.1? The pilot firm may use QuickBooks Desktop (to confirm), whose import formats differ from QuickBooks Online's. Verify the formats for the firm's edition once it's confirmed. Verify QuickBooks Online's current bank-transaction and expense import formats, with their columns and limits, against Intuit's own docs before deciding.
- **Name redaction:** redacting personal names conflicts with vendors named after people ("Mike Chen Plumbing") and person-named ACH or Zelle payees. Needs eval cases.
- **LLM for client data later:** which provider's terms a firm could accept.
- **Search latency budget** for the 10,000-receipt test (Phase 5.9).
- **Frontend stack:** decided for the pilot: Vite + React + TypeScript (ADR 0015). The web app's dependency list is an owner decision before the web lane adds `package.json`. A UI kit (shadcn/ui was proposed) stays open for the MVP (6.0).
- **Tools from the cheat sheet:** feature-dev or Superpowers, Context7, Playwright, Postgres MCP Pro (local only), Trail of Bits skills, ccusage, MarkItDown. Proposed per phase, to be approved one at a time.
- **Hosting provider:** decided for the pilot: Cloudflare Pages and Supabase (ADR 0015). For the MVP, the API host (with its job worker) is revisited with the MVP backend before Phase 5, comparing candidates on data and privacy terms, fit with the Safeguards Rule, cold starts, memory and CPU for OCR, monthly limits, region, and support for a staging environment plus a protected production environment (7.1, 7.2).
- **Usability test for the pilot:** how "a non-technical person with no walkthrough" gets tested before firm access. To decide: who the testers are (not the developer), the tasks (sign in with MFA, photograph a receipt on a phone, find it on desktop), the phones and browsers (at least iOS Safari and Android Chrome), and what counts as a pass. Decided: it runs with synthetic or printed sample receipts only, and testers never photograph their own documents. In the pilot it runs on `crinkl-pilot` before any firm user is invited (ADR 0015).
- **Lane activation:** decided 2026-11-29 for the pilot: the web lane (`web/`) and the api lane (`supabase/migrations/` and `supabase/tests/`) are active (ADR 0015, `lanes.toml`). JavaScript dependency and install files, code-running build config, Supabase config and functions, and Cloudflare headers, redirects and functions stay owner-only. Whether ADR 0010 needs a note on the lane count is open.
- **Public receipt datasets (CORD, SROIE)** in evals (eval lane): not used until (a) each dataset's license is checked, including use alongside a public AGPL-3.0 repo, (b) the owner decides whether CLAUDE.md rule 5 needs a note, since they are real published receipts, and (c) ADR 0012 gets a note if they go through the LLM path. Adding them changes roadmap 1.1 (own + synthetic only), which needs owner approval. Downloads go outside the repo or to a gitignored path, never `evals/data/synthetic/`, and are never committed. Not needed for the pilot.

## Risks

- **Crowded market:** basic receipt matching is common. Crinkl's edge depends on the firm workflow, messy inputs, no per-client pricing, and trust.
- **Handwriting volume:** if many receipts are handwritten, manual entry becomes the bottleneck. The eval set should measure the share.
- **Scope:** v0.1 covers card and cash only, so check-heavy clients see their checks as unmatched until v0.2. Mitigated by per-type eval gates and the revisit trigger in ADR 0014.
- **Phone-photo quality:** faded thermal paper and phone photos may lower OCR accuracy. The eval set measures it.
- **Real client data in the pilot:** a security mistake exposes real client records, and RLS is the only server-side guard because the browser talks to Supabase directly. Mitigated by requiring TOTP MFA in every policy (`aal2`), an RLS test for every table, a private bucket, one security review before any firm access, testing on synthetic or printed receipts only, and sending receipt data to no outside processor beyond Supabase and Cloudflare (ADR 0015). The pilot has no app-level encryption, and the operator can read the data; the privacy statement says so.
- **Free-plan pilot:** the Supabase project pauses after 7 days of low activity and has no backups yet. Mitigated by the firm keeping the paper receipts (ADR 0015); a keep-alive and backups are Release 1 items ([ADR 0018](decisions/0018-record-retention-backups-archive.md), [roadmap](roadmap.md#releases)).
- **Usability:** non-technical staff use the pilot with no walkthrough. If they can't find their way, they stop using it. Mitigated by a usability test before access (open question).
- **Phone browsers:** camera capture differs between iOS Safari and Android Chrome, and full-size photos are large to upload on mobile networks. Covered by end-to-end tests on a phone-sized viewport and the usability test on real phones; the pilot shrinks photos in the browser before upload.
- **Photo metadata:** phone photos can carry EXIF data, including location. The pilot strips it by re-encoding in the browser (ADR 0015). For the MVP it conflicts with ADR 0007's untouched original, which is revisited before the MVP.
- **Matching delayed:** the pilot comes before matching, the core of v0.1 and the portfolio. Mitigated by building the pilot on managed services instead of Phases 5–7, so the library and eval lanes keep working on matching in parallel.
- **Free-tier hosting with real data:** cold starts, memory limits and provider terms must still fit the Safeguards Rule. For the pilot, Cloudflare Pages' free plan allows commercial use (ADR 0015); the MVP host is part of the hosting open question.
- **Agents gaming the evals:** an agent that can edit both code and its tests may weaken the tests. Mitigated by separating the eval and library lanes.
- **Third-party tools:** plugins, MCP servers, and hooks run with your permissions and can carry prompt injection.
- **Public repo:** a committed secret is permanent in git history. A personal email in commit history is exposed.
- **Agent permissions:** deny rules can be bypassed by unusual shell commands. The real protection is not having secrets in the agent's environment at all.
- **Master key:** if it leaks, every per-business data key is exposed (ADR 0005).
- **Free-tier limits:** small servers, the Intuit read cap (calls are blocked, not billed), and plan usage limits.
- **Firm vetting:** firms must vet service providers under the Safeguards Rule. A weak or vague security story blocks adoption.
- **Search at scale:** decrypt-then-filter slows down with very large businesses (ADR 0007 revisit trigger).
