import { useState, type FormEvent } from 'react';
import { useSupabase } from '../lib/supabase';
import { ErrorMessage, Page } from '../ui';
import { SignOutLink } from './common';
import { useSession } from './session';

const MIN_PASSWORD_LENGTH = 12;

export function passwordProblem(current: string, next: string, repeat: string): string | null {
  if (!current) return 'Type your current password.';
  if (next.length < MIN_PASSWORD_LENGTH) return `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (next !== repeat) return 'The two new passwords are not the same.';
  if (next === current) return 'The new password must be different from the current one.';
  return null;
}

function friendlyError(code: string | undefined, message: string): string {
  if (code === 'current_password_mismatch' || code === 'invalid_credentials') return 'The current password is wrong.';
  if (code === 'same_password') return 'The new password must be different from the current one.';
  if (code === 'weak_password') return 'That password is too easy to guess. Try a longer one.';
  return `Could not change the password: ${message}`;
}

// Used for the required change on first login and for later changes. The current
// password is required (require_current_password is on). Afterwards every other
// session is signed out, which ends any session that used a temporary password.
// password_changed_at is set last: setting it moves a first-login user on to the
// app, so it must wait until the other sessions are gone.
export function PasswordPage({ required }: { required: boolean }) {
  const supabase = useSupabase();
  const { refresh } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [needsRetry, setNeedsRetry] = useState(false);
  const [busy, setBusy] = useState(false);

  // Runs after the password itself changed; "Try again" repeats only this part.
  async function finish() {
    setBusy(true);
    let failure: string | null = null;
    const { error: signOutError } = await supabase.auth.signOut({ scope: 'others' });
    if (signOutError) {
      failure = 'Your password was changed, but other devices could not be signed out. Tap "Try again".';
    } else {
      const { error } = await supabase.auth.updateUser({ data: { password_changed_at: new Date().toISOString() } });
      if (error) failure = 'Your password was changed, but the last step did not finish. Tap "Try again".';
    }
    setBusy(false);
    if (failure) {
      setNeedsRetry(true);
      setError(failure);
      return;
    }
    setNeedsRetry(false);
    setError(null);
    setDone(true);
    setCurrent('');
    setNext('');
    setRepeat('');
    await refresh();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(current, next, repeat);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({
      password: next,
      current_password: current,
    });
    setBusy(false);
    if (error) {
      setError(friendlyError(error.code, error.message));
      return;
    }
    await finish();
  }

  return (
    <Page title={required ? 'Choose your own password' : 'Change password'}>
      {required && <p>You signed in with a temporary password. Replace it with one only you know.</p>}
      {done && !required && (
        <p className="success" role="status">
          Password changed. Any other devices were signed out.
        </p>
      )}
      <form onSubmit={(e) => void submit(e)} className="stack">
        <label>
          {required ? 'Temporary password' : 'Current password'}
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </label>
        <label>
          New password (at least {MIN_PASSWORD_LENGTH} characters)
          <input
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </label>
        <label>
          New password again
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </label>
        <ErrorMessage message={error} />
        {needsRetry ? (
          <button type="button" className="primary" onClick={() => void finish()} disabled={busy}>
            Try again
          </button>
        ) : (
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save new password'}
          </button>
        )}
      </form>
      {required && <SignOutLink />}
    </Page>
  );
}
