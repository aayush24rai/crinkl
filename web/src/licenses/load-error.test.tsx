import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { fakeSupabase } from '../test/fakeSupabase';
import { renderWith } from '../test/render';

afterEach(cleanup);

// The lazy chunk fails to load, as it would offline or after a redeploy.
vi.mock('./LicensesPage', () => {
  throw new Error('chunk failed to load');
});

test('a Licenses page that fails to load shows a message, not a blank app', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderWith(fakeSupabase({ signedIn: false }), '/licenses');
  expect(await screen.findByRole('heading', { level: 1, name: "This page didn't load" })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toBe('Check your connection, then reload the page.');
});
