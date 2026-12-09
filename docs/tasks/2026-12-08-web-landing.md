# Task: signed-out landing page at `/` (web lane)

**Date:** 2026-12-08
**Status:** draft (owner). It counts as approved once the owner PR that adds it is merged. The brief and the copy decisions were approved by the owner on 2026-12-08.
**Lane:** web (`web/src/`, `web/e2e/`, `web/index.html`). Start it with `tools/lane-session.sh web landing`.
**Risk:** medium. It changes what `/` renders, right next to the auth guards. It touches no RLS, no storage and no data, and it's easy to revert.

## Goal
A visitor who isn't signed in and opens the app's root sees a public landing page: what Crinkl is, how it works, privacy, what's coming, and a Sign in button. It's the project's public face, and the README will point people to it.

Signed-in users and every other route behave exactly as today. The page makes no network requests of its own.

Done means that `/`, signed out, matches [`Landing.html`](../design/2026-12-08-app-layout/Landing.html) at 1440 px wide and reflows cleanly at 390 px, in English and Spanish, with the copy changes below.

## Context
- **Brief:** [`landing-brief.md`](../design/2026-12-08-app-layout/landing-brief.md) (owner-approved 2026-12-08). This spec wins where they differ (D3, D4).
- **Mockup:** [`Landing.html`](../design/2026-12-08-app-layout/Landing.html). It has the exact colors, spacing and copy. It links Google Fonts, so never copy its markup or its font `<link>` into `web/`. The design system is [`ui-brief.md`](../design/2026-12-08-app-layout/ui-brief.md).
- **Routes today** (`web/src/App.tsx`):
  - **Reachable signed out:** `/sign-in`, `/help` and `/licenses`. `/licenses` is lazy-loaded inside `LoadBoundary`.
  - **Every tenant route** is wrapped in `Tenant`, so `RequireState allow={['ready']}` plus `AppShell`.
  - **`/` has no route of its own.** It falls to `path="*"` → `<Navigate to="/clients">`. For a signed-out user, `RequireState` then sends them to `/sign-in` (`ROUTE_FOR`). For `error`, it shows "Something went wrong" with Try again.
- `web/src/auth/guards.tsx`: `RequireState`. While the session is `loading` it shows "Loading…"; for `ready` it navigates to `/clients`; otherwise it goes to `ROUTE_FOR[state.kind]`.
- `web/src/auth/session.tsx`: the `SessionState` kinds (`loading`, `signed-out`, `needs-enroll`, `needs-verify`, `needs-password`, `no-firm`, `ready`, `error`).
- **i18n:**
  - `web/src/i18n/`: `I18nProvider` wraps the whole app in `main.tsx`. `useT()` returns `t` and `lang`. `useSetLang()` saves the choice under `LANG_KEY` (`crinkl.lang`).
  - `en.ts` and `es.ts` hold the strings. `i18n.test.tsx` checks that `es` has exactly `en`'s keys and placeholders.
  - `web/src/shell/LanguageChoice.tsx` shows the existing radios (a fieldset). The landing page uses a pill switch instead, on the same hooks.
- **Styles:**
  - `web/src/theme/tokens.css` is the only file with color values, and it holds the self-hosted Plus Jakarta Sans.
  - `web/src/styles.css` holds the legacy styles.
  - The shell has its own CSS (`web/src/shell/shell.css`), which is the pattern to follow.
- **CSP** (`web/public/_headers`, owner-only): `style-src 'self'`; fonts and scripts only from the app's own origin; images and connections also allow the Supabase project. Navigation to another site through a link isn't limited by the CSP.
- **e2e:**
  - `web/e2e/support.ts` provides `mockSupabase`, `signIn` and `APP_ORIGIN` (`http://localhost:4173`). **`signIn` starts with `page.goto('/')`** and expects the "Sign in to Crinkl" heading, so it must change with D1 (D10).
  - The specs need `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon` (the file header; CI sets both).
  - The Playwright projects are `chromium`, `webkit` and `iphone`.
  - `web/e2e/shell.spec.ts` shows how the shell is tested, including the font check.
- `web/index.html`: `<title>Crinkl</title>`. The lane may edit it.

## Design
- **D1, route.** Add `<Route path="/" element={<Home />} />` and leave `path="*"` as it is. `Home` reads `useSession()`:
  - `loading` shows the same "Loading…" page as `RequireState`, so a signed-in user never sees the landing page flash;
  - `signed-out` renders `<LandingPage />`, outside `AppShell`;
  - any other state renders `<Navigate to="/clients" replace />`. That's exactly today's path: `ready` lands on `/clients`, the setup states go to their step through the guard, and `error` shows "Something went wrong" on `/clients`.
- **D2, files.**
  - `web/src/landing/Home.tsx`, `web/src/landing/LandingPage.tsx` and `web/src/landing/landing.css`, plus a unit test for `Home` (through `renderWith` in `web/src/test/render.tsx`).
  - `landing.*` keys in `en.ts` and `es.ts`. The Spanish is a draft, like the rest.
  - The landing page makes **no Supabase call** and imports nothing that does.
- **D3, contact (owner decision 2026-12-08).** Both "Get in touch" links go to `https://github.com/aayush24rai/crinkl`, as in the committed mockup. The change adds no contact or real email address anywhere (synthetic `@example.test` addresses in tests are fine), no form, and stores nothing. The link opens in the same tab. If you use a new tab instead, add `rel="noopener noreferrer"`.
- **D4, copy.** Keep the mockup's wording, including "For tax firms", "your clients" and "Only your firm" (owner decision 2026-12-08), except:
  - **Hero note:** "In English, with Spanish on the way. Works on phones and computers." The existing screens are still English-only until UI PR 2.
  - **"English and Spanish" card:**
    - title: "Spanish on the way";
    - text: "The menus already switch to Spanish, and the screens are being translated one by one. Each browser remembers its language, and the data stays the same in either language."
  - **"Organized by client" card:** "Each client has their own receipts, filters and exports." There's no per-client history view.
  - **"Ready exports" card (owner decision 2026-12-08):** "A spreadsheet of any client's confirmed receipts, or a full yearly archive with every photo." The CSV export has only confirmed receipts.
  - **Footer:**
    - no "Privacy" link, because there's no Privacy page yet;
    - "Licenses" goes to `/licenses`, which is reachable signed out;
    - "Sign in" goes to `/sign-in`.
  - **Top bar:**
    - the logo goes to `/`;
    - "How it works", "For tax firms" and "Privacy" scroll to `#how`, `#firms` and `#privacy` on the page;
    - "Sign in" goes to `/sign-in`.

  Every other claim in the mockup was checked against today's app and is true:
  - batch upload: `CapturePage`'s file input is `multiple`;
  - HEIC from iPhones;
  - prefill of vendor, date, total and card, with unsure fields marked;
  - per-client archive, CSV and yearly archive;
  - confirmed receipts locked and edits in the audit log;
  - OCR in the browser and no LLM (ADR 0012);
  - TOTP for every account;
  - RLS per firm;
  - EXIF and GPS stripped.

  If you find a claim that isn't true, stop and tell the owner rather than rewording it.
- **D5, the hero illustration** is HTML and CSS, as in the mockup, marked `aria-hidden="true"`. Its UI labels ("Add receipts", "Take photo", "Choose from library", "Check what we read", "Vendor", "Date", "Total", "Confirm receipt", "Saved to …") go through `t()`. The synthetic values stay as they are: "Corner Hardware", "Dec 5, 2026", "$48.20" and "Rivera Landscaping". No screenshot or image file.
- **D6, language switch:** the mockup's pill with two buttons and `aria-pressed`, on `useT()` and `useSetLang()`. Each label is shown in its own language (`lang="en"`, `lang="es"`), as `LanguageChoice` does.
- **D7, styles:** classes in `landing.css` only, with no `style` attributes. Colors come from `var(--…)` tokens. Most mockup colors already have tokens (for example `#3DDC97` is `--mint`, `#F59E0B` `--warn`, `#FFFBEB` `--warn-row`, `#C9D6D0` `--on-ink-2`): use them, and don't duplicate them. Only the two with no token yet, `#1E332C` (the drawn phone's border) and `#DDE6E1` (the drawn receipt's lines), are added to `tokens.css` with a comment. The font is the self-hosted one.
- **D8, quality.** The brief's quality rules win over the mockup's sizes:
  - one `h1`;
  - `header`, `nav aria-label`, `main` and `footer` landmarks;
  - decoration `aria-hidden`;
  - a visible focus ring;
  - **44 px minimum targets**, so the mockup's section links (about 37 px), language buttons (36 px) and logo link (34 px mark) grow to 44 px;
  - contrast as in the tokens;
  - `document.title` set from `t('landing.title')` while the page is shown;
  - a `<meta name="description">` in `web/index.html`, in English.
- **D9, no Open Graph or Twitter card tags.** They need an image file, which the data-file rule blocks in `web/public/`. The owner knows.
- **D10, the e2e sign-in helper.** `signIn` in `web/e2e/support.ts` goes to `/sign-in` instead of `/`. That's the only change allowed to existing tests: everything after its first line stays the same.

## Must not change
- Signed in (`ready`), `/` goes to `/clients`. Other session states go to their step (`/setup/authenticator`, `/verify`, `/setup/password`, `/waiting`), as today.
- Signed out, a deep link to an app page (for example `/archive` or `/clients/x/capture`) and any unknown path still end on `/sign-in`.
- `/sign-in`, `/help` and `/licenses` look and behave as today.
- The shell, every tenant page and their tests, apart from D10's one-line change to `signIn`.
- `web/public/_headers` and every owner-only file: no new dependency, no config change.
- No request to any origin other than the app's own, and no Supabase call, from the landing page.

## Out of scope
- A Privacy page, a contact form, an Open Graph image, analytics.
- Translating the existing screens (UI PR 2).
- The README, the home dashboard at `/` for signed-in users (PR 2), and any change to auth or the guards beyond the `/` route.

## Verification
Run in `web/`. The e2e commands need `VITE_SUPABASE_URL=https://pilot-e2e.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon`.

- [x] `npm run typecheck && npm run lint && npm test && npm run build` pass. The i18n parity test passes with the new `landing.*` keys in both files. Evidence (2026-12-09, local): all four pass, 26 files and 514 unit tests, `i18n.test.tsx` included.
- [x] Unit test (`Home`):
  - `loading` shows "Loading…" and not the landing page;
  - `signed-out` shows the landing `h1`;
  - `ready` navigates to `/clients`;
  - `needs-verify` ends on `/verify`;
  - `error` ends on `/clients` showing "Something went wrong".

  Evidence (2026-12-09, local): `web/src/landing/Home.test.tsx`, 5 tests pass, each checking the heading and the path.
- [x] e2e `web/e2e/landing.spec.ts`, in all three projects. Signed out:
  - `/` shows exactly one `h1`, "Every receipt, ready at tax time.";
  - Sign in (top bar, hero and footer) navigates to `/sign-in`;
  - Licenses in the footer opens `/licenses`;
  - both "Get in touch" links have `href` `https://github.com/aayush24rai/crinkl`;
  - there's no "Privacy" link in the footer;
  - the section links move to `#how`, `#firms` and `#privacy`.

  Evidence (2026-12-09, local): 11 tests × 3 projects, 33 passed.
- [x] e2e: the Español switch changes the `h1` to the Spanish text, sets `localStorage['crinkl.lang']` to `es`, and the page stays in Spanish after a reload. Evidence (2026-12-09, local): passes in all three projects.
- [x] e2e: on `/`, signed out, from navigation to `networkidle`, zero requests go to any origin other than `APP_ORIGIN`, the Supabase mock origin included. Evidence (2026-12-09, local): passes in all three projects, with zero CSP violations and no OCR worker request.
- [x] e2e: at 390 x 844, `document.documentElement.scrollWidth <= window.innerWidth`, so there's no horizontal scroll. Every link and button in the header (logo, section links, language buttons, Sign in) is at least 44 px tall. Evidence (2026-12-09, local): passes in all three projects, with all 7 header targets checked.
- [x] Edge case (e2e): signed out, `/archive` and an unknown path such as `/nope` both end on `/sign-in`. Evidence (2026-12-09, local): passes in all three projects.
- [x] Must not change (e2e): after `signIn(page)`, `/` ends on `/clients`. Every existing spec passes with only D10's change to `signIn`. Evidence (2026-12-09, local): passes. The same PR also has an owner-approved (2026-12-08), separate commit to `mockSupabase`'s route handler for a CI flake; it changes no assertion.
- [x] `npm run test:e2e` passes in full. Evidence (2026-12-09, local): 134 passed, 34 skipped, 0 failed. CI to follow on the PR.
- [x] Screenshots of `/` at 1440 x 900 and 390 x 844, next to the mockup at the same sizes, rendered locally with outside requests blocked. Blocking applies to the app. Render the mockup with the self-hosted font file injected, or note in the PR that it fell back to system-ui. They're saved outside the repo, with their paths in the PR (images are blocked in the repo). Differences from the mockup are listed in the PR, and should be only D4's copy and D8's 44 px targets. Evidence (2026-12-09, local): the paths and the differences are in the PR. The mockup was rendered with the self-hosted font injected.
- [x] Copy check: the PR lists every visible English string next to the mockup's, and the only differences are D4's. No contact or real email address is added: `git diff origin/main | grep '^+' | grep -E '@[A-Za-z0-9.-]+\.[a-z]{2,}' | grep -v '@example\.test'` prints nothing. Evidence (2026-12-09, local): the list is in the PR, and the only differences are D4's, including the owner's 2026-12-08 "confirmed receipts" decision. The grep prints nothing.

## Open questions
None. Resolved by the owner on 2026-12-08:
- the contact link goes to GitHub;
- the Spanish claim is softened;
- "history" becomes "exports";
- the mockup's wording stays;
- no Open Graph image.
