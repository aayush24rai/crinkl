import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from './auth/session';
import { useSupabase } from './lib/supabase';

export function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="page">
      <h1>{title}</h1>
      {children}
    </main>
  );
}

export function ErrorMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="error" role="alert">
      {message}
    </p>
  );
}

// Header for signed-in, fully set-up users.
export function AppShell({ children }: { children: ReactNode }) {
  const supabase = useSupabase();
  const { refresh } = useSession();
  async function signOut() {
    await supabase.auth.signOut({ scope: 'local' });
    await refresh();
  }
  return (
    <>
      <header className="topbar">
        <Link to="/clients" className="brand">
          Crinkl
        </Link>
        <nav>
          <Link to="/clients">Clients</Link>
          <Link to="/archive">Receipts</Link>
          <Link to="/account/password">Password</Link>
          <Link to="/help">Help</Link>
          <button type="button" className="link" onClick={() => void signOut()}>
            Sign out
          </button>
        </nav>
      </header>
      {children}
    </>
  );
}
