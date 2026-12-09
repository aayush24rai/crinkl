import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import { SessionProvider } from '../auth/session';
import { I18nProvider } from '../i18n/I18nProvider';
import { SupabaseContext } from '../lib/supabase';
import type { FakeSupabase } from './fakeSupabase';

export function renderWith(fake: FakeSupabase, path: string, children: ReactNode = <App />) {
  return render(
    <I18nProvider>
      <SupabaseContext.Provider value={fake.client}>
        <SessionProvider>
          <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
        </SessionProvider>
      </SupabaseContext.Provider>
    </I18nProvider>,
  );
}
