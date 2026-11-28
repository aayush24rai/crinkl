# 0012. Extraction: manual entry for handwriting, LLM evaluated on synthetic data only

- Status: Accepted
- Date: 2026-11-27
- Decider: Aayush Rai
- Supersedes: [0004](0004-llm-data-policy.md)

## Context
ADR 0004 allowed redacted OCR text to go to a free-tier LLM for businesses that opted in. Two things changed:

- **The users are accounting firms.** Under the FTC Safeguards Rule they must protect customer information and oversee their service providers. Free-tier LLM APIs generally let the provider use inputs, including human review, which a firm will find hard to justify for client records.
- **Handwritten receipts are common** for clients like food trucks. ADR 0004's routing assumed bad OCR means a bad photo, so the user retakes it. A handwritten receipt can be a perfect photo that standard OCR still can't read, so a retake doesn't help.

## Options considered
For handwriting:
1. **Manual-entry queue:** reliable, no new dependencies, more human work.
2. **Local handwriting OCR model:** keeps data in-house, but too heavy for a free server.
3. **Vision LLM, opt-in per client:** best accuracy, but sends client images to a third party.

For the LLM path:
1. **Keep ADR 0004** (opt-in, redacted text, free tier): hard for firms to accept.
2. **No LLM in v0.1:** safest, but loses the measured AI engineering work.
3. **Build and evaluate the LLM path, off for client data:** full engineering work on synthetic and own receipts; no client data leaves the system.

## Decision
- **Handwritten receipts** are detected and sent to a **manual-entry queue** in the review flow.
- **The LLM extraction path is built and evaluated in full** (redaction, structured output, failure routing, measured lift over rules alone), using **only synthetic receipts and the developer's own receipts**.
- **The LLM path is switched off for client data in v0.1.** No client data (images or text, redacted or not) goes to any third-party LLM.
- From ADR 0004, still in force: preprocess every image first; route by failure type (good OCR with a bad parse vs bad OCR); bad OCR leads to a retake prompt, then the review queue.

## Consequences
- The eval reports the share of handwritten receipts, the rules-only vs rules+LLM lift on parse failures, and LLM cost and latency.
- If handwriting is a large share, manual entry becomes the bottleneck. That measurement drives the next decision.
- Enabling the LLM for client data needs a new record naming a provider whose data terms a firm could accept.
- Redacting personal names conflicts with vendors named after people and with person-named payees. These become eval cases before redaction rules are final.
