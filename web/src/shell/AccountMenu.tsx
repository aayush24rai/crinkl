import { useEffect, useState } from 'react';
import { useSession } from '../auth/session';
import { useT } from '../i18n/I18nProvider';
import { useSupabase } from '../lib/supabase';
import { Icon } from './icons';
import { LanguageChoice } from './LanguageChoice';
import { useDisclosure } from './useDisclosure';

// The first two letters of the email's local part, uppercased.
export function initials(email: string | undefined): string {
  return (email?.split('@')[0] ?? '').replace(/\P{L}/gu, '').slice(0, 2).toUpperCase();
}

export function AccountMenu() {
  const supabase = useSupabase();
  const { refresh } = useSession();
  const { t } = useT();
  const menu = useDisclosure();
  const [letters, setLetters] = useState('');

  // getSession reads the session stored on this device. It only makes a request to
  // refresh an expired token, which SessionProvider has just done if needed.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setLetters(initials(data.session?.user.email)));
  }, [supabase]);

  async function signOut() {
    await supabase.auth.signOut({ scope: 'local' });
    await refresh();
  }

  return (
    <div className="shell-popover" {...menu.rootProps}>
      <button {...menu.buttonProps} className="shell-avatar" aria-label={t('account.label')}>
        <span className="shell-avatar-circle">{letters || <Icon name="person" size={20} />}</span>
      </button>
      <div id={menu.panelId} className="shell-menu shell-menu-end" hidden={!menu.open}>
        <LanguageChoice />
        <button type="button" className="shell-menu-item" onClick={() => void signOut()}>
          {t('account.signOut')}
        </button>
      </div>
    </div>
  );
}
