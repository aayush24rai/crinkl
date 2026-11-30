import { useSupabase } from '../lib/supabase';
import { useSession } from './session';

export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label>
      6-digit code from the app
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
    </label>
  );
}

export function SignOutLink() {
  const supabase = useSupabase();
  const { refresh } = useSession();
  return (
    <p>
      <button
        type="button"
        className="link"
        onClick={() => void supabase.auth.signOut({ scope: 'local' }).then(() => refresh())}
      >
        Sign out
      </button>
    </p>
  );
}
