# UI redesign brief: app shell, design tokens, Coming soon, Spanish

Owner-approved 2026-12-08. Source for the web lane task spec. Mockups: `mockups/*.png` (what it should look like) and `mockups/*.html` (exact colors, sizes and spacing). The screenshots use a fallback font; the real font is Plus Jakarta Sans.

## Goal

Crinkl should look like a finished app before Release 2 starts, so the MVP features drop into ready slots. Everything that works today keeps working. Everything not built yet appears in the navigation, labelled **Coming soon**.

## Owner decisions

- **Layout:** a left sidebar, like QuickBooks, because firm staff already know it. Our own branding.
- **Feel:** modern and friendly, like a consumer app. Light mode only.
- **Color:** Fresh mint, modernized with a near-black ink and a bright mint for decoration.
- **Coming soon:** every section not built yet is shown and labelled.
- **Spanish:** an English / Español switch. Many of the firm's staff speak only Spanish. A native speaker on the firm's staff will review every Spanish string later, so Spanish ships marked as a draft.

## Design tokens

Use CSS custom properties in one tokens file. No hard-coded colors in components.

| Token | Value | Use |
|---|---|---|
| ink | #0F1F1A | main text, the dark "To review" card, the logo tile |
| text-2 | #33463F | secondary text, nav text |
| muted | #4F605A | helper text (passes 4.5:1 on white and on bg) |
| muted-2 | #5B6B65 | the lightest text allowed, on white only |
| bg | #F6F9F7 | page background |
| surface | #FFFFFF | cards, sidebar, top bar |
| subtle | #F1F5F3 | search field, photo placeholders |
| border | #E3ECE7 | card and control borders |
| border-input | #D3E0DA | text input borders |
| divider | #EEF2F0 | rows inside cards |
| primary | #057A55 | primary buttons, links, focus ring (white text passes 5.3:1) |
| primary-strong | #03543F | hover, and text on tint |
| tint | #E7F8EF | active nav item, soft buttons, the Coming soon card |
| mint | #3DDC97 | decoration only: progress bars, icons on ink. Never text on white |
| mint-on-ink | #A7F3D0 | small text on the ink card |
| warn | #F59E0B | dots and borders only |
| warn-text / warn-bg | #92400E on #FEF3C7 | "Needs review" pill |
| warn-row | #FFFBEB | a table row that needs review; a field the OCR is unsure about |

- **Radius:** 10 (small buttons), 12 (controls), 14–16 (big buttons, list items), 20 (cards), 24 (hero), 999 (pills).
- **Type:** Plus Jakarta Sans 400–800, **self-hosted** (OFL license; no request to Google). Page title 28–32/800 with -0.03em tracking; card title 17/700; body 14–15; small 12–13; nav 14/600; the "Soon" label 10/700 uppercase.
- **Shadow:** the primary "Add receipts" button only: `0 8px 20px rgba(5,122,85,.22)`.
- **Focus:** a visible 2px primary ring with a 2px offset on every interactive element.
- **Touch targets:** at least 44px.

## Layout

- **Desktop (≥1024px):** a 248px white sidebar, then a top bar plus content (max width 1160px, 32px padding).
  - Sidebar from top: logo; the "+ Add receipts" button (primary); Home, Clients, Receipts, Statements (Soon), Reconcile (Soon), Reports (Soon), Exports. At the bottom: Settings, Help & licenses.
  - Top bar: search, a client switcher ("All clients" or the current client), help, and the account menu (initials). The account menu holds Language and Sign out.
- **Phone and tablet (<1024px):** no sidebar. A bottom tab bar: Home, Clients, a raised center **Add** button, Receipts, More. More holds Statements, Reconcile, Reports, Exports, Settings, Help.
- **Client workspace:** a header (initials tile, name, a one-line summary, Export and Add receipts buttons), then tabs: Overview, Receipts, Add receipts, Statements (Soon), Reconcile (Soon), Exports.

## What works and what is Coming soon

No new database tables or migrations in this work. If a screen needs data that today's queries and RLS don't give, that part is Coming soon.

| Area | State |
|---|---|
| Home | **New dashboard built from existing data:** a "Needs attention" list (drafts / receipts to review), counts (to review, added this month, active clients), recent receipts. The statement-matching card is Coming soon. |
| Clients, client workspace | Built: today's client list and receipts list, restyled. Overview tab: Coming soon unless it's a simple summary of existing data. |
| Receipts (all clients) | Built if the existing queries allow it, else Coming soon. |
| Add receipts + review | Built: today's flow, restyled as in the mockup (batch list on the left, photo plus "Check what we read" on the right; a field the OCR is unsure about is shown in warn colors). The behavior doesn't change: on-device OCR, HEIC, EXIF stripping, the crop, the "whole receipt and every number readable" checkbox, the edit-conflict check. |
| Exports | Built: CSV and the yearly archive. Reports: Coming soon. |
| Statements, Reconcile, Reports | Coming soon pages. |
| Search (top bar) | Wired to existing search if there is one, else a disabled field with a "Coming soon" tooltip. |
| Settings | Language works. Account and MFA: whatever exists today. Firm and staff management: Coming soon. |
| Help & licenses | Today's licenses page, restyled. |

**Coming soon pattern:** a "Soon" pill in the nav and tabs. A page template with the title, a one-paragraph promise, three numbered steps, an "In the meantime" link to something that works, and "Works best on a computer" for Statements and Reconcile. Coming soon pages make no network calls. The mockup's Statements page is the model.

## Spanish (English / Español)

- **No new dependency.** Use a small in-house module, e.g. `web/src/i18n/` with `en.ts`, `es.ts`, a provider, and `t(key, vars)`. Keys are typed from `en.ts`; `es.ts` must have exactly the same keys (a TypeScript check plus a unit test).
- **Every UI string goes through `t()`**, on old screens and new ones: auth and MFA screens, errors, empty states, aria-labels and Coming soon copy.
- **Formatting:** dates, money and numbers via `Intl` with `en-US` or `es-US`.
- **The switch:** in Settings → Language and in the account menu. Saved per device in `localStorage` (key `crinkl.lang`). The first visit follows the browser language (any `es*` → Spanish, else English). Sets `<html lang>`.
- **Spanish style:** neutral Latin American Spanish that reads naturally to Mexican speakers, formal "usted", short labels. Keep the brand name "Crinkl" as is. The top of `es.ts` says: DRAFT, pending review by a native speaker.
- **Not translated:** data people typed or the OCR read (vendor and client names, notes); CSV and archive column headers (they stay English so imports into tax software don't break); Supabase auth emails (a follow-up).
- **Follow-ups (not this work):** save the language per user in the database; a review sheet (key, English, Spanish, OK?, suggestion) for the native-speaker review; Spanish auth emails.

## Rules for this work

- No behavior change in existing flows. Existing unit and Playwright tests stay green; update selectors only where the text changed, and prefer roles.
- New tests: the language switch works and persists across reload; `es` has every `en` key; Coming soon pages render with no network calls; the bottom tab bar shows at phone width and the sidebar on desktop.
- Owner-only files stay untouched: `web/package.json`, the lockfile, the vite, vitest, playwright and eslint configs, and `web/public/_headers`. If the self-hosted font needs a CSP change, or anything needs a new package, stop and write it as an owner question.
- The font's OFL license goes in the licenses list (note it for the owner if the list is generated).
- Synthetic data only, in tests, fixtures, screenshots and docs. Card digits only 1234, 0000 or 9999. Never the firm's name or email.
- **Split into two PRs:**
  1. Tokens, font, the app shell (sidebar, top bar, bottom tabs, More), the Coming soon pattern and pages, the i18n module and switch, with English and Spanish for every string the shell adds.
  2. Restyle the existing screens (Home dashboard, clients, client workspace, receipts, add and review, exports, settings, licenses, sign-in and MFA), moving all their strings into `en` and `es`.
