import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { fakeSupabase, type AuthSetup } from '../test/fakeSupabase';
import { renderWith } from '../test/render';
import { passwordProblem } from './PasswordPage';

afterEach(cleanup);

const gates: [string, AuthSetup, Record<string, () => { data: unknown; error: null }>, string][] = [
  ['signed-out', { signedIn: false }, {}, 'Sign in to Crinkl'],
  ['needs-enroll', { verifiedFactor: false, aal: 'aal1' }, {}, 'Set up your authenticator app'],
  ['needs-verify', { aal: 'aal1' }, {}, 'Enter your code'],
  ['needs-password', { passwordChanged: false }, {}, 'Choose your own password'],
  ['no-firm', {}, { firm_members: () => ({ data: [], error: null }) }, 'Almost ready'],
  ['ready', {}, {}, 'Clients'],
];

describe('route gates', () => {
  test.each(gates)('%s: /clients shows "%s"', async (_name, auth, tables, heading) => {
    const fake = fakeSupabase(auth, tables);
    renderWith(fake, '/clients');
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
  });

  test.each(['/clients', '/archive', '/receipts/x', '/clients/x/capture', '/account/password'])(
    'an aal1 session never loads tenant data on %s',
    async (path) => {
      const fake = fakeSupabase({ aal: 'aal1' });
      renderWith(fake, path);
      await screen.findByRole('heading', { level: 1, name: 'Enter your code' });
      expect(fake.from).not.toHaveBeenCalled();
    },
  );

  test('a failed membership query is shown, not hidden as an empty page', async () => {
    const fake = fakeSupabase({}, {
      firm_members: () => ({ data: null, error: { message: 'permission denied' } }) as never,
    });
    renderWith(fake, '/clients');
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'permission denied');
  });
});

describe('background session checks', () => {
  test('a network error during a background check keeps a ready user on their page', async () => {
    const fake = fakeSupabase();
    renderWith(fake, '/clients');
    await screen.findByRole('heading', { level: 1, name: 'Clients' });
    fake.auth.mfa.listFactors.mockImplementation(async () => ({ data: null, error: { message: 'offline' } }) as never);
    const calls = fake.auth.mfa.listFactors.mock.calls.length;
    act(() => fake.emitAuthEvent());
    await waitFor(() => expect(fake.auth.mfa.listFactors.mock.calls.length).toBeGreaterThan(calls));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeTruthy();
  });

  test('a session that drops to aal1 leaves the tenant pages', async () => {
    const fake = fakeSupabase();
    renderWith(fake, '/clients');
    await screen.findByRole('heading', { level: 1, name: 'Clients' });
    fake.auth.mfa.getAuthenticatorAssuranceLevel.mockImplementation(async () => ({
      data: { currentLevel: 'aal1', nextLevel: 'aal2' },
      error: null,
    }));
    act(() => fake.emitAuthEvent());
    expect(await screen.findByRole('heading', { level: 1, name: 'Enter your code' })).toBeTruthy();
  });
});

describe('authenticator setup', () => {
  test('removes an unverified factor before enrolling, and shows the QR code from a blob URL', async () => {
    const createObjectURL = vi.fn(() => 'blob:http://localhost/qr');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const fake = fakeSupabase({ verifiedFactor: false, unverifiedFactor: true, aal: 'aal1' });
    renderWith(fake, '/setup/authenticator');
    fireEvent.click(await screen.findByRole('button', { name: 'Start' }));
    const img = await screen.findByRole('img', { name: /QR code/ });
    expect(img.getAttribute('src')).toBe('blob:http://localhost/qr');
    expect(fake.log.filter((l) => l.startsWith('mfa:'))).toEqual(['mfa:unenroll:factor-unverified', 'mfa:enroll']);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe('image/svg+xml');
    expect(await blob.text()).toMatch(/^<svg/);
  });
});

describe('password change', () => {
  function fill(current: string, next: string, repeat: string) {
    const fields = document.querySelectorAll('input[type="password"]');
    fireEvent.change(fields[0]!, { target: { value: current } });
    fireEvent.change(fields[1]!, { target: { value: next } });
    fireEvent.change(fields[2]!, { target: { value: repeat } });
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
  }

  test('sends the current password, signs out other sessions, and only then sets the flag', async () => {
    const fake = fakeSupabase({ passwordChanged: false });
    renderWith(fake, '/setup/password');
    await screen.findByRole('heading', { name: 'Choose your own password' });
    fill('temporary-pass-1', 'a-new-long-password', 'a-new-long-password');
    await waitFor(() => expect(fake.auth.updateUser).toHaveBeenCalledTimes(2));
    expect(fake.auth.updateUser.mock.calls[0]![0]).toEqual({
      password: 'a-new-long-password',
      current_password: 'temporary-pass-1',
    });
    const flag = fake.auth.updateUser.mock.calls[1]![0] as { data: { password_changed_at: string } };
    expect(Number.isNaN(Date.parse(flag.data.password_changed_at))).toBe(false);
    expect(fake.log.filter((l) => l.startsWith('auth:'))).toEqual([
      'auth:updateUser',
      'auth:signOut:others',
      'auth:updateUser',
    ]);
  });

  test('if other sessions cannot be signed out, the flag is not set and the user can retry', async () => {
    const fake = fakeSupabase({ passwordChanged: false });
    fake.auth.signOut.mockImplementationOnce(async () => ({ error: { message: 'network' } }) as never);
    renderWith(fake, '/setup/password');
    await screen.findByRole('heading', { name: 'Choose your own password' });
    fill('temporary-pass-1', 'a-new-long-password', 'a-new-long-password');
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('could not be signed out'));
    expect(fake.auth.updateUser).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fake.auth.updateUser).toHaveBeenCalledTimes(2));
    expect(fake.auth.updateUser.mock.calls[1]![0]).toHaveProperty('data.password_changed_at');
  });

  test('a short or mismatched password makes no call', async () => {
    const fake = fakeSupabase();
    renderWith(fake, '/account/password');
    await screen.findByRole('heading', { name: 'Change password' });
    fill('current-password', 'short', 'short');
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('at least 12'));
    fill('current-password', 'a-new-long-password', 'a-different-password');
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('not the same'));
    expect(fake.auth.updateUser).not.toHaveBeenCalled();
  });

  test('passwordProblem rules', () => {
    expect(passwordProblem('', 'a-new-long-password', 'a-new-long-password')).toMatch(/current/);
    expect(passwordProblem('old', '12345678901', '12345678901')).toMatch(/12/);
    expect(passwordProblem('old', '123456789012', '123456789012')).toBeNull();
    expect(passwordProblem('same-password-1', 'same-password-1', 'same-password-1')).toMatch(/different/);
  });
});
