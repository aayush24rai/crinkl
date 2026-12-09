import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { fakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';

afterEach(cleanup);

const SECTIONS = [
  'Taking good photos',
  'Check every field before you confirm',
  'Download for a spreadsheet',
  'What Crinkl stores',
  'Where it is stored',
  'Who can see it',
  'No AI or outside services',
  'Keep the paper receipts',
  'Help with your account',
  'Open-source software',
];

describe('help page', () => {
  test('a signed-in user sees every section inside the header and nav', async () => {
    renderWith(fakeSupabase(), '/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    for (const name of SECTIONS) expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    // The page shows before the session check ends; the shell follows once it is ready.
    fireEvent.click(await screen.findByRole('button', { name: 'Account' }));
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  test('it says iPhone photos work in Chrome, Edge and Safari, and what to do in Firefox', async () => {
    renderWith(fakeSupabase(), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    expect(screen.getByText(/iPhone \(HEIC\) photos work in Chrome, Edge and Safari/)).toBeTruthy();
    expect(
      screen.getByText(/like Firefox, set the iPhone to Most Compatible: open the Settings app, then Camera, then Formats\./),
    ).toBeTruthy();
  });

  test('it says to check the photo itself before confirming', async () => {
    renderWith(fakeSupabase(), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    expect(screen.getByText(/It must show the whole receipt, and every number must be readable/)).toBeTruthy();
    expect(screen.getByText(/Keep cards and other papers out of the photo/)).toBeTruthy();
  });

  test('it says only the outlined part is kept, or the whole photo when the receipt is not found', async () => {
    renderWith(fakeSupabase(), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    expect(screen.getByText(/it keeps only the outlined part[\s\S]*the whole photo is kept/)).toBeTruthy();
  });

  test('the nav links to it', async () => {
    renderWith(fakeSupabase(), '/clients');
    await screen.findByRole('heading', { level: 1, name: 'Clients' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Help & licenses' }).getAttribute('href')).toBe('/help');
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help');
  });

  test('it loads signed out, without queries or redirect', async () => {
    const fake = fakeSupabase({ signedIn: false });
    renderWith(fake, '/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    for (const name of SECTIONS) expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    // Wait for the session check to finish, then make sure we stayed put.
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Crinkl' }).getAttribute('href')).toBe('/clients');
    expect(fake.from).not.toHaveBeenCalled();
  });

  test('the sign-in screen links to it', async () => {
    renderWith(fakeSupabase({ signedIn: false }), '/sign-in');
    await screen.findByRole('heading', { level: 1, name: 'Sign in to Crinkl' });
    expect(screen.getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help');
  });

  test.each([
    ['the code-entry screen', { aal: 'aal1' as const }, {}, 'Enter your code'],
    ['the waiting screen', {}, { firm_members: () => ({ data: [], error: null }) }, 'Almost ready'],
  ])('%s links to it and names no "owner"', async (_name, auth, tables, heading) => {
    const view = renderWith(fakeSupabase(auth, tables), '/clients');
    await screen.findByRole('heading', { level: 1, name: heading });
    expect(screen.getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help');
    expect(view.container.textContent).toMatch(/the person who set up your Crinkl account/);
    expect(view.container.textContent).not.toMatch(/\bowner\b/i);
  });

  test('the code-entry screen\'s Help link opens the page, without the nav', async () => {
    renderWith(fakeSupabase({ aal: 'aal1' }), '/verify');
    await screen.findByRole('heading', { level: 1, name: 'Enter your code' });
    fireEvent.click(screen.getByRole('link', { name: 'Help' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  test('the text has no email address, phone number or URL', async () => {
    const view = renderWith(fakeSupabase({ signedIn: false }), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    const text = view.container.textContent ?? '';
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/);
    expect(text).not.toMatch(/https?:|www\.|\b[a-z0-9-]+\.(com|co|org|net|io|dev|app)\b/i);
  });
});
