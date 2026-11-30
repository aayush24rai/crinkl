import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSupabase, type Supabase } from '../lib/supabase';

// Where a signed-in user stands on the way to tenant data. See the table in
// docs/tasks/2026-11-29-pilot-web-ui.md. password_changed_at is a usability gate
// only (user_metadata is user-writable); RLS with aal2 and membership is the boundary.
export type SessionState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'signed-out' }
  | { kind: 'needs-enroll' }
  | { kind: 'needs-verify'; factorId: string }
  | { kind: 'needs-password' }
  | { kind: 'no-firm' }
  | { kind: 'ready'; firmIds: string[] };

export const ROUTE_FOR: Record<Exclude<SessionState['kind'], 'loading' | 'error' | 'ready'>, string> = {
  'signed-out': '/sign-in',
  'needs-enroll': '/setup/authenticator',
  'needs-verify': '/verify',
  'needs-password': '/setup/password',
  'no-firm': '/waiting',
};

export async function computeSessionState(supabase: Supabase): Promise<SessionState> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return { kind: 'error', message: sessionError.message };
  const session = sessionData.session;
  if (!session) return { kind: 'signed-out' };

  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
  if (factorsError) return { kind: 'error', message: factorsError.message };
  const verified = factors.all.find((f) => f.factor_type === 'totp' && f.status === 'verified');
  if (!verified) return { kind: 'needs-enroll' };

  const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) return { kind: 'error', message: aalError.message };
  if (aal.currentLevel !== 'aal2') return { kind: 'needs-verify', factorId: verified.id };

  if (!session.user.user_metadata?.password_changed_at) return { kind: 'needs-password' };

  const { data: members, error: membersError } = await supabase
    .from('firm_members')
    .select('firm_id')
    .eq('user_id', session.user.id);
  if (membersError) return { kind: 'error', message: membersError.message };
  if (members.length === 0) return { kind: 'no-firm' };
  return { kind: 'ready', firmIds: members.map((m) => m.firm_id) };
}

function loadSessionState(supabase: Supabase): Promise<SessionState> {
  return computeSessionState(supabase).catch(() => ({
    kind: 'error' as const,
    message: 'Could not reach the server. Check your connection.',
  }));
}

type SessionContextValue = { state: SessionState; refresh: () => Promise<void> };

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const supabase = useSupabase();
  const [state, setState] = useState<SessionState>({ kind: 'loading' });
  const latest = useRef(0);

  // Auth events re-run the check in the background (token refresh, tab shown
  // again after the camera). Only the newest result counts, and a network error
  // doesn't throw a ready user out of a page they're working on. A real change
  // (signed out, aal1, no membership) still applies.
  const load = useCallback(async () => {
    const run = ++latest.current;
    const next = await loadSessionState(supabase);
    if (run !== latest.current) return;
    setState((prev) => (next.kind === 'error' && prev.kind === 'ready' ? prev : next));
  }, [supabase]);

  useEffect(() => {
    // Calling Supabase inside the auth callback can deadlock, so defer the refresh.
    const { data } = supabase.auth.onAuthStateChange(() => {
      setTimeout(() => void load(), 0);
    });
    const first = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(first);
      data.subscription.unsubscribe();
    };
  }, [supabase, load]);

  return <SessionContext.Provider value={{ state, refresh: load }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is missing');
  return value;
}
