import { useEffect, useState, type FormEvent } from 'react';
import { useSupabase } from '../lib/supabase';
import { ErrorMessage, Page } from '../ui';
import { CodeInput, SignOutLink } from './common';
import { useSession } from './session';

// Supabase returns the QR code as a data:image/svg+xml URL. The CSP allows blob:
// images but not data: ones, so the SVG is served from a blob URL instead.
export function qrToBlobUrl(qr: string): string {
  let svg = qr;
  if (svg.startsWith('data:')) {
    svg = svg.slice(svg.indexOf(',') + 1);
    if (!svg.trimStart().startsWith('<')) svg = decodeURIComponent(svg);
  }
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}

type Enrollment = { factorId: string; qrUrl: string; secret: string };

export function SetupAuthenticator() {
  const supabase = useSupabase();
  const { refresh } = useSession();
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const url = enrollment?.qrUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [enrollment]);

  async function start() {
    setBusy(true);
    setError(null);
    // Only one factor is allowed per user, so remove an abandoned, unverified one first.
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) return fail(listError.message);
    for (const f of factors.all) {
      if (f.status !== 'verified') {
        const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
        if (error) return fail(error.message);
      }
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Authenticator app',
    });
    if (error) return fail(error.message);
    setEnrollment({ factorId: data.id, qrUrl: qrToBlobUrl(data.totp.qr_code), secret: data.totp.secret });
    setBusy(false);
  }

  function fail(message: string) {
    setError(`Could not set up the authenticator: ${message}`);
    setBusy(false);
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!enrollment) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: enrollment.factorId,
      code,
    });
    setBusy(false);
    if (error) {
      setError('That code did not work. Check the app and try the newest code.');
      return;
    }
    await refresh();
  }

  return (
    <Page title="Set up your authenticator app">
      <p>Crinkl needs a code from your phone every time you sign in. This keeps client records safe.</p>
      {!enrollment ? (
        <>
          <ol>
            <li>Install an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li>
            <li>Tap Start below.</li>
          </ol>
          <ErrorMessage message={error} />
          <button type="button" className="primary" onClick={() => void start()} disabled={busy}>
            {busy ? 'Starting…' : 'Start'}
          </button>
        </>
      ) : (
        <form onSubmit={(e) => void verify(e)} className="stack">
          <p>In the app, add an account and scan this code.</p>
          <img className="qr" src={enrollment.qrUrl} alt="QR code for your authenticator app" />
          <details>
            <summary>Can't scan? Type this key instead</summary>
            <code className="secret">{enrollment.secret}</code>
          </details>
          <CodeInput value={code} onChange={setCode} />
          <ErrorMessage message={error} />
          <button type="submit" className="primary" disabled={busy || code.length !== 6}>
            {busy ? 'Checking…' : 'Confirm code'}
          </button>
        </form>
      )}
      <SignOutLink />
    </Page>
  );
}
