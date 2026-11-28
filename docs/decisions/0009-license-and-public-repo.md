# 0009. AGPL-3.0 license and a public repository

- Status: Accepted
- Date: 2026-11-27
- Decider: Aayush Rai

## Context
Crinkl handles regulated financial data, so the first concern was whether public code exposes client data. It doesn't: by Kerckhoffs's principle, a system should stay secure even when everything except its keys is public. Crinkl's protections (RLS, per-business keys, a master key held only in hosting secrets) all hold when the code is readable. Client data actually leaks through committed secrets, misconfigured access, and bugs.

A public repo also matters for two other reasons. Hiring managers can read the work. And firms, which must vet service providers under the Safeguards Rule, can inspect how Crinkl handles their data.

Without a license, code is legally all-rights-reserved, so the README's "open-source" claim needs an actual license.

## Options considered
1. **Private repo:** hides bugs from attackers a little, but hides the work from reviewers and firms, which defeats the portfolio goal.
2. **Public, MIT or Apache-2.0:** maximum reuse, but anyone can host a closed, modified copy.
3. **Public, AGPL-3.0:** anyone who runs a modified version as a hosted service must publish their changes. As sole copyright holder, the owner keeps the option of offering other terms later.

## Decision
Public repo under **AGPL-3.0**, made public now while the history holds no secrets, with these protections:
- GitHub secret scanning with push protection, plus gitleaks in pre-commit and CI.
- Dependabot, dependency review on PRs, and CodeQL.
- `SECURITY.md` asking people to report vulnerabilities privately through GitHub.
- Commits use the GitHub noreply email. The existing commits are rewritten before going public.

## Consequences
- Every security claim in the README must be true and checkable, because anyone can read the code.
- A committed secret is permanent in git history. Any leaked key must be rotated, not just deleted.
- Some companies avoid AGPL code. That's acceptable for this project's goals.

## Notes

**2026-11-27:** The repo was already public before the commit rewrite, so the original commits showed a personal email from the first push. All three existing commits were rewritten to the GitHub noreply address and force-pushed once, by the owner. Copies made before the rewrite can't be recalled. GitHub is now set to keep the email private and to block any push that exposes it.
