import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { SessionProvider } from './auth/session';
import { I18nProvider } from './i18n/I18nProvider';
import { createSupabase, SupabaseContext } from './lib/supabase';
import './theme/tokens.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <SupabaseContext.Provider value={createSupabase()}>
        <SessionProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </SessionProvider>
      </SupabaseContext.Provider>
    </I18nProvider>
  </StrictMode>,
);
