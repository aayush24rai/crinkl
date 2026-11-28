# 0008. Firms with many client businesses, staff-only logins, MFA

- Status: Accepted
- Date: 2026-11-27
- Decider: Aayush Rai
- Supersedes: [0006](0006-single-business-tenancy.md)

## Context
Crinkl's users are small accounting and tax firms. Each firm prepares taxes for many small-business clients (food trucks, flooring and roofing contractors, and so on). ADR 0006 assumed one business per account, which would force a firm with 40 clients into 40 logins.

The FTC Safeguards Rule requires tax and accounting firms to protect customer information with encryption, multi-factor authentication, activity logging, and oversight of service providers. Crinkl is one of those service providers.

ADR 0006 kept `business_id` as the tenancy key everywhere, so an organization layer can sit above it without changing RLS policies.

## Options considered
1. **One business per account** (ADR 0006): simplest, but unusable for firms.
2. **Firm → many client businesses, staff-only logins:** one login per staff member; a little more data model and one more check per request.
3. **Firm → clients, plus client logins or upload links:** clients could upload their own documents, at the cost of more auth surface and more ways to make mistakes.

## Decision
Option 2.
- A **firm** owns many **client businesses**. Firm **staff** are the only users in v0.1. Clients don't log in.
- Staff log in once and pick a client. After authentication, the API checks that the user's firm owns that client, then sets `app.business_id` for the transaction exactly as in ADR 0002.
- RLS stays keyed on `business_id` on every tenant-owned table. The firm membership check sits in front of it.
- **MFA is required for all staff** from v0.1.
- Every data access is recorded in the audit log (ADR 0005).

## Consequences
- The RLS isolation test grows: Firm A's staff can't reach Firm B's clients, and one client's data never shows up under another client.
- Firm-wide views (the dashboard's "needs attention" list spans every client) don't fit "one `business_id` per request." Phase 5 must choose between looping over the firm's clients and adding a firm-level RLS setting. Recorded as an open question.
- Staff roles (for example owner vs staff) and the MFA method are not decided here.
- Client upload links can be added later as a separate decision.
