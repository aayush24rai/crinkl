import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ErrorMessage, Page } from '../ui';
import { ROUTE_FOR, useSession, type SessionState } from './session';

type Kind = SessionState['kind'];

// Renders children only in the allowed states; otherwise sends the user to the
// step they are on. Tenant routes allow only 'ready' (aal2, password changed,
// firm member). The UI is not the guard (RLS is), but it never shows tenant
// pages to a session that hasn't reached aal2.
export function RequireState({ allow, children }: { allow: Kind[]; children: ReactNode }) {
  const { state, refresh } = useSession();
  if (allow.includes(state.kind)) return <>{children}</>;
  if (state.kind === 'loading') return <Page title="Loading…" />;
  if (state.kind === 'error') {
    return (
      <Page title="Something went wrong">
        <ErrorMessage message={state.message} />
        <button type="button" onClick={() => void refresh()}>
          Try again
        </button>
      </Page>
    );
  }
  if (state.kind === 'ready') return <Navigate to="/clients" replace />;
  return <Navigate to={ROUTE_FOR[state.kind]} replace />;
}
