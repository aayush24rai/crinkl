import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { fakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';

afterEach(cleanup);

const SECTIONS = [
  'Taking good photos',
  'Check every field before you confirm',
  'What Crinkl stores',
  'Where it is stored',
  'Who can see it',
  'No AI or outside services',
  'Keep the paper receipts',
  'Help with your account',
];

describe('help page', () => {
  test('a signed-in user sees every section inside the header and nav', async () => {
    renderWith(fakeSupabase(), '/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    for (const name of SECTIONS) expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    // The page shows before the session check ends; the header follows once it is ready.
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  test('the nav links to it', async () => {
    renderWith(fakeSupabase(), '/clients');
    await screen.findByRole('heading', { level: 1, name: 'Clients' });
    const nav = screen.getByRole('navigation');
    expect(within(nav).getByRole('link', { name: 'Help' }).getAttribute('href')).toBe('/help');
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

  test('the text has no email address, phone number or URL', async () => {
    const view = renderWith(fakeSupabase({ signedIn: false }), '/help');
    await screen.findByRole('heading', { level: 1, name: 'Help' });
    const text = view.container.textContent ?? '';
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/);
    expect(text).not.toMatch(/https?:|www\.|\b[a-z0-9-]+\.(com|co|org|net|io|dev|app)\b/i);
  });
});
