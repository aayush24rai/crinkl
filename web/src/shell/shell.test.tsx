import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LANG_KEY } from '../i18n/I18nProvider';
import { CLIENT_ID, fakeSupabase, FIRM_ID } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { initials } from './AccountMenu';
import { RECENT_KEY } from './clientPicker';
import { addTarget } from './nav';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const SAMPLE_CLIENTS = [
  { id: CLIENT_ID, firm_id: FIRM_ID, name: 'Sample Client', created_by: 'u', created_at: '2026-11-29T00:00:00Z' },
  {
    id: '00000000-0000-4000-8000-0000000000c2',
    firm_id: FIRM_ID,
    name: 'Other Client',
    created_by: 'u',
    created_at: '2026-11-29T00:00:00Z',
  },
];

const withClients = () => fakeSupabase({}, { clients: () => ({ data: SAMPLE_CLIENTS, error: null }) });
const sidebar = () => screen.getByRole('navigation', { name: 'Main' });
const tabs = () => screen.getByRole('navigation', { name: 'Main tabs' });
const current = (nav: HTMLElement) =>
  within(nav)
    .queryAllByRole('link')
    .filter((a) => a.getAttribute('aria-current') === 'page')
    .map((a) => a.getAttribute('href'));

async function shellAt(path: string, fake = fakeSupabase()) {
  const view = renderWith(fake, path);
  await screen.findByRole('navigation', { name: 'Main' });
  return view;
}

describe('nav', () => {
  test.each([
    ['/clients', ['/clients'], ['/clients']],
    [`/clients/${CLIENT_ID}/capture`, ['/clients'], ['/clients']],
    ['/archive', ['/archive'], ['/archive']],
    ['/receipts/00000000-0000-4000-8000-0000000000a1', ['/archive'], ['/archive']],
    ['/statements', ['/statements'], ['/more']],
    ['/reconcile', ['/reconcile'], ['/more']],
    ['/reports', ['/reports'], ['/more']],
    ['/settings', ['/settings'], ['/more']],
    ['/account/password', ['/settings'], ['/more']],
    ['/help', ['/help'], ['/more']],
    ['/licenses', ['/help'], ['/more']],
    ['/more', [], ['/more']],
  ])('on %s the active sidebar item is %j and the active tab %j', async (path, side, tab) => {
    const fake = path.startsWith('/receipts/')
      ? fakeSupabase({}, { receipts: () => ({ data: null, error: null }) })
      : fakeSupabase();
    await shellAt(path, fake);
    expect(current(sidebar())).toEqual(side);
    expect(current(tabs())).toEqual(tab);
  });

  test('the sidebar lists the sections in order, with Soon on what is not built', async () => {
    await shellAt('/clients');
    const names = within(sidebar())
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]);
    expect(names).toEqual([
      ['Home', '/'],
      ['Clients', '/clients'],
      ['Receipts', '/archive'],
      ['Statements Soon', '/statements'],
      ['Reconcile Soon', '/reconcile'],
      ['Reports Soon', '/reports'],
      ['Exports', '/archive'],
      ['Settings', '/settings'],
      ['Help & licenses', '/help'],
    ]);
    const tabNames = within(tabs())
      .getAllByRole('link')
      .map((a) => a.textContent);
    expect(tabNames).toEqual(['Home', 'Clients', 'Add', 'Receipts', 'More']);
    // One logo in the sidebar and one in the phone top bar; CSS shows one of them.
    for (const logo of screen.getAllByRole('link', { name: 'Crinkl home' })) expect(logo.getAttribute('href')).toBe('/');
  });

  test('Add goes to the route client, else to the client list', async () => {
    expect(addTarget(`/clients/${CLIENT_ID}/capture`)).toBe(`/clients/${CLIENT_ID}/capture`);
    expect(addTarget('/clients')).toBe('/clients');
    expect(addTarget('/archive')).toBe('/clients');
    expect(addTarget('/receipts/r1')).toBe('/clients');
    await shellAt(`/clients/${CLIENT_ID}/capture`);
    expect(screen.getByRole('link', { name: 'Add receipts' }).getAttribute('href')).toBe(`/clients/${CLIENT_ID}/capture`);
    expect(within(tabs()).getByRole('link', { name: 'Add' }).getAttribute('href')).toBe(`/clients/${CLIENT_ID}/capture`);
    cleanup();
    await shellAt('/settings');
    expect(screen.getByRole('link', { name: 'Add receipts' }).getAttribute('href')).toBe('/clients');
    expect(within(tabs()).getByRole('link', { name: 'Add' }).getAttribute('href')).toBe('/clients');
  });
});

describe('search', () => {
  test('the field is not editable and says Coming soon', async () => {
    await shellAt('/clients');
    const field = screen.getByRole('searchbox', { name: 'Search' }) as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.getAttribute('aria-disabled')).toBe('true');
    expect(field.placeholder).toBe('Search receipts, vendors, clients');
    expect(field.tabIndex).toBe(0);
    const hint = document.getElementById(field.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toBe('Coming soon');
    expect(screen.getByRole('button', { name: 'Search (coming soon)' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('account menu', () => {
  test('it holds Language and Sign out, and Sign out signs out locally, then refreshes', async () => {
    const fake = fakeSupabase();
    await shellAt('/clients', fake);
    const button = screen.getByRole('button', { name: 'Account' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(button.getAttribute('aria-controls') ?? '')!;
    expect(within(panel).getByRole('group', { name: 'Language' })).toBeTruthy();
    expect(within(panel).getByRole('radio', { name: 'English' })).toHaveProperty('checked', true);
    expect(within(panel).getByRole('radio', { name: 'Español' })).toHaveProperty('checked', false);
    const before = fake.auth.getSession.mock.calls.length;
    fireEvent.click(within(panel).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' }));
    expect(fake.auth.signOut).toHaveBeenCalledTimes(1);
    // Then refresh() re-reads the session, after the sign-out call.
    await waitFor(() => expect(fake.auth.getSession.mock.calls.length).toBeGreaterThan(before));
    const signOutAt = fake.auth.signOut.mock.invocationCallOrder[0]!;
    expect(fake.auth.getSession.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(signOutAt);
  });

  test('choosing Español switches the shell and saves it; Escape closes the menu', async () => {
    await shellAt('/clients');
    const button = screen.getByRole('button', { name: 'Account' });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('radio', { name: 'Español' }));
    expect(localStorage.getItem(LANG_KEY)).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(screen.getByRole('navigation', { name: 'Principal' })).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Inicio' })).toBeTruthy();
    const cuenta = screen.getByRole('button', { name: 'Cuenta' });
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Español' }), { key: 'Escape' });
    expect(cuenta.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(cuenta);
  });

  test('the initials are the first two letters of the email local part', () => {
    expect(initials('staff@example.test')).toBe('ST');
    expect(initials('j.doe@example.test')).toBe('JD');
    expect(initials('a@example.test')).toBe('A');
    expect(initials('12@example.test')).toBe('');
    expect(initials(undefined)).toBe('');
  });
});

describe('client switcher', () => {
  const queriedClients = (fake: ReturnType<typeof fakeSupabase>) => fake.queries.filter((q) => q.table === 'clients');
  const OTHER_ID = '00000000-0000-4000-8000-0000000000c2';
  const listbox = () => screen.getByRole('listbox', { name: 'Choose a client' });
  const optionNames = () => within(listbox()).queryAllByRole('option').map((o) => o.textContent);
  const field = () => screen.getByRole('combobox', { name: 'Find a client' });
  const activeOption = () => document.getElementById(field().getAttribute('aria-activedescendant') ?? '')?.textContent;
  const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
  const key = (k: string) => fireEvent.keyDown(field(), { key: k });

  async function openAt(path: string, fake = withClients()) {
    await shellAt(path, fake);
    const button = await screen.findByRole('button', { name: /^(All clients|Client: .+)$/ });
    fireEvent.click(button);
    await within(listbox()).findAllByRole('option', { name: 'Other Client' });
    return { button, fake };
  }

  test('it says All clients, loads nothing until opened, then uses the Clients page query', async () => {
    const fake = withClients();
    await shellAt('/settings', fake);
    const button = screen.getByRole('button', { name: 'All clients' });
    await new Promise((r) => setTimeout(r, 20));
    expect(queriedClients(fake)).toHaveLength(0);
    fireEvent.click(button);
    await within(listbox()).findByRole('option', { name: 'Other Client' });
    expect(queriedClients(fake)).toHaveLength(1);
    expect(queriedClients(fake)[0]!.ops).toEqual([
      { op: 'select', args: ['*'] },
      { op: 'order', args: ['name'] },
    ]);
    // Opening puts focus in the filter field, a combobox that controls the listbox.
    expect(document.activeElement).toBe(field());
    expect(field().getAttribute('aria-controls')).toBe(listbox().id);
    expect(field().getAttribute('aria-expanded')).toBe('true');
    expect(field().getAttribute('aria-autocomplete')).toBe('list');
    expect(optionNames()).toEqual(['All clients', 'Sample Client', 'Other Client']);
    fireEvent.click(within(listbox()).getByRole('option', { name: 'Other Client' }));
    // It went to that client's page: the switcher now names it, closed, with focus on it.
    const named = await screen.findByRole('button', { name: 'Client: Other Client' });
    expect(named.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(named);
  });

  test('on a client route it shows the client name and marks it current', async () => {
    await openAt(`/clients/${CLIENT_ID}/capture`);
    const button = screen.getByRole('button', { name: 'Client: Sample Client' });
    expect(button.textContent).toBe('Sample Client');
    const current = within(listbox())
      .getAllByRole('option')
      .filter((o) => o.getAttribute('aria-current') === 'true')
      .map((o) => o.textContent);
    // Once in Recent (just opened) and once in the full list.
    expect(current).toEqual(['Sample Client', 'Sample Client']);
  });

  test('typing filters by name, ignoring case and accents, without another query', async () => {
    const accented = { ...SAMPLE_CLIENTS[0]!, id: '00000000-0000-4000-8000-0000000000c3', name: 'José Núñez Bakery' };
    const fake = fakeSupabase({}, { clients: () => ({ data: [...SAMPLE_CLIENTS, accented], error: null }) });
    await openAt('/settings', fake);
    type('OTH');
    expect(optionNames()).toEqual(['Other Client']);
    expect(screen.getByRole('status').textContent).toBe('Results: 1');
    type('jose nun');
    expect(optionNames()).toEqual(['José Núñez Bakery']);
    type('  client ');
    expect(optionNames()).toEqual(['Sample Client', 'Other Client']);
    type('zzz');
    expect(optionNames()).toEqual([]);
    expect(screen.getByText('No clients match.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Results: 0');
    expect(field().hasAttribute('aria-activedescendant')).toBe(false);
    type('');
    expect(optionNames()).toEqual(['All clients', 'Sample Client', 'Other Client', 'José Núñez Bakery']);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(queriedClients(fake)).toHaveLength(1);
  });

  test('arrows move the active option and wrap, Enter picks it, Escape closes', async () => {
    const { button } = await openAt('/settings');
    expect(activeOption()).toBe('All clients');
    expect(within(listbox()).getByRole('option', { name: 'All clients' }).getAttribute('aria-selected')).toBe('true');
    key('ArrowDown');
    expect(activeOption()).toBe('Sample Client');
    key('ArrowDown');
    key('ArrowDown');
    expect(activeOption()).toBe('All clients'); // wrapped past the end
    key('ArrowUp');
    expect(activeOption()).toBe('Other Client'); // wrapped past the start
    type('sam');
    expect(activeOption()).toBe('Sample Client'); // typing resets to the first match
    key('Escape');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);

    fireEvent.click(button);
    expect(document.activeElement).toBe(field());
    expect((field() as HTMLInputElement).value).toBe(''); // a new opening starts unfiltered
    key('ArrowUp');
    key('Enter');
    const named = await screen.findByRole('button', { name: 'Client: Other Client' });
    expect(document.activeElement).toBe(named);
  });

  test('Enter on All clients goes to the client list', async () => {
    await openAt(`/clients/${CLIENT_ID}/capture`);
    key('Enter');
    expect(await screen.findByRole('button', { name: 'All clients' })).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 1, name: 'Clients' })).toBeTruthy();
  });

  test('recently opened clients come first, newest first, and unknown IDs are skipped', async () => {
    localStorage.setItem(RECENT_KEY, JSON.stringify([OTHER_ID, '00000000-0000-4000-8000-00000000dead']));
    await openAt('/settings');
    const recent = screen.getByRole('group', { name: 'Recent' });
    expect(within(recent).getAllByRole('option').map((o) => o.textContent)).toEqual(['Other Client']);
    expect(optionNames()).toEqual(['All clients', 'Other Client', 'Sample Client', 'Other Client']);
    expect(screen.getByRole('group', { name: 'Clients' })).toBeTruthy();
    // Opening a client records it, newest first; only IDs are stored.
    fireEvent.click(within(screen.getByRole('group', { name: 'Clients' })).getByRole('option', { name: 'Sample Client' }));
    await screen.findByRole('button', { name: 'Client: Sample Client' });
    const stored = localStorage.getItem(RECENT_KEY) ?? '';
    expect(JSON.parse(stored)).toEqual([CLIENT_ID, OTHER_ID, '00000000-0000-4000-8000-00000000dead']);
    expect(stored).not.toContain('Sample');
    fireEvent.click(screen.getByRole('button', { name: 'Client: Sample Client' }));
    const reopened = await screen.findByRole('group', { name: 'Recent' });
    expect(within(reopened).getAllByRole('option').map((o) => o.textContent)).toEqual(['Sample Client', 'Other Client']);
  });

  test('a route with a client records it even without opening the switcher', async () => {
    await shellAt(`/clients/${OTHER_ID}/capture`, withClients());
    await screen.findByRole('button', { name: 'Client: Other Client' });
    expect(JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([OTHER_ID]);
  });

  test('a client ID the loaded list does not have is never recorded', async () => {
    const fake = withClients();
    await shellAt('/clients/00000000-0000-4000-8000-00000000dead/capture', fake);
    await screen.findByRole('button', { name: 'Client' });
    expect(queriedClients(fake).length).toBeGreaterThan(0);
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  test('the active option keeps its own id while filtering, and hover makes an option active', async () => {
    await openAt('/settings');
    const first = field().getAttribute('aria-activedescendant');
    type('oth');
    // A different first option is a different id, so screen readers announce it.
    expect(activeOption()).toBe('Other Client');
    expect(field().getAttribute('aria-activedescendant')).not.toBe(first);
    type('');
    fireEvent.mouseMove(within(listbox()).getByRole('option', { name: 'Sample Client' }));
    expect(activeOption()).toBe('Sample Client');
  });

  test('with no clients, typing shows only "No clients yet."', async () => {
    const fake = fakeSupabase({}, { clients: () => ({ data: [], error: null }) });
    await shellAt('/settings', fake);
    fireEvent.click(screen.getByRole('button', { name: 'All clients' }));
    await screen.findByText('No clients yet.');
    type('a');
    expect(screen.queryByText('No clients match.')).toBeNull();
    expect(screen.getByText('No clients yet.')).toBeTruthy();
  });

  test('it filters 150 clients', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      ...SAMPLE_CLIENTS[0]!,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `Synthetic Client ${i}`,
    }));
    const fake = fakeSupabase({}, { clients: () => ({ data: [...SAMPLE_CLIENTS, ...many], error: null }) });
    await openAt('/settings', fake);
    expect(optionNames()).toHaveLength(1 + 152);
    type('client 14');
    expect(optionNames()).toEqual(['Synthetic Client 14', ...Array.from({ length: 10 }, (_, i) => `Synthetic Client 14${i}`)]);
    key('End'); // not a list key: the caret moves, the active option stays
    expect(activeOption()).toBe('Synthetic Client 14');
  });

  test('a load error is shown, not hidden', async () => {
    const fake = fakeSupabase({}, { clients: () => ({ data: null, error: { message: 'permission denied' } }) });
    await shellAt('/settings', fake);
    fireEvent.click(screen.getByRole('button', { name: 'All clients' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load clients.');
  });
});

describe('new pages', () => {
  // The session check itself reads firm_members; nothing else may be queried.
  const onlySessionCalls = (fake: ReturnType<typeof fakeSupabase>) => {
    expect(fake.queries.map((q) => q.table)).toEqual(['firm_members']);
    expect(fake.storage.createSignedUrl).not.toHaveBeenCalled();
    expect(fake.storage.createSignedUrls).not.toHaveBeenCalled();
  };

  test.each([
    ['/statements', 'Statements', 'Statements and receipts, matched for you', true],
    ['/reconcile', 'Reconcile', 'Close out each month with nothing left to chase', true],
    ['/reports', 'Reports', 'See where the money went', false],
  ])('%s is a Coming soon page with no queries', async (path, title, headline, computer) => {
    const fake = fakeSupabase();
    await shellAt(path, fake);
    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(within(main).getByRole('heading', { level: 2, name: headline })).toBeTruthy();
    expect(within(main).getByText('Coming soon')).toBeTruthy();
    expect(within(main).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(within(main).queryByText('Works best on a computer.') !== null).toBe(computer);
    expect(within(main).getByRole('link', { name: 'Go to exports' }).getAttribute('href')).toBe('/archive');
    await new Promise((r) => setTimeout(r, 20));
    onlySessionCalls(fake);
  });

  test('the Statements picture is hidden from screen readers', async () => {
    await shellAt('/statements');
    const art = document.querySelector('.soon-art');
    expect(art?.getAttribute('aria-hidden')).toBe('true');
    expect(art?.textContent).toContain('$212.40');
  });

  test('Settings switches the language with radios and links to Change password', async () => {
    const fake = fakeSupabase();
    await shellAt('/settings', fake);
    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: 'Settings' })).toBeTruthy();
    expect(within(main).getByRole('link', { name: 'Change password' }).getAttribute('href')).toBe('/account/password');
    expect(within(main).getByRole('heading', { name: 'Firm and staff' })).toBeTruthy();
    fireEvent.click(within(main).getByRole('radio', { name: 'Español' }));
    expect(within(main).getByRole('heading', { level: 1, name: 'Configuración' })).toBeTruthy();
    expect(localStorage.getItem(LANG_KEY)).toBe('es');
    onlySessionCalls(fake);
  });

  test('More lists the rest, each row a link', async () => {
    await shellAt('/more');
    const main = screen.getByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: 'More' })).toBeTruthy();
    expect(
      within(main)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['Statements Soon', '/statements'],
      ['Reconcile Soon', '/reconcile'],
      ['Reports Soon', '/reports'],
      ['Exports', '/archive'],
      ['Settings', '/settings'],
      ['Help & licenses', '/help'],
    ]);
  });

  test('the new pages need an aal2 session', async () => {
    renderWith(fakeSupabase({ aal: 'aal1' }), '/statements');
    expect(await screen.findByRole('heading', { level: 1, name: 'Enter your code' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
