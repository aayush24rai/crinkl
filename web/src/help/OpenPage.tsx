import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../auth/session';
import { AppShell } from '../shell/AppShell';
import './help.css';

// For pages open without signing in (Help, Licenses): someone who lost their phone
// can't sign in to read them. They show no firm data and make no queries.
export function OpenPage({ children }: { children: ReactNode }) {
  const { state } = useSession();
  if (state.kind === 'ready') return <AppShell>{children}</AppShell>;
  return (
    <>
      {children}
      <p className="help-back">
        <Link to="/clients">Back to Crinkl</Link>
      </p>
    </>
  );
}
