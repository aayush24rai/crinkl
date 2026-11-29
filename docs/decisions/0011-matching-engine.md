# 0011. Matching engine: record linkage with global assignment

- Status: Accepted
- Date: 2026-11-27
- Decider: Aayush Rai

## Context
Matching bank lines to documents across every payment method is Crinkl's core technical bet and a known weak spot in existing tools. Each method leaves different evidence:

| Method | Bank statement shows | Paper shows | Strongest signal | Hard part |
|---|---|---|---|---|
| Card | Processor-prefixed name ("SQ *JOES TACOS"), posted 1–5 days later | Vendor, total, maybe last-4 | Amount + date + last-4 | Tips change the amount; prefixes hide the vendor |
| Check | "CHECK 1043" and an amount, no payee | Check stub or carbon: number, payee | Check number | Clears weeks later; one check can pay several invoices |
| ACH / Zelle / transfer | Payee name or reference | Invoice or nothing | Amount + payee | Person-named payees conflict with name redaction |
| Cash | Nothing for the purchase; an ATM withdrawal days earlier | Often handwritten | None directly | Needs reasoning over a cash pool |
| Invoice paid later | One or more payments, possibly partial | Invoice with terms | Amounts that sum to the total + invoice number | One invoice, several payments |
| Refund / return | Negative amount | Return slip | Amount + vendor + original charge | Must pair with the original charge |

The original Phase 4 plan scored each receipt with hand-written rules and matched greedily.

## Options considered
1. **Greedy rule scoring, one receipt at a time:** simple, but an early receipt can claim a bank line that fits a later one better, and hand-tuned weights can't be measured or justified.
2. **LLM decides the matches:** flexible, but expensive, hard to verify, and conflicts with ADR 0012's data policy.
3. **Record linkage with global assignment** (this decision): established statistical methods with explainable output.

## Decision
Option 3, as a pipeline in `src/crinkl/`:
1. **Normalize** every bank line and document into one schema: strip processor prefixes, extract check numbers, last-4, and payment method.
2. **Generate candidates** with date windows that depend on payment method: days for cards, up to about two months for checks, invoice terms for invoices. A check-number match goes straight to the top.
3. **Score evidence** (amount with tip tolerance, date, vendor similarity, last-4, check number) using record-linkage weights (Fellegi–Sunter style) **learned from labeled eval data**, not hand-tuned.
4. **Assign globally:** solve all matches as one assignment problem. One-to-many cases (one check paying several invoices) use a bounded search for combinations that sum to the right amount within the date window.
5. **Reconcile cash:** ATM withdrawals fill a cash pool and cash receipts draw it down over time. Flag months where documented cash spending exceeds withdrawals.
6. **Calibrate confidence** so a stated probability matches observed accuracy. Confidence decides auto-match, review, or unmatched.
7. **Learn from corrections:** reviewer-confirmed vendor aliases ("WAL-MART #4421" is Walmart) are stored per client business only, never shared across clients.
8. **Explain every match** by listing its evidence.

**Build order in v0.1:** card → check → cash → invoices and refunds. Each type is done only when its eval cases pass. v0.1 is done when all four pass.

## Consequences
- The eval set must include labeled matches for every payment type, including one-to-many matches, refunds, ATM withdrawals, and handwritten documents. Metrics are reported per payment type.
- The eval reports calibration (stated confidence vs observed accuracy), not just precision and recall.
- Learned vendor aliases contain vendor names, so they are encrypted with the client's data key (ADR 0005).
- Matching runs in application code after decrypting one business's data, consistent with ADRs 0005 and 0007.
- The individual techniques are not new. The contribution is applying them to messy multi-method small-business payments and publishing measured results.
- The v0.2 LLM agent for ambiguous matches only ever sees what this engine marks ambiguous, and must beat the engine on the eval to be kept.

## Notes
- 2026-11-28: [ADR 0014](0014-v0-1-card-and-cash.md) narrows v0.1 to card and cash; check, invoice and refund matching move to v0.2. The engine design above is unchanged.
