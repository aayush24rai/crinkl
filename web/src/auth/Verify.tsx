import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSupabase } from '../lib/supabase';
import { ErrorMessage, Page } from '../ui';
import { CodeInput, SignOutLink } from './common';
import { useSession } from './session';

export function Verify() {
  const supabase = useSupabase();
  const { state, refresh } = useSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state.kind !== 'needs-verify') return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code });
    setBusy(false);
    if (error) {
      setError('That code did not work. Check the app and try the newest code.');
      return;
    }
    await refresh();
  }

  return (
    <Page title="Enter your code">
      <form onSubmit={(e) => void submit(e)} className="stack">
        <p>Open your authenticator app and type the code for Crinkl.</p>
        <CodeInput value={code} onChange={setCode} />
        <ErrorMessage message={error} />
        <button type="submit" className="primary" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
      <p className="hint">
        Lost your phone? Ask the person who set up your Crinkl account to reset it. <Link to="/help">Help</Link>
      </p>
      <SignOutLink />
    </Page>
  );
}
