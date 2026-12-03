import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import { ErrorMessage, Page } from '../ui';
import { useSession } from './session';

export function SignIn() {
  const supabase = useSupabase();
  const { refresh } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        error.code === 'invalid_credentials'
          ? 'That email or password is wrong.'
          : `Could not sign in: ${error.message}`,
      );
      return;
    }
    await refresh();
  }

  return (
    <Page title="Sign in to Crinkl">
      <form onSubmit={(e) => void submit(e)} className="stack">
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <ErrorMessage message={error} />
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="hint">
        Forgot your password or lost your phone? Ask the person who set up your Crinkl account to reset it.{' '}
        <Link to="/help">Help</Link>
      </p>
    </Page>
  );
}
