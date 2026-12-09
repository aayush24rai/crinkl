import { cleanup, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { afterEach, describe, expect, test } from 'vitest';
import { App } from '../App';
import { fakeSupabase, type FakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';

afterEach(cleanup);

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const renderHome = (fake: FakeSupabase) =>
  renderWith(
    fake,
    '/',
    <>
      <App />
      <Path />
    </>,
  );
const path = () => screen.getByTestId('path').textContent;

const LANDING_H1 = 'Every receipt, ready at tax time.';

describe('/', () => {
  test('while the session loads it shows Loading…, not the landing page', async () => {
    const fake = fakeSupabase();
    fake.auth.getSession.mockImplementation(() => new Promise(() => {}));
    renderHome(fake);
    expect(await screen.findByRole('heading', { level: 1, name: 'Loading…' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: LANDING_H1 })).toBeNull();
    expect(path()).toBe('/');
  });

  test('signed out, it shows the landing page and makes no data call', async () => {
    const fake = fakeSupabase({ signedIn: false });
    renderHome(fake);
    expect(await screen.findByRole('heading', { level: 1, name: LANDING_H1 })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.storage.createSignedUrl).not.toHaveBeenCalled();
    expect(path()).toBe('/');
  });

  test('ready, it goes to /clients', async () => {
    renderHome(fakeSupabase());
    expect(await screen.findByRole('heading', { level: 1, name: 'Clients' })).toBeTruthy();
    expect(path()).toBe('/clients');
  });

  test('needing the MFA code, it ends on /verify', async () => {
    renderHome(fakeSupabase({ aal: 'aal1' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Enter your code' })).toBeTruthy();
    expect(path()).toBe('/verify');
  });

  test('on a session error, it ends on /clients showing Something went wrong', async () => {
    const fake = fakeSupabase({}, { firm_members: () => ({ data: null, error: { message: 'permission denied' } }) });
    renderHome(fake);
    expect(await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(path()).toBe('/clients');
  });
});
