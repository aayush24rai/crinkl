import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import { useSupabase } from '../lib/supabase';
import type { Client } from '../lib/types';
import { Icon } from './icons';
import { routeClientId } from './nav';
import { useDisclosure } from './useDisclosure';

// "All clients", or the route's client. It loads the list with the Clients page's
// own RLS-scoped select, only when opened or when the route names a client.
export function ClientSwitcher() {
  const supabase = useSupabase();
  const { t } = useT();
  const { pathname } = useLocation();
  const clientId = routeClientId(pathname);
  const menu = useDisclosure();
  const [clients, setClients] = useState<Client[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void supabase
      .from('clients')
      .select('*')
      .order('name')
      .then(({ data, error }) => {
        setFailed(Boolean(error));
        if (!error) setClients(data);
      });
  }, [supabase]);

  useEffect(() => {
    if (clientId) load();
  }, [clientId, load]);

  const current = clientId ? clients?.find((c) => c.id === clientId) : undefined;
  const label = !clientId
    ? t('switcher.all')
    : (current?.name ?? (clients === null && !failed ? t('switcher.loading') : t('switcher.client')));

  return (
    <div className="shell-popover" {...menu.rootProps}>
      <button
        {...menu.buttonProps}
        className="shell-switcher"
        aria-label={current ? t('switcher.current', { name: current.name }) : undefined}
        onClick={() => {
          if (!menu.open) load();
          menu.buttonProps.onClick();
        }}
      >
        <span className="shell-switcher-label">{label}</span>
        <Icon name="chevron" size={16} />
      </button>
      <div id={menu.panelId} className="shell-menu" hidden={!menu.open}>
        <ul aria-label={t('switcher.choose')}>
          <li>
            <Link to="/clients" onClick={menu.closeAndFocus} aria-current={clientId ? undefined : 'true'}>
              {t('switcher.all')}
            </Link>
          </li>
          {clients?.map((c) => (
            <li key={c.id}>
              <Link
                to={`/clients/${encodeURIComponent(c.id)}/capture`}
                onClick={menu.closeAndFocus}
                aria-current={c.id === clientId ? 'true' : undefined}
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
        {failed && <p role="alert">{t('switcher.error')}</p>}
        {!failed && clients === null && <p>{t('switcher.loading')}</p>}
        {!failed && clients?.length === 0 && <p>{t('switcher.empty')}</p>}
      </div>
    </div>
  );
}
