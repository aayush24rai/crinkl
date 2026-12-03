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
