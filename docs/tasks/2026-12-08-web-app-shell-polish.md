# Task: App shell polish to match the mockups, and a searchable client switcher (web lane)

**Date:** 2026-12-08
**Status:** approved (owner, 2026-12-08, in chat)
**Lane:** web (`web/src/shell/`, `web/src/theme/tokens.css`, `web/src/i18n/en.ts` and `es.ts`, `web/e2e/shell.spec.ts`, this spec). Started with `tools/lane-session.sh web app-shell-polish`.
**Risk:** low to medium.
- Part 1 is CSS only, scoped to the shell's own parts. Existing inner pages must not change (that's PR 2).
- Part 2 rewrites the client switcher's popup and keyboard handling, and stores client IDs on the device.
- It touches no database, RLS, storage, upload, OCR or photo code. It adds no dependency, config change or query shape.
- It makes this PR two concerns (owner's choice). They go in separate commits.

## Goal
1. The shell matches `docs/design/2026-12-08-app-layout/*.html`: the sidebar, the top bar, the phone bottom tabs and More, the Coming soon pages and Settings. Follow-up to #48 ([spec](2026-12-08-web-app-shell.md)).
2. The firm has 60 to 80 clients, so the top-bar client switcher becomes a searchable combobox: type to filter, the 5 most recently opened clients at the top, full keyboard support, screen-reader friendly, and fast with 100+ clients.

## Context
- **Differences already measured** (previous session, same viewports, same local font). Each line reads "app vs mockup":
  - **Main cause:** shell parts inherit the legacy body text (17px, line-height 1.5, `#1c1c1a`). The mockups use 16px, normal line-height and `--ink`.
  - **Desktop:** search field 520px vs 548px (the mockup has no `box-sizing` reset, so `max-width: 520px` plus 14px padding each side draws 548px); top bar solid white vs 80% white; account circle 44px vs 40px.
  - **Phone:**
    - top bar padding 12/16/4 vs 20/20/8, and gap 12 vs 10;
    - logo 4px too far right (`.shell-logo` padding), and its icon 20px vs 18px;
    - page padding 16 vs 20, and gap 24 vs 16;
    - tab bar padding 8 (69px tall) vs 10/12/26 (82px);
    - tabs 52px tall and centred vs 44px with the content at the top;
    - account circle 44px with 14px text vs 40px with 13px text.
- **Client switcher today** (`web/src/shell/ClientSwitcher.tsx`): a disclosure button (`useDisclosure`) with a plain list of links. It loads with the Clients page's `from('clients').select('*').order('name')`, only when opened or when the route names a client.

## Owner decisions (2026-12-08)
- The sidebar's active item keeps the tint background, as in the mockup. The phone tab bar's active tab is colour only (`--primary`), as in the mockup.
- The account initials are `--mint` on `--ink`, as in the mockup (it passes contrast on ink).
- Touch targets stay at least 44px, even where the mockup draws smaller. The account button stays 44 × 44 and draws a 40px circle inside.
- Tab bar bottom padding is `max(26px, env(safe-area-inset-bottom))`. On an iPhone the home-indicator inset replaces the mockup's 26px instead of adding to it.
- Keep the single `--shadow-primary` token. The phone mockup's Add button uses 0.3 opacity (desktop uses 0.22); this stays a listed difference.
- The searchable client switcher is part of this PR.

## Design

### 1. Shell polish (CSS, plus one span in `AccountMenu.tsx`)
- **Base text:** `.shell-sidebar`, `.shell-topbar`, `.shell-tabs` and `.shell-page` get `font-size: var(--fs-base)` (new token, 16px), `line-height: normal` and `color: var(--ink)`. `.shell-content` doesn't, so existing pages keep 17px/1.5.
- **Desktop:**
  - search `max-width: 548px`;
  - top bar background `--surface-translucent` (new token, `rgba(255, 255, 255, 0.8)`);
  - account circle 40px with 14px initials in `--mint`.
- **Phone (<1024px):**
  - top bar padding `20px 20px 8px`, gap 10;
  - logo link with no side padding, logo icon 18px;
  - account circle 40px with 13px initials;
  - `.shell-page` padding `8px 20px 0`, gap 16;
  - tab bar padding `10px 12px var(--tabbar-bottom)`, where `--tabbar-bottom` is `max(26px, env(safe-area-inset-bottom))`;
  - tabs `min-height: 44px` with the content at the top;
  - active tab `color: var(--primary)` with no background;
  - `--tabbar-height` 57px: 10px, plus the raised Add tab (46px: half of the 56px button, then its gap and label), plus the 1px border. Drawn, the bar is 83px at 390 × 844, as in the mockup. The plan said 82px; measuring showed the Add tab is 46px, not 44.
  - Page content and `scroll-padding-bottom` reserve `--tabbar-height + --tabbar-bottom` (plus 24px or 16px), so a real inset is counted once, never twice (reviewer).

### 2. Searchable client switcher
- **Pattern:** the top-bar button (unchanged look, `aria-expanded`, `aria-controls`) opens a panel. The panel holds a filter field and a listbox, following the WAI-ARIA combobox-with-listbox pattern:
  - The field is `role="combobox"` with `aria-expanded`, `aria-controls` (the listbox), `aria-autocomplete="list"` and `aria-activedescendant` (the active option). Its label is "Find a client".
  - The listbox is `role="listbox"`, labelled "Choose a client". Options are `role="option"`, the active one has `aria-selected="true"`, and the route's client has `aria-current="true"`.
  - A polite status line ("Results: {count}") announces the count while filtering.
- **Contents:**
  - **Empty filter:** "All clients" (goes to `/clients`), then a "Recent" group (up to 5, newest first), then a "Clients" group (every client, by name). Groups are `role="group"` with a label.
  - **With a filter:** only matching clients, by name. "No clients match." when none match (but only "No clients yet." when the firm has none). "All clients" and Recent are not shown.
  - **Picking a client** goes to `/clients/:id/capture`, as today. Loading, error (`role="alert"`) and "No clients yet." work as today.
- **Matching:** case- and accent-insensitive substring on the name (`NFD`, combining marks removed, lowercased). Names are normalised once per loaded list (`useMemo`), not on each key press. Typing never queries: the list loads once per opening, with the existing select.
- **Keyboard:**
  - Opening focuses the field, with the filter empty and the first option active.
  - ArrowDown and ArrowUp move the active option and wrap around. Only these keyboard moves scroll it into view; a hover never scrolls the list.
  - The active option is tracked by its key, not its position, so a list that reloads under it never swaps which client Enter picks. Each option's id stays with it, so a new first match is a new `aria-activedescendant` (reviewer).
  - Enter picks the active option, but not while an IME composition is in progress. Typing resets the active option to the first match.
  - Escape closes and returns focus to the button (`useDisclosure`, as today). Tab moves focus out and closes.
  - Mouse: moving over an option makes it active, and a click picks it. A click anywhere else in the panel keeps focus in the field.
- **Recent clients (per device):**
  - `localStorage['crinkl.recentClients']` holds a JSON array of up to 5 client IDs, newest first. IDs only, never names.
  - A client counts as opened when the route names it (`/clients/:id/…`), whether from the switcher, the Clients page or a link. It's recorded only once the loaded, RLS-scoped list has it, so a made-up ID in a link never takes a slot (security reviewer).
  - On display, IDs not in the loaded, RLS-scoped list are skipped, so a stale ID or another firm's ID shows nothing.
  - An invalid stored value is ignored. If `localStorage` throws, there's no recent list and nothing breaks.
  - One list per device, not per user (owner: "stored per device"). On a shared device, staff of the same firm see each other's recents, which are clients they can already see.
- **Speed:** with 100+ clients, each key press is one pass over the normalised names and one render of at most every option. There's no virtualisation; under ~1000 options it isn't needed.
- **Strings:** new keys in `en.ts` and `es.ts`: field label and placeholder, Recent, Clients, no match, results count.

## Must not change
- Existing inner pages look the same: legacy text stays 17px/1.5 inside `.shell-content`, outside `.shell-page`.
- The switcher's query: `from('clients').select('*').order('name')`. It still fetches only when opened or when the route names a client, and never on its own on Coming soon pages.
- Every touch target in the shell is at least 44px.
- No change under `web/src/ocr/`, `web/src/photo/`, `web/public/` or any owner-only path. No new dependency. The CSP is unchanged.

## Verification
- [x] Before and after comparison, Chromium, outside requests blocked: the mockups are rendered from `file://` with every non-file request aborted and the Google Fonts stylesheet answered locally with the committed TTF. App and mockups are measured at 1440 × 1000 and 390 × 844, and the before/after list is in the PR. Screenshots go to `web/playwright-report/compare/` (not committed): `/clients`, `/statements`, `/more` (phone) and `/settings`, in English and Español. The temporary comparison spec is deleted before committing. **2026-12-08:** `web/playwright-report/compare/before.txt` and `after.txt`, plus 44 screenshots (`before-*`, `after-*`, `mock-*`). The mockups' blocked outside requests: none. The spec ran from `web/e2e/compare-mockups.local.spec.ts` and was removed; `git status` doesn't list it.
- [x] Unit tests (`shell.test.tsx` and a new `clientPicker.test.ts`):
  - filtering (case, accents, substring, no match, the count);
  - keyboard (open focuses the field; arrows move and wrap; Enter picks; Escape closes and returns focus);
  - recent list (newest first, at most 5, no duplicates, unknown IDs skipped, invalid stored value ignored, throwing `localStorage` handled);
  - the query is unchanged.

  **2026-12-08:** 47 tests in `src/shell` pass (28 before). By name: "typing filters by name, ignoring case and accents, without another query", "arrows move the active option and wrap, Enter picks it, Escape closes", "recently opened clients come first, newest first, and unknown IDs are skipped", "a client ID the loaded list does not have is never recorded", "the active option keeps its own id while filtering, and hover makes an option active", "it filters 150 clients", and `clientPicker.test.ts` (10 tests).
- [x] e2e (`shell.spec.ts`):
  - the shell text is 16px in `--ink`, and an existing page's text is still 17px;
  - the active phone tab has no background;
  - with 120 synthetic clients on desktop, typing filters the list, and the keyboard picks a client and goes to its page.

  **2026-12-08:** "the shell has its own text style and existing pages keep theirs" passes in all three projects. The active-tab checks are in "the bottom tabs show on a phone…", in all three. "the client switcher filters 120 clients and works by keyboard" passes in Chromium and WebKit, and skips in iPhone (the switcher is desktop only).
- [x] `cd web && npm run typecheck && npm run lint && npm test && npm run build` exits 0, with test counts. **2026-12-08:** exit 0; Vitest 25 files, 509 tests passed (490 before).
- [x] `npm run test:e2e` passes in Chromium, WebKit and iPhone, with passed and skipped counts. **2026-12-08, final code:** 101 passed, 34 skipped, 0 failed (96 and 33 before). The 1 new skip is the switcher test in iPhone; the other 33 are #48's.
- [x] `npm run licenses -- --check` exits 0. **2026-12-08:** exit 0.
- [x] No hex, `rgb()` or named colors in `web/src/shell`, `web/src/soon`, `web/src/settings`, `web/src/i18n` or `web/src/theme` outside `tokens.css`. **2026-12-08:** the hex/`rgb(`/`hsl(` grep and the named-colour grep each print nothing (grep exit 1); `tokens.css` holds 23 hex values.
- [x] `git diff --name-only origin/main...HEAD` lists nothing under `web/src/ocr/`, `web/src/photo/`, `web/public/` or any owner-only path. **2026-12-08:** after both commits, it lists the 12 files of this task only (`docs/tasks/` this spec, `web/e2e/shell.spec.ts`, `web/src/i18n/`, `web/src/shell/`, `web/src/soon/soon.css`, `web/src/theme/tokens.css`); a grep for the owner-only and protected paths prints nothing.
- [x] The reviewer and security-reviewer subagents ran, and their findings were fixed or answered in the PR. **2026-12-08:**
  - **Reviewer:** approve. Fixed: the safe-area inset counted twice, 82 vs 83px, position-based option ids (and the reload race), focus lost on a panel click, Enter during IME composition, hover scrolling, and two empty messages at once.
  - **Security reviewer:** pass. Fixed: a made-up route ID took a recent slot. Answered in the PR: the recent IDs stay on the device after sign-out. That follows the owner's per-device choice; browser history already holds the same IDs; they resolve only against the RLS-scoped list.
