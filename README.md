# Crinkl

**Turn every client's receipt shoebox into reconciled books.**

Crinkl is a free, open-source tool for small accounting and tax firms. Staff photograph each client's receipts and upload the client's bank statements. Crinkl matches every bank line to its receipt, starting with card and cash purchases (checks, invoices, and refunds come in v0.2), then shows what matched, which charges are missing a receipt (so you know who to call), and the few items a person should check.

> Status: **pre-alpha**, Phase 0 (foundations). Nothing runs yet.

## How it works (planned v0.1)

1. **Pick a client** from the firm dashboard.
2. **Upload a statement:** PDF from online banking (CSV also accepted).
3. **Upload receipt photos:** bulk-upload receipt photos taken with a phone, one receipt per photo.
4. **Extraction:** images are cleaned up, OCR'd, and parsed by rules. Handwritten receipts go to a quick manual-entry queue.
5. **Matching:** every bank line and document is matched together, with date windows that depend on how it was paid. Tips, card-processor prefixes ("SQ *"), and cash bought with ATM withdrawals are handled. Check numbers, invoices paid in parts, and refunds come in v0.2. Every match shows its evidence.
6. **Review:** anything uncertain lands in a review queue. Corrections teach Crinkl that client's vendor names.
7. **Export:** CSV of matched / missing receipt / needs review / unmatched, plus cash flags.
8. **Archive:** every receipt and statement is kept encrypted and searchable, and a full year downloads as an "audit pack" (original photos in folders + a CSV index).

## Why it exists

Many small businesses still run on paper, cash, and handwritten receipts. At tax time, someone at their accounting firm sits with a bank statement and a pile of paper and matches them by hand. Existing tools charge per client, expect the client to install an app or already use accounting software, and struggle with handwriting, checks, and cash. Crinkl is built for the firm doing the work.

## Design principles

- **Rules and statistics first, LLM where they run out.** Cheaper, testable, explainable.
- **Measured, not guessed.** Every extraction and matching change is scored against a labeled eval set in CI, with accuracy reported per payment type.
- **Financial data is treated like financial data.** Tenant isolation enforced by the database, app-level encryption, MFA, and no client data sent to third-party AI models in v0.1.
- **Free to run.** Built entirely on free tiers.
- **Built with AI agents, under enforced guardrails.** See [ADR 0010](docs/decisions/0010-agent-development-workflow.md).

The project brief is in [`docs/brief.md`](docs/brief.md). Architecture decisions live in [`docs/decisions/`](docs/decisions/). The phased plan is in [`docs/roadmap.md`](docs/roadmap.md).

## Repo layout

```
src/crinkl/   core library: statements, receipts, matching (no web code)
api/          FastAPI backend + job worker
web/          React frontend (firm dashboard)
evals/        labeled datasets + eval harness
docs/         brief, roadmap, and architecture decision records
```

## Security

See [`SECURITY.md`](SECURITY.md) to report a vulnerability. The full security model will be documented here before launch, including what the operator can and cannot access.

## License

[AGPL-3.0](LICENSE). See [ADR 0009](docs/decisions/0009-license-and-public-repo.md).
