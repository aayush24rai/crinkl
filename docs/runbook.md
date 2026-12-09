# Runbook (owner)

Routine operations on the pilot's hosted project (`crinkl-pilot`) and its app at `crinkl.pages.dev`. Only the owner does these. Settings live in [manual-config.md](manual-config.md); the rules behind them are in the [pilot contract](tasks/2026-11-29-pilot-contracts.md#staff-accounts-no-email-in-the-pilot) and [ADR 0015](decisions/0015-pilot-stack.md).

**Rules for every section:**
- Use the Supabase dashboard where it can do the step. A SQL fallback is marked **(check on first use)** until it has been run once on the hosted project; then remove the mark and note the date.
- Never type a password into the SQL Editor. Passwords go only into the dashboard's password fields.
- SQL here uses placeholders (`<firm-id>`, `<staff-email>`, `<receipt-id>`). Never paste real values, names or emails into this file, the journal or a PR.
- Removing a person's `firm_members` row is what cuts them off from firm data at once: every RLS policy checks it on every query. Do it first whenever access is in doubt.

## Adding staff

Each person gets their own account, never a shared one. Accounts use plus-addressing on the firm's one work email, for example `office+name@example.com`. Up to 5 staff at once. Crinkl never sends email to it (the pilot has no email flows).

1. **Create the user.** Dashboard → Authentication → Users → Add user → Create new user. Enter the plus-address and a temporary password (at least 12 characters), and tick auto-confirm. Do **not** add a `firm_members` row yet.
2. **Hand over the temporary password** out of band (in person or by phone), to be used within hours.
3. **Witness the TOTP enrollment.** The staff member signs in, with you present or on a call, and enrolls an authenticator app. The app then asks them to set their own password.
4. **Check exactly one verified factor, created just now.** In the dashboard, open the user and look at their MFA factors. Or, read-only:
   ```sql
   select factor_type, status, created_at
   from auth.mfa_factors
   where user_id = (select id from auth.users where email = '<staff-email>');
   ```
   Expect one row: `totp`, `verified`, with a `created_at` from a few minutes ago. If there is anything else, stop and follow [Password reset and lost phone](#password-reset-and-lost-phone).
5. **Sign out their other sessions**, so a session started with the temporary password ends. Use the dashboard if it offers it for the user. Otherwise **(check on first use)**:
   ```sql
   delete from auth.sessions where user_id = (select id from auth.users where email = '<staff-email>');
   ```
   They then sign in again with their new password and TOTP. Deleting sessions ends refresh tokens; an access token already issued stays valid until it expires, which is why the membership (step 6, or its removal) is the real gate.
6. **Add the membership**, only after step 4 passed:
   ```sql
   insert into public.firm_members (firm_id, user_id)
   select '<firm-id>'::uuid, id from auth.users where email = '<staff-email>';
   ```
   Read it back: `select firm_id, user_id, created_at from public.firm_members where user_id = (select id from auth.users where email = '<staff-email>');` gives one row.
7. The staff member signs in and sees the firm's clients.

## Password reset and lost phone

There are no email flows (no reset link). The contract treats a forgotten password exactly like a lost phone: membership off, **all** factors deleted, sessions ended, a new temporary password, then witnessed onboarding again. Use this for a forgotten password, a lost or replaced phone, or a factor you didn't witness (a stolen session can replace the real factor; it shows up as a lockout).

1. **Remove the membership** first. From then on the account sees no firm data, whatever sessions or factors it has:
   ```sql
   delete from public.firm_members where user_id = (select id from auth.users where email = '<staff-email>');
   ```
2. **Sign out all their sessions** (Adding staff, step 5), so no live session can enroll a new factor in the meantime.
3. **Delete all their factors.** Remove the MFA factors in the dashboard on the user's page. Confirm with the read-only query in Adding staff, step 4: no rows.
4. **Set a new temporary password** in the dashboard, if the user's page offers it. If it doesn't, delete the user (Dashboard → Authentication → Users → the user → Delete user; **check on first use**) and go to [Adding staff](#adding-staff) from step 1. Their factors and memberships are deleted with them. Their old receipts keep the old user id in `created_by` and `audit_log.actor`; that is expected.
5. **Clear `password_changed_at`**, so the app asks for a new password after sign-in. Edit the user's metadata in the dashboard if it allows that. Otherwise **(check on first use)**:
   ```sql
   update auth.users
   set raw_user_meta_data = raw_user_meta_data - 'password_changed_at'
   where email = '<staff-email>';
   ```
6. **Hand over the temporary password, and witness the sign-in and TOTP enrollment** (Adding staff, steps 2 and 3).
7. **Check exactly one verified factor, created just now** (Adding staff, step 4). Anything else: start again from step 1.
8. **Add the membership back** (Adding staff, step 6).

**Offboarding:** remove the membership, sign out their sessions, then delete the user in the dashboard (their factors go with them).

## Deletion requests

When the firm asks for a receipt to be removed. Don't write the request's details (client, vendor, amount) in the repo, the journal or a PR.

- **Draft receipts:** staff delete them in the app. It deletes the photo first, then the row.
- **Confirmed receipts** are locked for staff, so the owner deletes them:
  1. Find the receipt's id and `storage_path` in the Table Editor or with a read-only `select id, storage_path, status from public.receipts where id = '<receipt-id>';`.
  2. Delete the photo: Dashboard → Storage → `receipts` → the `storage_path` folder → the file → Delete. (The confirmed-photo lock blocks updates, not deletes.)
  3. Check the photo is gone, then delete the row:
     ```sql
     delete from public.receipts where id = '<receipt-id>';
     ```
     Photo first, then row, as in the app. A confirmed row whose photo is gone breaks the contract's rule, so don't leave one behind.
  4. The audit trigger writes a `delete` row with a null actor. That's expected, and it holds no receipt text.
- **A whole client or the whole firm:** there's no client delete in the pilot. Propose the steps first (it touches the audit log and storage together), and record the decision before doing it.

## Applying migrations

Migrations are applied by hand in the hosted SQL Editor after their PR merges. The CLI is never pointed at the hosted project, so `supabase_migrations.schema_migrations` there doesn't list them; [manual-config.md](manual-config.md) is the record.

1. **Copy the file from `origin/main`**, never from a working tree or a branch:
   ```sh
   git fetch origin
   git show origin/main:supabase/migrations/<file>.sql | pbcopy
   ```
2. **Check the locale.** What `[[:space:]]` matches in the text checks depends on it:
   ```sql
   select datlocprovider, datcollate, datlocale
   from pg_database where datname = current_database();
   ```
   Expect `datlocprovider` = `i` (ICU) and `datcollate` = `en_US.UTF-8`, as recorded in manual-config. If either differs, stop. manual-config doesn't record `datlocale` yet: note what it returns at the next apply and add it there.
3. **Read the PR's "For the owner before the hosted apply" notes** (pre-checks, side effects such as audit rows and `updated_at` changes, lock waits).
4. **Order relative to web deploys.** Cloudflare Pages deploys `main` on every merge, so the merge order is the deploy order (manual-config still marks this _(verify)_; check the Cloudflare deployments list after the next merge).
   - A migration that **adds** something the web build needs (a column, a grant): apply it before the web PR merges.
   - A migration that **tightens** what the database accepts (for example #28, blank vendor): apply it only after the web build that stops sending the old values is live. A browser still on the old build would otherwise get a raw `23514` error.
   - Apply migrations in file-name order, one at a time.
5. **Paste and run** in the SQL Editor. Assume each file is all-or-nothing, so a failed pre-check changes nothing **(check on first use)**: the only evidence is #28's probe of the CLI, not of the SQL Editor. After a failure, check that none of the file's changes landed before fixing the cause and running it again.
6. **Record it** in [manual-config.md](manual-config.md) (file name and date) in the next docs PR.

## Post-deploy header checks

After every production deploy (every merge to `main`), check that Cloudflare serves the headers in [`web/public/_headers`](../web/public/_headers). That file is the source of truth; compare against it rather than a copy here.

1. Headers on the app and on a deep link:
   ```sh
   curl -sI https://crinkl.pages.dev/
   curl -sI https://crinkl.pages.dev/help
   ```
   Each must include `Content-Security-Policy` (the same value as `_headers`), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Cross-Origin-Opener-Policy`, `Permissions-Policy` and `Strict-Transport-Security`.
2. The model cache rule: take a model file name from `web/public/models/SHA256SUMS`, then
   ```sh
   curl -sI https://crinkl.pages.dev/models/<model-file>.onnx
   ```
   shows `Cache-Control: public, max-age=31536000, immutable`.
3. In a browser, sign in, open a receipt and run OCR once. The console shows no CSP violations, and the network panel shows only the app's origin and Supabase.
4. If a header is missing or different, fix `_headers` in an owner PR before inviting anyone else to use the change.

## Keep-alive Worker

A Cloudflare Worker named `crinkl-keep-alive` runs once a day. It sends one PostgREST request with the publishable key, so the free-plan project shouldn't pause after 7 days of low activity ([ADR 0018](decisions/0018-record-retention-backups-archive.md), decision 2). The code is [`workers/keep-alive/worker.mjs`](../workers/keep-alive/worker.mjs). anon can't read any table, so the expected answer is permission denied (`401`, code `42501`). That answer is the success case.

**Before you start:**
- The Cloudflare account has MFA on.
- There is no `wrangler login` on this Mac (ADR 0015's agent credentials gate). Everything here is done in the dashboard.
- Only the publishable key goes into this Worker, never the service-role or secret key.

**Deploy (check on first use):**
1. Copy the code from `origin/main`, never from a working tree or a branch:
   ```sh
   git fetch origin
   git show origin/main:workers/keep-alive/worker.mjs | pbcopy
   ```
2. Cloudflare dashboard → Workers & Pages → Create → start from the Hello World Worker. Name it `crinkl-keep-alive` and click Deploy.
3. Settings → Domains & Routes: turn off the `workers.dev` route and preview URLs, so the Worker has no public URL. (The pasted code has no `fetch` handler, so a URL left on can't trigger the request, but it shouldn't exist.)
4. Edit code. Replace everything in the editor with the paste, then click Deploy.
5. Open the Worker's Settings → Variables and Secrets, and add two entries:
   - Type **Text**, name `SUPABASE_URL`, value: the project URL from the Supabase dashboard (Project Settings → API).
   - Type **Secret**, name `SUPABASE_PUBLISHABLE_KEY`, value: the **publishable** key from the Supabase dashboard's API keys page. It starts with `sb_publishable_`, or it's the legacy key labelled `anon`. Never the secret key (`sb_secret_`) or the legacy `service_role` key, which sit on the same page; the Worker refuses both. Paste it straight into the field, never into a file, the terminal or a chat.
6. Settings → Triggers → Cron Triggers → add `17 6 * * *` (daily at 06:17 UTC).
7. Settings → Observability: turn on Workers Logs.

**Check the first run:**
1. Wait for the first 06:17 UTC run, and find it in the Worker's Observability → Logs. The editor's Schedule test can't reach the Worker once the `workers.dev` route is off (noted 2026-12-08), so don't use it for this check.
2. The Worker's logs show `keep-alive ok: 401 42501` (or `403 42501`), and the run isn't marked as failed.
   Open that run's log and trace entry, and check that the `apikey` header's value isn't recorded. If it is, turn traces off and keep only logs.
3. The Supabase dashboard's API request count for that time shows the request.
4. Remove the (check on first use) marks here, note the date, and record the deployed commit in [manual-config.md](manual-config.md#cloudflare-worker-keep-alive-adr-0018).

**First two weeks after deploying:** check the Supabase dashboard's request counts every few days, and watch for Supabase's pause-warning email. Nobody has verified yet that a denied query counts as activity. If a warning arrives, restore the project if it paused. Then the fallback is an api-lane PR that adds a dedicated keep-alive table with no client data and a narrow, documented anon exception. Tick the keep-alive item in [STATUS](STATUS.md) only after two weeks without a warning.

**Updating:** a merged change to `workers/` isn't live until you paste it again (Deploy, steps 1 and 4), copied from `origin/main`. Then record the commit in manual-config.

**A failed run:**
- `anon can read public.firms, or the key isn't the publishable key`: first check that the secret holds the publishable key (Deploy, step 5). If it does, anon can read a table it shouldn't: stop and check the grants and RLS before anything else.
- `is a secret or service_role key`: the wrong key was pasted. Replace the secret with the publishable key (Deploy, step 5), then rotate the key that was pasted, since it left the Supabase dashboard.
- `unexpected response 401`, or another 4xx: the key is wrong, rotated or revoked (Deploy, step 5, with the current publishable key), or the Data API or `public.firms` changed.
- `unexpected response 540`, or any other 5xx: the project is paused or down. Restore it in the Supabase dashboard.
- `must be set`: a variable or secret is missing (Deploy, step 5).
- `request failed (network)`: check `SUPABASE_URL`, then check whether it happens again the next day.

## Monthly ops checklist

Once a month, the owner does the following. This is Release 1's backup: a monthly manual export, which replaces the automatic R2 backup until the MVP (owner decision 2026-12-08, [ADR 0018](decisions/0018-record-retention-backups-archive.md)). The firm keeps the paper receipts until that backup runs.

**What it covers, and what it doesn't:**
- Each archive holds one client's confirmed receipts for one receipt year.
- It doesn't hold drafts, clients with no receipts, or a receipt dated in another year. For example, a prior-year receipt entered in January is in the prior year's archive, not this year's.
- Nothing re-imports an archive into Supabase. After a Supabase loss, the exports are the firm's record, and the app's data would have to be re-entered.
- Open questions (owner): which years to export each month, who signs in to run it, and how long exports are kept. See [STATUS](STATUS.md#deferred-and-follow-ups).

**Where:** client receipts must never be readable by an agent session (CLAUDE.md rule 2). Do steps 1–3 where no agent session can reach the files, such as a separate macOS user or another computer, not the user account that runs lane sessions.

1. **Export.** In Chrome or Edge, sign in as a firm member and download each client's current-year archive (Download yearly archive on the archive page). The archive is built under RLS, so it needs a firm member's account with MFA.
2. **Verify.** Unzip each archive and run `shasum -a 256 -c SHA256SUMS` in its folder (`sha256sum -c SHA256SUMS` on Linux). Every line must say `OK`. If one doesn't, download that archive again.
3. **Store encrypted.** Encrypt each ZIP on that computer before it goes anywhere, and keep it only in owner-controlled storage. An unencrypted archive never goes to a cloud drive or any other outside service (ADR 0015). Then delete the unzipped folder and every unencrypted copy, including the one in Downloads. Record in [manual-config.md](manual-config.md), by name only, where the exports are kept and where their encryption key or password is kept.
4. **Storage.** In the Supabase dashboard, check file storage use against the free plan's 1 GB limit. At 700 MB, warn the firm (ADR 0018 decision 1: revisit the plan with the firm).
5. **Keep-alive.** In the keep-alive Worker's Observability → Logs, check that the daily runs show `keep-alive ok: 401 42501` (or `403 42501`) ([Keep-alive Worker](#keep-alive-worker)). If they fail, or a Supabase pause warning arrived, follow ADR 0018's keep-alive fallback.
