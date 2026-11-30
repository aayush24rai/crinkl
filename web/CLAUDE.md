# Web lane

Read the root `CLAUDE.md`, [ADR 0015](../docs/decisions/0015-pilot-stack.md) and the [pilot contract](../docs/tasks/2026-11-29-pilot-contracts.md) first. This file adds the rules for web lane sessions, which run with `CRINKL_LANE=web` in a worktree started by `tools/lane-session.sh web <slug>`.

## You may edit
- `web/**`, except owner-only files: `package.json`, `package-lock.json`, `.npmrc`, `vite.config.*`, `vitest.config.*`, `eslint.config.*`, `playwright.config.*`, `public/_headers`, `functions/`, and this file.
- `docs/tasks/**`: task specs, except the pilot contract (`docs/tasks/2026-11-29-pilot-contracts.md`), which is owner-only.

Everything else is denied. `lanes.toml` is the source of truth. If you need a dependency or a config change, propose it in your PR description.

## Rules
- **Keys:** only the publishable (anon) key, read from `import.meta.env.VITE_SUPABASE_ANON_KEY`. Never ask for, read or use the service-role key or the database password. Never read `.env.local`. Never run `supabase login`, `link`, `db push` or `config push`, or `wrangler login`.
- **MFA:** tenant data is only reachable with an `aal2` session. Every tenant route requires `aal2`; the UI is not the guard, RLS is, but the UI must never hide an `aal1` failure.
- **Accounts:** no email-based flows (invite, magic link, sign-up, password reset, email change). First login is TOTP enrollment, then a required password change that sends the current (temporary) password (see the contract). After any password change, call `auth.signOut({ scope: 'others' })`. A user with no `firm_members` row yet sees an "ask the owner to finish setup" screen.
- **Receipts:** a confirmed receipt is locked; the UI offers no edit or delete for it. Confirm only after the photo is uploaded. Delete a draft's photo first, then its row.
- **No outside requests:** the app talks only to its own origin and the Supabase project. No CDNs, web fonts, analytics, error trackers or third-party scripts. The CSP in `public/_headers` enforces this; don't work around it (no inline scripts, no `eval`, no `data:` images). Realtime is not used: there is no `wss:` origin, and the answer is not a wildcard.
- **Tesseract.js** uses only the self-hosted assets that `npm run assets` copies into `public/tesseract/`:
  ```ts
  createWorker('eng', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/',
    langPath: '/tesseract',
    gzip: false,
    workerBlobURL: false,
  });
  ```
  OEM 1 (LSTM only) is required: only the LSTM core builds are copied.
- **Photos:** process in the browser (shrink, black and white, contrast, crop) and re-encode to JPEG, which strips EXIF and GPS. **Never upload the raw photo.** If processing fails, reject the photo. Only the processed image is stored.
- **Storage:** signed URLs expire in 300 seconds or less. Never create public URLs.
- **No receipt data in logs:** no vendor, amounts, OCR text or images in `console.*`, errors or analytics.
- **Tests:** new behavior gets tests. No real user data in tests or fixtures: synthetic only, and images are not committed outside `evals/data/synthetic/`.

## When something blocks you
The lane guard hook, a permission rule, or the CI `lane-scope` check may stop you. Stop and say what you needed and why. Don't try another tool, Bash, or a different path to get around it.

## Commands
```sh
npm ci                     # install (install scripts are off: web/.npmrc)
npm run dev                # copies Tesseract assets, starts Vite
npm run typecheck && npm run lint && npm test && npm run build
npm run test:e2e           # Playwright (run `npx playwright install chromium` once)
```

## Pull requests
- Push your `web/<slug>` branch and open the PR with `gh pr create`. Both act as `crinkl-bot`.
- Fill in the PR template: what, why, how tested, docs updated.
- Never merge, approve, or close another lane's PR. The owner merges.
