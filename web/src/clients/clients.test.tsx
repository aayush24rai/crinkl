import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { CHECK_FAILED_MESSAGE } from '../lib/errors';
import { fakeSupabase, type Op, type Result } from '../test/fakeSupabase';
import { renderWith } from '../test/render';

afterEach(cleanup);

const isInsert = (ops: Op[]) => ops.some((o) => o.op === 'insert');

// The clients page, with an insert answer the test chooses. Synthetic values only.
async function addClient(name: string, insertResult: Result = { data: null, error: null }) {
  const fake = fakeSupabase({}, { clients: (ops) => (isInsert(ops) ? insertResult : { data: [], error: null }) });
  renderWith(fake, '/clients');
  const input = (await screen.findByLabelText('Client name')) as HTMLInputElement;
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Add client' }));
  const inserted = () =>
    fake.queries.find((q) => isInsert(q.ops))?.ops.find((o) => o.op === 'insert')!.args[0] as
      | { name: string }
      | undefined;
  return { fake, input, inserted };
}

describe('add a client', () => {
  test('the name input allows at most 200 characters', async () => {
    const { input } = await addClient('');
    expect(input.maxLength).toBe(200);
  });

  test('the name is trimmed before saving', async () => {
    const { inserted } = await addClient('  Sample Client  ');
    await waitFor(() => expect(inserted()?.name).toBe('Sample Client'));
  });

  test.each(['', '   ', '\t\n '])('a blank name (%j) shows an error and is not saved', async (name) => {
    const { fake } = await addClient(name);
    expect(await screen.findByText('Type the client name.')).toBeTruthy();
    expect(fake.queries.some((q) => isInsert(q.ops))).toBe(false);
  });

  test('a check-constraint failure shows a plain message, without the name or the database error', async () => {
    // JS trim() keeps U+0085, but the database counts it as whitespace. PostgREST
    // puts the failing row, with the typed value, in details.
    const typed = '\u0085';
    const error = {
      message: 'new row for relation "clients" violates check constraint "clients_name_length_check"',
      details: `Failing row contains (${typed}).`,
      code: '23514',
    };
    const { inserted } = await addClient(typed, { data: null, error });
    expect(await screen.findByText(CHECK_FAILED_MESSAGE)).toBeTruthy();
    expect(inserted()?.name).toBe(typed);
    expect(document.body.textContent).not.toContain(typed);
    expect(document.body.textContent).not.toContain('Failing row');
    expect(document.body.textContent).not.toContain('violates');
  });

  test('other failures keep the database message', async () => {
    await addClient('Sample Client', { data: null, error: { message: 'permission denied', code: '42501' } });
    expect(await screen.findByText('Could not add the client: permission denied')).toBeTruthy();
  });
});
