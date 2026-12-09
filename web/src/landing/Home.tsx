import { Navigate } from 'react-router-dom';
import { useSession } from '../auth/session';
import { Page } from '../ui';
import { LandingPage } from './LandingPage';

// `/`: the landing page for visitors who aren't signed in. Every other session goes
// to /clients, where the guard sends it on to its step, as before this route existed.
// While the session loads, the guard's own Loading page, so a signed-in user never
// sees the landing page flash.
export function Home() {
  const { state } = useSession();
  if (state.kind === 'loading') return <Page title="Loading…" />;
  if (state.kind === 'signed-out') return <LandingPage />;
  return <Navigate to="/clients" replace />;
}
