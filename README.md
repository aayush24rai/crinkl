# Crinkl

**Phone photos of paper receipts become a searchable, verified archive. Bank-statement matching comes next.**

Built by Aayush Rai ([@aayush24rai](https://github.com/aayush24rai)). Crinkl is an independent, open-source project, built for a pilot with a small tax firm.

<!-- Replace THUMBNAIL_URL and GIF_URL with media hosted outside the repo (for example GitHub attachment URLs): CI blocks image files in the repo. Synthetic receipts only. -->
![Crinkl app screenshot](THUMBNAIL_URL)

![Capturing a receipt on a phone](GIF_URL)

## The problem

Many small tax firms still get much of their paperwork on paper. Receipts can end up cut out, taped onto sheets and kept in binders, year after year, while bank statements arrive as PDFs. At tax time, someone works through each statement, matches every charge to its receipt by hand and ticks it off with a highlighter.

The tools on the market fit this badly. They charge per business served, expect the business to install an app or already keep its books in accounting software, and treat cash and handwritten receipts as edge cases. More in the [project brief](docs/brief.md).

## What's built

**Release 1, the capture product.** Firm staff sign in, pick a business, and photograph or upload its receipts:

- **Sign-in:** email and password with TOTP two-factor authentication, which is required. Accounts are invite-only, and the first login enrolls an authenticator.
- **Capture:** from a phone or a computer, HEIC included in Chrome, Edge and Safari (converted in the browser when it can't decode HEIC itself). The app finds the receipt in the photo and crops to it. It also converts the photo to high-contrast grayscale and sizes it so small print stays readable.
- **On-device OCR:** prefills vendor, date, total, payment method, card brand and last 4 digits. Low-confidence fields are left empty or marked "Check this".
- **Review and confirm:** staff check each field against the photo. Confirming needs the photo stored and a "the photo shows the whole receipt and every number is readable" check. A confirmed receipt is locked by the database.
- **Archive:** searchable and filterable by business, vendor, date range, status and payment fields. A CSV export guards against spreadsheet formula injection. A yearly archive ZIP per business holds the photos, an `index.csv`, a README describing how the records were kept, and `SHA256SUMS` (Chrome and Edge).
- **Also:** protection against two people editing at once, input limits, and public Help and Licenses pages.

Release 1's remaining items are operational, such as the first monthly backup run, the keep-alive watch, a usability test and onboarding ([status](docs/STATUS.md#release-1-done)).

**The new UI** ([#48](https://github.com/aayush24rai/crinkl/pull/48), [#49](https://github.com/aayush24rai/crinkl/pull/49)): an app shell with a sidebar on desktop and bottom tabs on phones, and design tokens. It uses a self-hosted font, so no font is loaded from anywhere else. It has a searchable switcher between the businesses a firm serves. An English / Spanish switch covers the new shell so far, with a draft Spanish translation that awaits review; the existing screens move over next. The [design brief and mockups](docs/design/2026-12-08-app-layout/) are in the repo.

## What's next (planned)

- **Release 2: statement matching.** Upload a PDF bank statement, and Crinkl matches every bank line to its receipt, starting with card and cash ([ADR 0014](docs/decisions/0014-v0-1-card-and-cash.md), [ADR 0011](docs/decisions/0011-matching-engine.md)). A feasibility test of running Python matching in the browser with Pyodide passed on desktop Chrome ([status](docs/STATUS.md#next-steps-in-order)).
- **Photo storage on Cloudflare R2**, behind an authenticated photo service that relies on the same database checks. Proposed in ADR 0020 ([PR #50](https://github.com/aayush24rai/crinkl/pull/50)).
- **An "unreadable, verified by staff" path** for receipts that can't be read, with their values entered from other evidence. It needs a design first.

The full plan is in the [roadmap](docs/roadmap.md).

## Architecture

```
Browser (React + TypeScript, Vite)                 Cloudflare Pages: static app, strict CSP
  photo processing: crop, grayscale, resize, re-encode to JPEG (drops EXIF and GPS)
  OCR: PP-OCRv5 mobile on onnxruntime-web, in a Web Worker, self-hosted models
  HEIC: libheif-js in a same-origin worker
        |
        |  publishable key + the user's session
        v
Supabase
  Auth: email + password, TOTP MFA, no sign-up
  Postgres: Row-Level Security on every table, requiring MFA (aal2) and firm membership
  Storage: private bucket, JPEG only, 2 MB limit; the app requests signed URLs that expire within 300 s

Cloudflare Worker (cron): daily keep-alive, meant to stop the free-plan database pausing (being verified)
```

- **No backend server yet.** The app talks to Supabase directly, and the database's policies are the security boundary ([ADR 0015](docs/decisions/0015-pilot-stack.md)).
- **Placeholders for later phases:** `src/crinkl/` (the matching library), `api/` and `evals/` exist but hold no code yet.
- **Runs on free tiers today.** The planned R2 photo storage may later cost cents a month.

## Security and privacy

- **Tenant isolation in the database:** every table has Row-Level Security. Policies check firm membership through the signed-in user and require a session that passed MFA ([ADR 0002](docs/decisions/0002-row-level-security.md), [ADR 0015](docs/decisions/0015-pilot-stack.md)).
- **Locked records:** a confirmed receipt and its photo can't be changed or deleted. An append-only audit log records changes and never holds receipt text or amounts.
- **Photos never leave the device raw:** they're processed in the browser and re-encoded, which strips EXIF and GPS. Only the processed JPEG is uploaded, to a private bucket.
- **No outside processors:** no receipt data goes anywhere beyond Supabase and Cloudflare, and never to an LLM ([ADR 0012](docs/decisions/0012-extraction-data-policy.md)). OCR runs on the device.
- **Strict Content Security Policy:** no CDNs, analytics, third-party web fonts or third-party scripts ([`web/public/_headers`](web/public/_headers)).
- **Card numbers:** the card fields store only the last 4 digits.
- **Keys:** only the publishable key is in the app. The service-role key and the database password never go to the app, the repo or AI agents.
- **Known limits:**
  - The pilot has no application-level encryption. It relies on Supabase's encryption at rest, RLS and a private bucket, and the operator can read the data.
  - Per-business encryption ([ADR 0005](docs/decisions/0005-envelope-encryption.md)) is revisited before the MVP.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Testing and CI

Test counts as of 2026-12-08 (`main` at `926d1a0`):

| Suite | What it covers | Count | Runs in |
|---|---|---|---|
| Vitest | web unit and component tests | 509 tests in 25 files | CI |
| Playwright | end-to-end, against a mocked Supabase, in Chromium, WebKit and an iPhone profile | 135 test cases (45 specs × 3 projects); some run in one browser only | CI |
| pgTAP | RLS, grants, storage policies, triggers: member, cross-firm, non-MFA and anonymous access | 393 assertions in 11 files | locally (not yet in CI) |
| node:test | keep-alive Worker | 16 tests | CI |
| pytest | the agent-lane tooling (141) and a library placeholder (1) | 142 tests | CI |

These checks are required on `main`:

| Check | What it does |
|---|---|
| `checks` | ruff, `mypy --strict`, pytest |
| `web` | typecheck, ESLint, Vitest, build, Playwright, in a pinned Playwright container |
| `workers` | the Worker tests |
| `data-files` | blocks images, PDFs, statements, spreadsheets and archives outside the synthetic data folder |
| `gitleaks` | scans the full history for secrets |
| `lane-scope` | keeps agent PRs inside their lane (below) |

Also:
- Pull requests need code-owner review.
- GitHub Actions are pinned to commit SHAs.
- Dependabot version updates wait 14 days after a release, and CodeQL runs.
- Tests use synthetic data only.

## How it's built: scoped AI agent lanes

Most code is written by AI coding agents (Claude Code), working inside enforced boundaries ([ADR 0010](docs/decisions/0010-agent-development-workflow.md)):

- **Lanes:** each agent session works in one lane, in its own git worktree, and may edit only that lane's paths. The lanes are library (`src/crinkl/`), eval (`evals/`), api (`supabase/migrations/`, `supabase/tests/`) and web (`web/`). [`lanes.toml`](lanes.toml) defines them.
- **Owner-only paths:** CI, agent config, dependency files, build config, decision records and deploy settings. Only the owner changes them, through reviewed PRs.
- **Layers of enforcement** (ADR 0010):
  1. a lane guard hook blocks out-of-lane edits during the session;
  2. on GitHub, agents push and open PRs as a separate bot account, a collaborator on this repo only, whose token can't change CI workflows; CODEOWNERS sends owner-only paths to the owner;
  3. the required `lane-scope` CI check rejects a bot PR that leaves its lane;
  4. agents never merge: the owner reviews and merges every PR.
- **Specs first:** changes start from a task spec in [`docs/tasks/`](docs/tasks/) with a verification list, and is checked by read-only reviewer agents before the PR.
- **The project's memory lives in the repo:** [STATUS](docs/STATUS.md), a daily [journal](docs/journal/), and the decision records, rather than in any chat.

## Key decisions

| ADR | Decision |
|---|---|
| [0002](docs/decisions/0002-row-level-security.md) | Postgres Row-Level Security for tenant isolation |
| [0009](docs/decisions/0009-license-and-public-repo.md) | AGPL-3.0 and a public repository |
| [0010](docs/decisions/0010-agent-development-workflow.md) | Agent workflow: lanes, a bot identity, merges by a person only |
| [0011](docs/decisions/0011-matching-engine.md) | Matching engine: record linkage with global assignment |
| [0012](docs/decisions/0012-extraction-data-policy.md) | No receipt data to third-party LLMs |
| [0014](docs/decisions/0014-v0-1-card-and-cash.md) | v0.1 matches card and cash; checks, invoices and refunds in v0.2 |
| [0015](docs/decisions/0015-pilot-stack.md) | Pilot stack: Vite SPA on Cloudflare Pages, Supabase with MFA and RLS, in-browser photo processing and OCR |
| [0016](docs/decisions/0016-browser-ocr-paddleocr.md) | Browser OCR with PaddleOCR (PP-OCRv5 mobile on onnxruntime-web) |
| [0017](docs/decisions/0017-browser-heic-decoder.md) | Browser HEIC decoding with libheif-js |
| [0018](docs/decisions/0018-record-retention-backups-archive.md) | Record retention, backups and a firm-owned yearly archive |
| 0020 (proposed, [PR #50](https://github.com/aayush24rai/crinkl/pull/50)) | Receipt photos in a private R2 bucket behind an authenticated photo service |

All records are in [`docs/decisions/`](docs/decisions/).

## Run it locally

**Web app with no backend.** You need Node 24 or later. The unit and end-to-end tests mock Supabase, and the end-to-end tests need the same placeholder settings CI uses:

```sh
cd web
npm ci                                   # install scripts are off (web/.npmrc)
npm run typecheck && npm run lint && npm test && npm run build
npx playwright install chromium webkit   # once
VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npm run test:e2e
```

**Full local stack.** You need Docker, with the `docker` command on your PATH.

1. From the repo root, after `npm ci` in `web/`, start the stack and run the database tests:

   ```sh
   web/node_modules/.bin/supabase start      # local Supabase in Docker
   web/node_modules/.bin/supabase db reset   # apply supabase/migrations
   web/node_modules/.bin/supabase test db    # run the pgTAP tests
   ```

   Stop it later with `web/node_modules/.bin/supabase stop`.

2. Put the API URL and the publishable (anon) key that `supabase start` prints into `web/.env.local`, as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Then run `npm run dev` in `web/`.
3. Sign-up is off. Create a user in the local Supabase Studio. The first login enrolls TOTP and then asks for a new password.
4. Add the user to a firm with SQL, using the `firms` and `firm_members` tables. The [runbook](docs/runbook.md#adding-staff) has a hosted version of these steps.

**Python tooling.** You need [uv](https://docs.astral.sh/uv/):

```sh
uv sync
uv run pre-commit install
uv run pytest
```

## License

[AGPL-3.0](LICENSE). See [ADR 0009](docs/decisions/0009-license-and-public-repo.md).
