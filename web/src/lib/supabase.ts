import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createContext, useContext } from 'react';
import type { Database } from './types';

export type Supabase = SupabaseClient<Database>;

export const BUCKET = 'receipts';

// web/CLAUDE.md: signed URLs expire in 300 seconds or less.
export const SIGNED_URL_SECONDS = 300;

export function createSupabase(): Supabase {
  // Only the publishable (anon) key. RLS with aal2 is what protects data.
  return createClient<Database>(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_ANON_KEY,
  );
}

export const SupabaseContext = createContext<Supabase | null>(null);

export function useSupabase(): Supabase {
  const client = useContext(SupabaseContext);
  if (!client) throw new Error('SupabaseContext is missing');
  return client;
}
