# 0014. v0.1 matches card and cash only; checks, invoices and refunds move to v0.2

- Status: Accepted
- Amends: 0011 (build order only)
- Date: 2026-11-28
- Decider: Aayush Rai

## Context
ADR 0011 planned all four payment types for v0.1, built card → check → cash → invoices and refunds. The brief listed that as a scope risk, because it adds the most matching complexity.

The firm has since described how it works:
- Most matching is store receipts against bank statements.
- Statements arrive as PDFs.
- Receipts arrive as original paper in a box covering months. Staff will photograph them with phones.
- Results are kept for records and entered into QuickBooks.

Checks clearing weeks later, one check paying several invoices, invoices paid in parts, and refund pairing are the hardest matching cases, and they aren't the firm's common case.

## Options considered
1. **Keep all four types in v0.1:** full coverage, but the hardest cases (one-to-many, long check windows, refund pairing) delay v0.1 and aren't what the firm does most.
2. **Card only:** fastest, but leaves out cash-heavy clients such as food trucks.
3. **Card and cash** (this decision): covers store receipts paid either way, which is the firm's main case.

## Decision
Option 3.
- **v0.1 build order:** card → cash. Each type is done when its eval cases pass. v0.1 is done when both pass.
- **v0.2:** check matching (including one check paying several invoices), then invoices paid in parts and refund pairing.
- **The engine design in [ADR 0011](0011-matching-engine.md) is unchanged:** normalize, candidates, learned weights, global assignment, cash pool, calibration, per-client learning, explanations.
- **In v0.1, check, transfer and refund bank lines** are still recognized and labeled by the normalizer, and reported as unmatched with their payment type, under their own status rather than "missing receipt", so staff aren't sent to chase receipts for them. No matching is attempted for them. Uploaded check stubs, invoices and refund slips are archived but left unmatched.

## Consequences
- The eval set is weighted toward store receipts, faded thermal paper and phone-photo conditions. Per-type metrics for checks, invoices and refunds become v0.2 gates.
- The PDF statement parser is built before the CSV parser.
- The v0.1 upload flow supports bulk photo upload, because staff photograph a box of receipts at a time.
- A firm with many checks will see them as unmatched in v0.1.
- Revisit if the firm's mix turns out to be check- or invoice-heavy.
