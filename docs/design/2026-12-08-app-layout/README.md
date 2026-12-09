# App layout mockups (2026-12-08)

Reference for the UI redesign: [ui-brief.md](ui-brief.md), owner-approved 2026-12-08. The web lane's spec for PR 1 is [docs/tasks/2026-12-08-web-app-shell.md](../../tasks/2026-12-08-web-app-shell.md).

The signed-out landing page has its own brief, [landing-brief.md](landing-brief.md) (owner-approved 2026-12-08), and spec, [docs/tasks/2026-12-08-web-landing.md](../../tasks/2026-12-08-web-landing.md). Where the spec differs from the brief, the spec wins: the contact link, the Spanish and "history" copy changes, and keeping the mockup's "your firm" wording.

| File | Shows |
|---|---|
| `Main.html` | Desktop home: sidebar, top bar, the "To review" card, Needs attention, the Coming soon matching card, recent receipts |
| `Statements.html` | Desktop Coming soon page, the model for the pattern |
| `ClientReceipts.html` | Desktop client workspace: header, tabs, the receipts table with "Needs review" rows |
| `AddReceipts.html` | Desktop add and review: the batch list, the photo, "Check what we read" with a field the OCR is unsure about |
| `PhoneHome.html` | Phone home with the bottom tab bar and the raised Add button |
| `PhoneAdd.html` | Phone add receipts: camera frame, Take photo, Choose from library |
| `Landing.html` | Signed-out landing page at `/`: top bar with section links, language switch and Sign in; hero with the drawn phone and review card; How it works; For tax firms; Privacy and security; Coming soon matching; footer. Its two "Get in touch" links point to the project's GitHub page (owner decision 2026-12-08; the original used an email address, which stays out of this public repo). |

**What's in each mockup:**
- The `.html` files hold the exact colors, sizes and spacing.
- All names, amounts, initials and card digits in them are invented.

**What's left out, and why:**
- **No PNG screenshots.** The brief mentions `mockups/*.png`, but the data-file rule (pre-commit and the CI `data-files` check, ADR 0010) blocks images outside `evals/data/synthetic/`, so only the `.html` files are committed. To see a mockup, open its file in a browser or render it locally with Playwright. Don't commit any screenshot.
- **They aren't app code.** Each file links Plus Jakarta Sans from Google Fonts. Opening one in a browser therefore makes a request to Google, unless outside requests are blocked; without the font, the browser shows a fallback, like the original screenshots. The app must never do this: it self-hosts the font (see the spec). Never copy the `<link>` line or other markup from these files into `web/`.
