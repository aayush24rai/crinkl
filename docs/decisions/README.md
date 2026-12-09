# Architecture Decision Records

One file per decision. Never edit an accepted record's decision — supersede it with a new record and link both ways.

Dated notes may be appended to an accepted record under a `## Notes` heading to clarify it or point to related records. A note never changes the decision.

A record that sets an earlier decision aside for a limited stage only (for example the pilot) says so in a `Departs from (<stage> only): NNNN` header line. The earlier record stays accepted for later stages and gets a dated note pointing to the new one.

| # | Decision | Status |
|---|---|---|
| [0001](0001-postgres-primary-database.md) | Postgres as the primary database | Accepted |
| [0002](0002-row-level-security.md) | Tenant isolation with Postgres Row-Level Security | Accepted |
| [0003](0003-postgres-job-queue.md) | Postgres-backed job queue, no Redis | Accepted |
| [0004](0004-llm-data-policy.md) | LLM sees redacted OCR text only, routed by failure type | Superseded by 0012 |
| [0005](0005-envelope-encryption.md) | App-level envelope encryption with per-business keys | Accepted |
| [0006](0006-single-business-tenancy.md) | One business per account for v0.1 | Superseded by 0008 |
| [0007](0007-receipt-archive.md) | Receipt and statement archive | Accepted |
| [0008](0008-firm-client-tenancy.md) | Firms with many client businesses, staff-only logins, MFA | Accepted |
| [0009](0009-license-and-public-repo.md) | AGPL-3.0 license and a public repository | Accepted |
| [0010](0010-agent-development-workflow.md) | Agent development workflow: lanes, bot identity, human-only merges | Accepted |
| [0011](0011-matching-engine.md) | Matching engine: record linkage with global assignment | Accepted |
| [0012](0012-extraction-data-policy.md) | Extraction: manual entry for handwriting, LLM evaluated on synthetic data only | Accepted |
| [0014](0014-v0-1-card-and-cash.md) | v0.1 matches card and cash only; checks, invoices and refunds in v0.2 | Accepted |
| [0015](0015-pilot-stack.md) | Pilot stack: Vite SPA on Cloudflare Pages, Supabase with MFA and RLS, browser photo processing and OCR | Accepted (OCR engine: see 0016; backups: see 0018) |
| [0016](0016-browser-ocr-paddleocr.md) | Browser OCR with PaddleOCR (PP-OCRv5 mobile on onnxruntime-web) | Accepted |
| [0017](0017-browser-heic-decoder.md) | Browser HEIC decoding with libheif-js in a same-origin worker | Accepted |
| [0018](0018-record-retention-backups-archive.md) | Record retention, backups to R2 by Worker cron, and a firm-owned yearly archive | Accepted |
| [0020](0020-receipt-photos-r2.md) | Receipt photos in a private R2 bucket behind an authenticated photo service | Proposed |

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Supersedes: NNNN (only if it replaces an earlier record)
- Date: YYYY-MM-DD
- Decider: Aayush Rai

## Context
What problem, what constraints.

## Options considered
1. Option — pros / cons
2. Option — pros / cons

## Decision
What we chose.

## Consequences
What gets easier, what gets harder, when we'd revisit.
```
