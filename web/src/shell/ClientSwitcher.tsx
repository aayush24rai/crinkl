import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '../i18n/I18nProvider';
import { useSupabase } from '../lib/supabase';
import type { Client } from '../lib/types';
import { matchClients, readRecent, recentClients, recordRecent, toSearchable } from './clientPicker';
import { Icon } from './icons';
import { routeClientId } from './nav';
import { useDisclosure } from './useDisclosure';

type Option = { key: string; label: string; to: string; current: boolean };
type Group = { key: string; label?: string; options: Option[] };

// "All clients", or the route's client. It loads the list with the Clients page's
// own RLS-scoped select, only when opened or when the route names a client. The
// panel is a filter field and a listbox (the WAI-ARIA combobox pattern): typing
// filters the loaded list and never queries.
export function ClientSwitcher() {
  const supabase = useSupabase();
  const { t } = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const clientId = routeClientId(pathname);
  const menu = useDisclosure();
  const [clients, setClients] = useState<Client[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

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

  // A client counts as opened when the route names it, however it got there, and
  // only once the loaded list has it (a made-up ID never takes a slot). The panel
  // reads the saved list each time it opens.
  useEffect(() => {
    if (clientId && clients?.some((c) => c.id === clientId)) recordRecent(clientId);
  }, [clientId, clients]);

  const searchable = useMemo(() => toSearchable(clients ?? []), [clients]);
  const filtering = query.trim() !== '';

  const groups = useMemo<Group[]>(() => {
    const option = (prefix: string) => (c: Client) => ({
      key: `${prefix}-${c.id}`,
      label: c.name,
      to: `/clients/${encodeURIComponent(c.id)}/capture`,
      current: c.id === clientId,
    });
    if (filtering) return [{ key: 'matches', options: matchClients(searchable, query).map(option('m')) }];
    return [
      { key: 'top', options: [{ key: 'all', label: t('switcher.all'), to: '/clients', current: !clientId }] },
      { key: 'recent', label: t('switcher.recent'), options: recentClients(clients ?? [], recent).map(option('r')) },
      { key: 'clients', label: t('switcher.allGroup'), options: (clients ?? []).map(option('c')) },
    ].filter((g) => g.options.length > 0);
  }, [filtering, searchable, query, clients, recent, clientId, t]);

  // The active option is tracked by key, so a list that reloads or filters under it
  // never swaps which client Enter picks. Gone (or never set): the first option.
  const options = groups.flatMap((g) => g.options);
  const found = options.findIndex((o) => o.key === activeKey);
  const activeIndex = found >= 0 ? found : options.length > 0 ? 0 : -1;
  const optionId = (o: Option) => `${listId}-${o.key}`;

  useEffect(() => {
    if (menu.open) inputRef.current?.focus();
  }, [menu.open]);

  function pick(o: Option) {
    navigate(o.to);
    menu.closeAndFocus();
  }

  // Escape bubbles to the disclosure, which closes and focuses the button.
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const n = options.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (n === 0) return;
      const next = options[(activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]!;
      setActiveKey(next.key);
      // Only keyboard moves scroll; a hover never moves the list under the pointer.
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const o = options[activeIndex];
      if (o) pick(o);
    }
  }

  const current = clientId ? clients?.find((c) => c.id === clientId) : undefined;
  const label = !clientId
    ? t('switcher.all')
    : (current?.name ?? (clients === null && !failed ? t('switcher.loading') : t('switcher.client')));

  // Each option's place in the flat list, for the active option and its id.
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((n, prev) => n + prev.options.length, 0));
  const renderOption = (o: Option, i: number): ReactNode => (
    <div
      key={o.key}
      id={optionId(o)}
      role="option"
      aria-selected={i === activeIndex}
      aria-current={o.current ? 'true' : undefined}
      className="shell-option"
      onMouseMove={() => setActiveKey(o.key)}
      onClick={() => pick(o)}
    >
      {o.label}
    </div>
  );

  return (
    <div className="shell-popover" {...menu.rootProps}>
      <button
        {...menu.buttonProps}
        className="shell-switcher"
        aria-label={current ? t('switcher.current', { name: current.name }) : undefined}
        onClick={() => {
          if (!menu.open) {
            load();
            setRecent(readRecent());
            setQuery('');
            setActiveKey(null);
          }
          menu.buttonProps.onClick();
        }}
      >
        <span className="shell-switcher-label">{label}</span>
        <Icon name="chevron" size={16} />
      </button>
      {/* Focus stays in the field when anything else in the panel is clicked. */}
      <div
        id={menu.panelId}
        className="shell-menu shell-picker"
        hidden={!menu.open}
        onMouseDown={(e) => {
          if (e.target !== inputRef.current) e.preventDefault();
        }}
      >
        <label className="shell-picker-field">
          <Icon name="search" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={t('switcher.find')}
            aria-expanded={menu.open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? optionId(options[activeIndex]!) : undefined}
            placeholder={t('switcher.findPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveKey(null);
            }}
            onKeyDown={onKeyDown}
          />
        </label>
        <div id={listId} role="listbox" aria-label={t('switcher.choose')} className="shell-options">
          {groups.map((g, gi) => {
            const items = g.options.map((o, oi) => renderOption(o, starts[gi]! + oi));
            if (!g.label) return items;
            return (
              <div key={g.key} role="group" aria-labelledby={`${listId}-${g.key}`}>
                <div id={`${listId}-${g.key}`} role="presentation" className="shell-option-group">
                  {g.label}
                </div>
                {items}
              </div>
            );
          })}
        </div>
        <p role="status" className="shell-visually-hidden">
          {filtering && clients ? t('switcher.results', { count: options.length }) : ''}
        </p>
        {filtering && clients && clients.length > 0 && options.length === 0 && <p>{t('switcher.noMatch')}</p>}
        {failed && <p role="alert">{t('switcher.error')}</p>}
        {!failed && clients === null && <p>{t('switcher.loading')}</p>}
        {!failed && clients?.length === 0 && <p>{t('switcher.empty')}</p>}
      </div>
    </div>
  );
}
