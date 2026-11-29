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

## Scope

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
- A local demo slice before matching: phone photo → extraction (vendor, date, total) → searchable, organized archive, in a simple interface. Synthetic receipts and public receipt datasets only, with public datasets gated on the checks in Open questions. It doesn't replace the auth, MFA, RLS and encryption that client data requires.

### Out (v0.1)

- Client logins and client upload links.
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
| Demo slice before matching: photo → extraction → searchable archive, run locally on synthetic and public receipt datasets only; auth, MFA, RLS and encryption still required before any client data | Shows the receipt path end to end early; matching stays the core of v0.1 and follows. Interface, pulled-forward steps, lanes and dataset licenses are open questions | Roadmap |

## Options explored and rejected

- **One business per account** (original ADR 0006): would force a firm with 40 clients into 40 logins. Superseded by ADR 0008.
- **Apache-2.0 or MIT license:** allow closed hosted forks. **Private repo:** hides the work from hiring managers and from firms evaluating the tool.
- **Client logins or upload links in v0.1:** more auth surface than v0.1 needs.
- **Local handwriting OCR model:** too heavy for a free server. **Vision LLM:** sends client images to a third party.
- **Keeping ADR 0004 as is** (opt-in, redacted text to a free-tier LLM): hard for a firm to justify under the Safeguards Rule. **No LLM at all:** loses the measured AI engineering work.
- **QuickBooks in v0.1**, read-only or with write-back: production approval and token handling are too much for v0.1.
- **Single-client workspace only, or a minimal upload page:** doesn't fit firm staff working across many clients.
- **GitHub App for agent identity:** more secure through short-lived tokens, but more setup. Kept as a later upgrade.
- **One lane at a time, or three or more lanes:** too slow, or too much coordination before the API phase.
- **Greedy one-at-a-time matching:** an early receipt can claim a bank line that fits a later one better. **Hand-tuned weights:** not measurable.
- **Search with unencrypted date and amount, or a blind index:** more exposure or more complexity. The hybrid stays as the revisit path (ADR 0007).
- **Storing only the original or only the cleaned image; including cleaned copies in the audit pack** (ADR 0007).
- **MongoDB or Elasticsearch as the primary store; Redis-based queues** (ADRs 0001, 0003).
- **Provider-only encryption, password-derived keys, or all processing in the browser** (ADR 0005).
- **Tools:** Everything Claude Code (too large to understand or audit), the Claude Code GitHub Action and security-review Action (need paid API tokens and wide repo permissions including workflows), claude-mem and Context Mode (sign-ins, telemetry), and the GitHub MCP server (the `gh` CLI with a scoped token does the job without issue text steering the agent).

## Constraints

- **Free tiers only:** Neon, Cloudflare R2, GitHub Actions (free for public repos), Intuit's Builder tier (unlimited writes, 500,000 reads a month, blocked rather than billed past that).
- **Small free servers:** limited CPU and memory.
- **Solo maintainer**, learning CI/CD and agent scoping while building. Claude plan usage limits how many sessions can run in parallel.
- **FTC Safeguards Rule:** firms must have a written security program covering encryption, MFA, activity logging, and oversight of service providers. Crinkl is one of those service providers.
- **QuickBooks API limits:** the bank feed "For Review" queue isn't available through any public API, and reconciliations can't be done through it. Production access requires app details, a privacy policy, a EULA, and Intuit's App Assessment Questionnaire.
- **Encryption:** encrypted fields can't be filtered in SQL, so matching and search run in application code (ADRs 0005, 0007).

## Open questions

- **Reviewers:** a Crinkl-specific security reviewer, the official code-review plugin as a second opinion, and a planted-bug benchmark to compare them. Proposed, not confirmed.
- **Staff roles:** a single staff role in v0.1 was assumed as the default but not confirmed.
- **MFA method:** not yet chosen.
- **Firm-wide views under RLS:** the API sets one `business_id` per request, but the "needs attention" view spans every client. Either loop over clients, or add a firm-level RLS setting. To decide in Phase 5.
- **QuickBooks write-back in v0.3:** attaching receipts to matched transactions and creating cash expense entries. Proposed, not confirmed.
- **Client upload links in a later version:** proposed, not confirmed.
- **Bank PDF layouts:** which banks' statement layouts to support first (Phase 2.1).
- **QuickBooks import:** can a QuickBooks-importable CSV export cover v0.1? Verify QuickBooks Online's current bank-transaction and expense import formats, with their columns and limits, against Intuit's own docs before deciding.
- **Name redaction:** redacting personal names conflicts with vendors named after people ("Mike Chen Plumbing") and person-named ACH or Zelle payees. Needs eval cases.
- **LLM for client data later:** which provider's terms a firm could accept.
- **Search latency budget** for the 10,000-receipt test (Phase 5.9).
- **Frontend stack:** shadcn/ui was proposed. Needs an ADR in Phase 6.
- **Tools from the cheat sheet:** feature-dev or Superpowers, Context7, Playwright, Postgres MCP Pro (local only), Trail of Bits skills, ccusage, MarkItDown. Proposed per phase, to be approved one at a time.
- **Demo slice** (roadmap, before Phase 4). Proposed options, not decided:
  - **Interface:**
    - **A. CLI plus a static HTML archive page that the CLI generates.** Stays in the library lane with no server dependency and no lane change. A server inside `src/crinkl/` would break the pure-library rule, so the page is a generated file with in-page search. Whether archive storage and page generation belong in `src/crinkl/` (scoped to parsing, extraction and matching) is an owner architecture question that may need an ADR. Weakest "phone upload" story: photos are copied into a folder, then the CLI runs.
    - **B. CLI plus a minimal local web server, so a phone can upload over the local network.** True phone upload. Needs a server dependency and either the api lane early (a note amending ADR 0010's rollout) or a separate demo lane (a change to ADR 0010's lanes table and the lanes file). It opens an unauthenticated upload endpoint on the local network, so it must stay limited to the demo's data sources. Its spec would need to set binding (a specific interface, never all interfaces on an untrusted network), a per-run random token in the upload URL, upload size and type limits, filename sanitization against path traversal, and running only while in use. Demo-only code with no database, thrown away when Phase 5 starts.
    - **C. The start of the real dashboard.** The work carries into v0.1. Highest effort: needs the api and web lanes early (ADR 0010 amendment) and the Phase 6.0 frontend decision early. Any real tables and storage still need `business_id` and RLS, the firm membership check, and per-business encryption (ADRs 0002, 0008, 0005) from the first migration, whatever data they hold. That raises C's cost further.
    - The "minimal upload page" rejected above stays rejected as the v0.1 product UI. A demo page under A or B doesn't change that.
  - **Steps pulled forward:**
    - Phase 3: 3.1–3.3 under every option. The retake part of 3.6 (failure routing) is optional. 3.5 (LLM path) calls a third-party API, which conflicts with the demo's "no data leaves the machine" done-when. Including it means changing that done-when, and it would still run only on synthetic receipts unless ADR 0012 gets a note.
    - Phase 3 also needs OCR and imaging dependencies under every option. Each one needs owner approval.
    - Phase 5: none for A. For B, a throwaway stand-in for the upload and browse/search behavior of 5.6 and 5.9, with no 5.1 schema. For C, real 5.1, 5.6 (upload, results) and 5.9 (browse, search) work.
    - Phase 6: none for A or B. 6.0, 6.3 and 6.6 for C.
  - **Lane activation:** none for A. For B or C, the api and/or web lane is activated in the lanes file (owner-only), with an ADR 0010 note.
  - **Public receipt datasets (CORD, SROIE):** check each dataset's license, including whether use and redistribution are allowed alongside a public AGPL-3.0 repo, before using it in evals or the demo. Using it in evals also changes roadmap 1.1 (own + synthetic only), an eval-lane change that needs owner approval. If allowed, download at run time to a location outside the repo or a gitignored path, and never commit the files. The pre-commit data-file block blocks them everywhere except `evals/data/synthetic/`, which is exactly where they might land, so the download location must not be there. They are real, published receipts, so decide whether CLAUDE.md rule 5 needs a clarifying note. Running them through the LLM path needs a note on ADR 0012, which names only synthetic and own receipts.

## Risks

- **Crowded market:** basic receipt matching is common. Crinkl's edge depends on the firm workflow, messy inputs, no per-client pricing, and trust.
- **Handwriting volume:** if many receipts are handwritten, manual entry becomes the bottleneck. The eval set should measure the share.
- **Scope:** v0.1 covers card and cash only, so check-heavy clients see their checks as unmatched until v0.2. Mitigated by per-type eval gates and the revisit trigger in ADR 0014.
- **Phone-photo quality:** faded thermal paper and phone photos may lower OCR accuracy. The eval set measures it.
- **Demo slice:** it could be mistaken for client-ready, or grow into throwaway work that delays matching. Mitigated by running locally on synthetic and public datasets only, by a narrow "done when", and by preferring options that reuse real roadmap steps (D.2).
- **Agents gaming the evals:** an agent that can edit both code and its tests may weaken the tests. Mitigated by separating the eval and library lanes.
- **Third-party tools:** plugins, MCP servers, and hooks run with your permissions and can carry prompt injection.
- **Public repo:** a committed secret is permanent in git history. A personal email in commit history is exposed.
- **Agent permissions:** deny rules can be bypassed by unusual shell commands. The real protection is not having secrets in the agent's environment at all.
- **Master key:** if it leaks, every per-business data key is exposed (ADR 0005).
- **Free-tier limits:** small servers, the Intuit read cap (calls are blocked, not billed), and plan usage limits.
- **Firm vetting:** firms must vet service providers under the Safeguards Rule. A weak or vague security story blocks adoption.
- **Search at scale:** decrypt-then-filter slows down with very large businesses (ADR 0007 revisit trigger).
