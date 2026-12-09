# Task: UI redesign PR 1: tokens, self-hosted font, app shell, Coming soon, English / Español (web lane)

**Date:** 2026-12-08
**Status:** draft (owner). It counts as approved once the owner PR that adds it is merged.
**Lane:** web (`web/src/`, `web/e2e/`, `web/scripts/licenses.mjs`, `web/index.html`). Start it with `tools/lane-session.sh web app-shell`.
**Risk:** medium.
- The change touches every signed-in page's layout and the shared `AppShell` (`web/src/ui.tsx`), and moves Sign out into a menu.
- It adds a committed font file and a licenses entry.
- It touches no database, RLS, storage, upload, OCR or photo code, and needs no new dependency or config change.

## Goal
Crinkl looks like a finished app before Release 2: a sidebar on computers, bottom tabs on phones, design tokens, the Plus Jakarta Sans font, Coming soon pages for what isn't built, and an English / Español switch. Everything that works today keeps working.

PR 1 delivers, from [the brief](../design/2026-12-08-app-layout/ui-brief.md) (owner-approved 2026-12-08):
- one tokens file and the self-hosted font;
- the new shell, with sidebar, top bar, phone bottom tabs and More;
- the Coming soon pattern and pages;
- a Settings page with Language;
- the in-house i18n module, with English and Spanish for every string the shell adds.

Existing screens keep their current look and English text until PR 2 (outline at the end).

## Context
- **Brief and mockups:** `docs/design/2026-12-08-app-layout/`.
  - `ui-brief.md` holds the tokens, layout and rules. Read it all; this spec doesn't repeat its token table.
  - The `.html` mockups give exact colors, sizes and spacing. `Main.html` and `Statements.html` matter most for PR 1, with `PhoneHome.html` for the bottom tabs.
  - The folder's `README.md` explains why there are no PNGs, and that the mockups link Google Fonts and are never copied into `web/`.
- **`web/CLAUDE.md`** holds the lane rules: no outside requests, the CSP, synthetic data only, and no images committed.
- **Today's shell:** `web/src/ui.tsx`. `AppShell` is a top header with Clients, Receipts (`/archive`), Password, Help and a Sign out button that calls `auth.signOut({ scope: 'local' })` and then `refresh()`.
  - Used by `web/src/App.tsx` (`Tenant`).
  - Also used by `web/src/help/OpenPage.tsx`, so `/help` and `/licenses` show the shell when signed in and none when signed out.
- **Routes** (`web/src/App.tsx`): `/sign-in`, `/setup/authenticator`, `/verify`, `/setup/password`, `/waiting`, `/clients`, `/clients/:clientId/capture`, `/receipts/:receiptId`, `/archive`, `/account/password`, `/help`, `/licenses` (lazy) and `*` → `/clients`.
- **Styles:** `web/src/styles.css`, system fonts only today, with hard-coded colors that PR 2 replaces.
- **CSP** (`web/public/_headers`, owner-only): `default-src 'self'` and no `font-src`, so a same-origin font is already allowed. `style-src 'self'` means no inline `<style>` and no `style=` attributes that the CSP would block. Vite's hashed CSS files are fine.
- **Data-file rule:** `.woff2` and `.txt` are not blocked. Images are, so screenshots stay local.
- **Licenses:**
  - `web/scripts/licenses.mjs` builds `web/src/licenses/licenses.generated.json` from `node_modules`, plus hand-written entries whose texts live in `web/src/licenses/vendor/` (the onnxruntime and toolchain entries show the pattern).
  - `npm run licenses -- --check` fails when the JSON is stale, and the e2e and unit tests check it.
- **Tests:** Vitest unit tests next to the code; Playwright e2e in `web/e2e/`, with Chromium, WebKit and the iPhone 15 projects, a mocked Supabase origin, and `no-other-origin.spec.ts`. Many tests find "Sign out" and the "Help" link by role (`help.test.tsx`, `licenses.test.tsx`, `auth.test.tsx`, `e2e/support.ts`).

## Owner decisions (2026-12-08)
- **D1, Home in PR 1:** Home links to `/`, which still redirects to `/clients`, so Clients is the highlighted item. PR 2 builds the dashboard at `/` and moves the default there.
- **D2, Receipts and Exports:** both link to `/archive` in PR 1, where the list and both exports live today. No export code moves. PR 2 adds `/exports`.
- **D3, Font:** `PlusJakartaSans[wght].woff2` (one variable file, weights 200–800) and `OFL.txt`, from Tokotype's official GitHub release **2.7.1** (`https://github.com/tokotype/PlusJakartaSans/releases/tag/2.7.1`, asset `PlusJakartaSans-2.7.1.zip`). The repository's license is OFL-1.1.
- **From the brief:** light mode only; the sidebar layout; the tokens; Coming soon shown and labelled; Spanish ships as a draft for a native speaker's later review; no new dependency.

## Design

### 1. Tokens and font
- **`web/src/theme/tokens.css`:** every brief token as a CSS custom property on `:root`, using the brief's names (`--ink`, `--text-2`, `--muted`, `--muted-2`, `--bg`, `--surface`, `--subtle`, `--border`, `--border-input`, `--divider`, `--primary`, `--primary-strong`, `--tint`, `--mint`, `--mint-on-ink`, `--warn`, `--warn-text`, `--warn-bg`, `--warn-row`). It also holds radii (`--r-sm` 10 … `--r-pill` 999), the one shadow (`--shadow-primary`), and font sizes and weights.
  - It's imported once, from `main.tsx`.
  - New shell CSS uses only `var(--…)`, with no hex, `rgb()` or named colors outside `tokens.css`.
  - `--mint` is never used for text on white.
- **Getting the font:**
  - Download the release zip into a new, empty directory outside the worktree (it's untrusted: never run anything from it).
  - Extract only `fonts/webfonts/PlusJakartaSans[wght].woff2` and `OFL.txt`.
  - Record in this spec the zip's SHA-256 and both files' SHA-256 (as #36 did for its vendor texts).
  - If the zip doesn't contain that woff2 file, stop and ask the owner. Converting a TTF needs a tool, and that needs approval.
- **Committing the font:**
  - The font goes in `web/src/theme/fonts/PlusJakartaSans-wght-2.7.1.woff2` and is referenced from an `@font-face` rule in `tokens.css` (`font-weight: 200 800; font-display: swap`). Vite then serves it hashed, from the app's own origin.
  - No `<link>` to any other origin, and no preload to one.
- **What the release held, and the owner's choice (2026-12-08, web lane session):**
  - The 2.7.1 release zip has no woff2. It holds `OFL.txt`, `ttf/`, `otf/` and `variable/PlusJakartaSans[wght].ttf`. The repository at the 2.7.1 tag likewise has only `fonts/ttf` and `fonts/variable`. `fonts/webfonts/PlusJakartaSans[wght].woff2` exists only on the main branch, added in commit `6d4ffaf7` on 2023-06-08, after the release.
  - The owner chose the release's variable TTF as-is, with no conversion. It's committed as `web/src/theme/fonts/PlusJakartaSans-wght-2.7.1.ttf` (182,180 bytes) and referenced with `format('truetype')`. Where this spec says `.woff2` for the font file, read `.ttf`.
- **Font provenance** (downloaded 2026-12-08 from `https://github.com/tokotype/PlusJakartaSans/releases/download/2.7.1/PlusJakartaSans-2.7.1.zip`; GitHub publishes no checksum for this asset, and the size matched the API's 1,018,646 bytes):

  | File | SHA-256 |
  |---|---|
  | `PlusJakartaSans-2.7.1.zip` | `4bfc5cdf97d750423bb3d1d40ed8e529bc92288924d9c65e18ff486acefac66c` |
  | `PlusJakartaSans-2.7.1/variable/PlusJakartaSans[wght].ttf` → `web/src/theme/fonts/PlusJakartaSans-wght-2.7.1.ttf` | `3c9102733d96af218ea12aab89fd2c04a6d3c2bee9acf37057fc9b29139b451b` |
  | `PlusJakartaSans-2.7.1/OFL.txt` → `web/src/licenses/vendor/PlusJakartaSans-OFL.txt` | `995c7199cab65954f545996326755daee7b63cc6b42b06c13da1f9502ab08a99` |

  The zip's hash was checked again (`shasum -a 256 -c`) before extracting. Only those two files were extracted, and nothing in the zip was run.
- **Base styles:**
  - `body` uses `font-family: 'Plus Jakarta Sans', system-ui, …`.
  - Focus: `:focus-visible` gives a 2px `var(--primary)` outline with a 2px offset on every link, button, input, select and `[tabindex]`.
  - Touch targets in the shell are at least 44 × 44 px.
- **Licenses entry:**
  - `OFL.txt` goes to `web/src/licenses/vendor/PlusJakartaSans-OFL.txt`.
  - Add a hand-written entry to `web/scripts/licenses.mjs`: "Plus Jakarta Sans 2.7.1", license `OFL-1.1`, the source link to the release tag, and that text.
  - Run `npm run licenses`, then confirm `npm run licenses -- --check` exits 0.

### 2. App shell (replaces `AppShell` in `web/src/ui.tsx`, new code in `web/src/shell/`)
- **Breakpoint:** 1024px. The layout switches with CSS media queries. Both navs are in the DOM, and the hidden one is `display: none` so it's out of the accessibility tree.
- **Desktop (≥1024px):**
  - A 248px white sidebar. Then a top bar plus content, with content at most 1160px wide and 32px padding.
  - **Sidebar, top to bottom:**
    - the logo, a link to `/`;
    - the "+ Add receipts" primary button. It and the phone's raised Add button (as in `PhoneHome.html`) are the only elements with `--shadow-primary` (owner, 2026-12-08);
    - the nav: Home, Clients, Receipts, Statements (Soon), Reconcile (Soon), Reports (Soon), Exports;
    - at the bottom: Settings, then Help & licenses.
  - **Top bar:** search, the client switcher, the help icon and the account menu.
- **Phone and tablet (<1024px):**
  - **Top bar:** the logo, a search icon button (Soon) and the account button.
  - **Bottom tab bar:** Home, Clients, a raised center **Add** (primary), Receipts, More. It's fixed, with `padding-bottom: env(safe-area-inset-bottom)`.
  - Page content gets bottom padding, so the bar never covers a button. The capture and receipt pages must stay fully usable at 390 × 844.
- **Where each item goes:**

  | Item | Goes to | Active on |
  |---|---|---|
  | Home | `/` (redirects to `/clients` in PR 1, D1) | never in PR 1 |
  | Clients | `/clients` | `/clients`, `/clients/:id/capture` |
  | Receipts | `/archive` | `/archive`, `/receipts/:id` |
  | Statements, Reconcile, Reports | `/statements`, `/reconcile`, `/reports` (new Coming soon pages) | their route |
  | Exports | `/archive` (D2) | never in PR 1 (Receipts already is) |
  | Settings | `/settings` (new) | `/settings`, `/account/password` |
  | Help & licenses | `/help` | `/help`, `/licenses` |
  | More (phone) | `/more` (new) | `/more` and the routes only More lists |
  | + Add receipts / Add | `/clients/:id/capture` when the route has a client, else `/clients` | (not a nav item) |

  The active item has `aria-current="page"` and the tint background.
- **Search:**
  - The search field is read-only, with `aria-disabled="true"` and the placeholder "Search receipts, vendors, clients".
  - It has a visible "Coming soon" hint on hover and focus, and the same text as its accessible description.
  - It stays focusable, so keyboard users get the hint. Typing does nothing.
- **Client switcher:**
  - The label is "All clients", or the current client's name on a `/clients/:id/…` route.
  - Opening it lists clients with the same RLS-scoped `clients` select the Clients page uses. "All clients" goes to `/clients`, and a client to its `/clients/:id/capture` (PR 2 retargets it to the workspace).
  - It fetches only when opened, or when the route has a client id. It never fetches on its own on Coming soon pages. Opening it there loads the client list, because that's a user action (owner, 2026-12-08).
  - It's keyboard operable (a button with `aria-expanded`, a listbox or menu, and Escape to close).
- **Help icon:** a link to `/help` with the accessible name "Help".
- **Account menu:**
  - The button shows initials: the first two letters of the email's local part from the local session, with no network call. Its accessible name is "Account".
  - The menu holds **Language** (English / Español) and **Sign out**.
  - Sign out runs exactly today's code: `auth.signOut({ scope: 'local' })`, then `refresh()`.
- **More page** (`/more`): links to Statements (Soon), Reconcile (Soon), Reports (Soon), Exports, Settings and Help & licenses. Each row is at least 44px tall.
- **Signed out:** `/help` and `/licenses` keep rendering without any shell, as today (`OpenPage`).

### 3. Coming soon pattern (`web/src/soon/`)
- **`SoonPill`:** the "Soon" label, 10px/700 uppercase, used in nav, tabs and More.
- **`ComingSoonPage`:**
  - title;
  - a hero on `--ink` with a "Coming soon" pill, a headline and a one-paragraph promise;
  - optionally "Works best on a computer";
  - an optional decorative illustration, `aria-hidden`, with only the mockup's invented sample rows;
  - three numbered step cards;
  - an "In the meantime" band with a link to something that works.

  The model is `Statements.html`.
- **Pages:**
  - `/statements` uses the mockup's copy, says "Works best on a computer", and links to `/archive` ("Go to exports").
  - `/reconcile` is drafted in the same voice, also says "Works best on a computer", and links to `/archive`.
  - `/reports` is drafted in the same voice and links to `/archive`.

  The PR description lists the drafted copy for the owner.
- **No network calls:** Coming soon pages make no network calls on their own (no Supabase, no other origin). They render only static, translated content. A user action, such as opening the client switcher, may still make its own request (owner, 2026-12-08).

### 4. Settings (`/settings`)
- **Language:** two radio buttons, English and Español, using the same setter as the account menu.
- **Account:** a link to `/account/password` ("Change password"). That's what exists today, and MFA has no settings screen today.
- **Firm and staff:** a Coming soon card.

### 5. i18n module (`web/src/i18n/`, no dependency)
- **Files:** `en.ts`, `es.ts`, `I18nProvider` with `useT()` returning `t(key, vars?)` and `lang`, plus `useSetLang()`, and `format.ts`.
- **Keys:**
  - `en.ts` exports a flat `as const` object with dotted keys (`nav.home`, `soon.statements.title`, …). `type MessageKey = keyof typeof en`.
  - `es.ts` is typed `satisfies Record<MessageKey, string>` and is a fresh object literal, so a missing or extra key fails `npm run typecheck`.
  - The first lines of `es.ts` say: `// DRAFT, pending review by a native speaker.`
- **`t(key, vars)`:** it replaces `{name}` placeholders. A missing var leaves the placeholder visible, never `undefined`, and has a test.
- **Choosing the language:**
  - On first visit: if `localStorage['crinkl.lang']` is `en` or `es`, use it. Otherwise, any `navigator.language` starting with `es` gives `es`, and anything else gives `en`.
  - If `localStorage` throws (for example in private mode), fall back silently and don't save.
  - Switching saves to `crinkl.lang` and sets `document.documentElement.lang`.
- **Formatting:** `formatDate`, `formatMoney` (USD) and `formatNumber` use `Intl` with `en-US` or `es-US`. PR 1 adds and tests them; PR 2 adopts them on existing screens.
- **Scope in PR 1:** every string the shell, More, Settings and the Coming soon pages add goes through `t()`, including aria-labels, titles, tooltips and hints. Existing pages' strings move in PR 2.
- **Spanish style:** neutral Latin American Spanish that reads naturally to Mexican speakers, formal "usted", short labels. "Crinkl" is never translated.
- **Never translated:** data people typed or OCR read, and CSV and archive headers.

### 6. Tests
- **Unit tests:**
  - `es` has exactly `en`'s keys, and every `{placeholder}` in an `en` string is in its `es` string.
  - `t()` interpolates, and a missing var leaves the placeholder.
  - Language detection: stored value; `es-MX` → `es`; `fr` → `en`; an invalid stored value is ignored; a throwing `localStorage` is handled.
  - Switching updates `<html lang>` and `crinkl.lang`.
  - The formatters use the right locale (for example a Spanish month name for `es`).
  - The account menu holds Language and Sign out, and Sign out calls `signOut({ scope: 'local' })`.
  - Nav `aria-current` follows the active-item table.
  - The Add target uses the route's client.
  - The search field is not editable and has the "Coming soon" description.
- **e2e:**
  - At 1280 × 800 the sidebar is visible and the bottom tab bar isn't. At 390 × 844 (and in the iPhone project) the bottom tab bar is visible and the sidebar isn't.
  - Switch to Español, reload: the shell is still Spanish, `<html lang="es">`, and `crinkl.lang` is `es`.
  - Each of `/statements`, `/reconcile` and `/reports` makes zero requests to the Supabase origin or any other origin after navigation (same-origin static assets only).
  - The font loads from the app's origin (`document.fonts.check('16px "Plus Jakarta Sans"')` is true after load, with no request to another origin).
  - Shell touch targets are at least 44px at phone width.
  - `no-other-origin.spec.ts` covers the new pages.
- **Existing tests:** they stay green. Update selectors only where text or structure changed (Sign out now opens from the account menu; "Password" leaves the nav), and prefer roles.

## Must not change
- **Every existing URL keeps working:** the routes listed in Context, the auth guards and session states (`RequireState`), and `*` → `/clients`.
- **Sign out:** it signs out exactly as today (`scope: 'local'`, then `refresh()`).
- **Public pages:** `/help` and `/licenses` stay open when signed out, with no shell, and show the shell when signed in.
- **Capture and review flow:** on-device OCR, HEIC, EXIF stripping, auto-crop and the crop screen, the "whole receipt and every number readable" checkbox, the edit-conflict check, draft delete order, and locked confirmed receipts. No change under `web/src/ocr/`, `web/src/photo/` or `web/public/models/`.
- **Exports:** CSV export and the yearly archive work and look as today.
- **Network and data:** no request to any origin but the app and the Supabase project, the CSP is unchanged, and there's no new table, query shape, RPC or migration.
- **Owner-only files untouched:** `web/package.json`, the lockfile, `.npmrc`, the vite, vitest, playwright and eslint configs, `web/public/_headers` and `web/functions/`. No new dependency.
- **Existing tests:** every existing unit and e2e test passes. Only selectors change, and only where text or structure changed.
- **Licenses:** `npm run licenses -- --check` exits 0.

## Out of scope (PR 2 or later)
- Restyling existing screens or moving their strings (PR 2).
- The Home dashboard, the client workspace header and tabs, `/exports` and a global search.
- Saving the language per user in the database, the native-speaker review sheet, and Spanish auth emails.
- Dark mode.

## Verification
- [x] `cd web && npm run typecheck && npm run lint && npm test && npm run build` exits 0. Report the test counts. **2026-12-08:** all exit 0; Vitest 24 files, 490 tests passed (445 before this change).
- [x] `npm run test:e2e` passes in Chromium, WebKit and iPhone. Report passed and skipped counts, and say which tests skip and why. **2026-12-08, final code:** 96 passed, 33 skipped, 0 failed. Skips: 32 are existing per-browser skips (Chromium-only HEIC decoder ×10 in WebKit and iPhone; the Safari HEIC path ×1 in Chromium; Node-only license and model checks run once, in Chromium, ×16; OCR main-thread Chromium-only ×2; the yearly-archive save-file API ×3); 1 is new: `shell.spec.ts` "the sidebar shows on a computer…" skips in the iPhone project, a phone. `shell.spec.ts`'s Coming soon test also passed `--repeat-each 10` in all three projects (30/30) after a race fix: it waits for the Clients page's own query before counting.
- [x] Edge case: with one key removed from `es.ts`, `npm run typecheck` fails and the key-parity unit test fails. Restore it, and both pass again (report both runs). **2026-12-08:** with `more.title` removed, typecheck exit 2 (TS1360 in `es.ts`: does not satisfy `Record<MessageKey, string>`; TS2741 missing `"more.title"`) and "es has exactly the keys of en" failed (`- "more.title"`). Restored: typecheck exit 0, the test passed.
- [x] Edge case: with `crinkl.lang` unset and the browser locale `es-MX`, the first visit is Spanish. With `localStorage` throwing, the app still loads in the browser language (unit tests named in the PR). **2026-12-08:** `src/i18n/i18n.test.tsx`: "the first visit follows an es-MX browser", "with a throwing localStorage it loads in the browser language and switching still works", and `detectLang`'s "a throwing localStorage falls back to the browser language"; all pass.
- [x] The language switch persists across a reload and sets `<html lang>` (e2e test named in the PR). **2026-12-08:** `e2e/shell.spec.ts` "Español is kept across a reload and sets <html lang>", passes in all three projects.
- [x] `/statements`, `/reconcile` and `/reports` make no network calls (e2e test named in the PR). **2026-12-08:** `e2e/shell.spec.ts` "the Coming soon pages make no request after navigation", passes in all three projects. It failed, as it should, when a Supabase query was added to `ComingSoonPage` as a temporary check (reverted).
- [x] The sidebar shows on desktop and the bottom tabs on phones (e2e test named in the PR). **2026-12-08:** `e2e/shell.spec.ts` "the sidebar shows on a computer and the bottom tabs do not" (1280 × 800, Chromium and WebKit) and "the bottom tabs show on a phone and the sidebar does not" (390 × 844, and the iPhone project), both pass.
- [x] The font file's SHA-256 matches the value recorded in this spec. `grep -rn "fonts.googleapis\|fonts.gstatic" web/` finds nothing. The font request is same-origin (e2e). **2026-12-08:** `shasum -a 256` gives `3c9102…451b` (TTF) and `995c71…8a99` (OFL.txt), as in the provenance table; the grep (excluding `node_modules` and `dist`) prints nothing; `e2e/shell.spec.ts` "the font is Plus Jakarta Sans, loaded from the app origin" checks the face's status is `loaded` and every font request is `APP_ORIGIN/assets/PlusJakartaSans-wght-2.7.1-*.ttf`, in all three projects.
- [x] No hex, `rgb()` or named colors in new shell CSS or TSX outside `tokens.css`: a grep over `web/src/shell`, `web/src/soon`, `web/src/i18n` and `web/src/theme` (excluding `tokens.css`) prints nothing. **2026-12-08:** over those folders plus `web/src/settings`: hex/`rgb(`/`hsl(`, named colors in CSS values, and `fill`/`stroke`/`color` attributes other than `none`/`currentColor` each print nothing; the same hex grep finds 23 values in `tokens.css`.
- [x] `npm run licenses -- --check` exits 0, and the Licenses page lists "Plus Jakarta Sans 2.7.1" (OFL-1.1) with its text (unit or e2e). **2026-12-08:** exit 0; `licenses.test.tsx` "it lists the self-hosted font, Plus Jakarta Sans 2.7.1, with its OFL-1.1 text" passes.
- [ ] Screenshots, taken with Playwright and not committed, with paths listed in the PR: desktop 1440 × 1000 and phone 390 × 844, each in English and Español, of `/clients`, `/statements`, `/more` (phone) and `/settings`. They're compared side by side with `Main.html`, `Statements.html` and `PhoneHome.html` rendered with outside requests blocked. Differences are listed in the PR.
- [ ] Must not change: `git diff --name-only origin/main...HEAD` lists nothing under `web/src/ocr/`, `web/src/photo/`, `web/public/` or any owner-only path, and lane-scope passes.
- [x] Must not change: the capture, crop, legibility, CSV export and yearly archive e2e specs pass unchanged, apart from role-based selector updates listed in the PR. **2026-12-08:** none of those spec files changed, and all pass in the final run, iPhone included. The only existing spec edited is `no-other-origin.spec.ts`, which now also visits the five new pages.
- [ ] The reviewer and security-reviewer subagents ran, and their findings were fixed or answered in the PR.

## Open questions
None for PR 1. If anything needs a CSP change, a new package or an owner-only file, stop and write it as an owner question in the PR. Don't work around it.

## Follow-up: PR 2 outline (not part of this task)
- **Restyle on the tokens:** Home dashboard, Clients, client workspace, receipts list, add and review, Exports, Settings, Licenses, and sign-in and MFA.
  - **Home dashboard** at `/`, from existing data only: Needs attention (drafts and receipts to review), counts (to review, added this month, active clients), recent receipts. The statement-matching card is Coming soon. `/` stops redirecting to `/clients` (D1).
  - **Client workspace:** the header (initials tile, name, one-line summary, Export, Add receipts) and tabs (Overview, Receipts, Add receipts, Statements Soon, Reconcile Soon, Exports). Overview is Coming soon unless it's a simple summary of existing data. The client switcher retargets here.
  - **`/exports`:** the CSV and yearly-archive forms move here from `/archive`, and the Exports nav item points to it (D2).
  - **Add and review:** the batch list on the left, the photo plus "Check what we read" on the right, and uncertain OCR fields in warn colors. The behavior doesn't change.
- **Strings:** every existing screen's strings move into `en` and `es`, including auth and MFA screens, errors, empty states and aria-labels. Dates, money and numbers use the `format.ts` helpers.
- **Tests:** the same rules (selectors by role, no behavior change), plus key parity still enforced.
- **After PR 2:** the native-speaker review sheet (key, English, Spanish, OK?, suggestion), the language saved per user, and Spanish auth emails stay follow-ups.
