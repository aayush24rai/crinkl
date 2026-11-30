# 0001. Postgres as the primary database

- Status: Accepted
- Date: 2026-11-05
- Decider: Aayush Rai

## Context
The core data is relational: business → statements → transactions ↔ matches ↔ receipts. We need joins, multi-row transactions (a match and both status updates succeed or fail together), constraints, and database-enforced tenant isolation. Must run on a free tier.

## Options considered
1. **Postgres** — relational, transactional, Row-Level Security, `JSONB` for raw extraction output, can also host the job queue. Free tier on Neon.
2. **MongoDB (document store)** — flexible schema, but the data is highly relational, no direct RLS equivalent, cross-document consistency is awkward.
3. **Elasticsearch/OpenSearch** — a search engine, not a source of truth. Useful later as a secondary index fed from Postgres.

## Decision
Postgres (Neon free tier) as the single source of truth.

## Consequences
- One database for data, tenancy enforcement, and the job queue.
- Schema migrations required from day one.
- Revisit search if receipt search becomes a real need and Postgres full-text search can't keep up — add a search index then, fed from Postgres.

## Notes

**2026-11-27:** ADR 0005 encrypts OCR text and vendor names, so Postgres full-text search cannot run on them. Search is handled by ADR 0007 (decrypt-then-filter). Do not add full-text search on encrypted fields.

**2026-11-29:** The pilot runs on Supabase's managed Postgres (free plan), not Neon ([ADR 0015](0015-pilot-stack.md)). Postgres stays the single source of truth. The MVP's database host is revisited with the MVP backend before Phase 5.
