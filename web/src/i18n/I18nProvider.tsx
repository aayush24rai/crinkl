import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en, type MessageKey } from './en';
import { es } from './es';

export type Lang = 'en' | 'es';
type Vars = Record<string, string | number>;

const MESSAGES: Record<Lang, Record<MessageKey, string>> = { en, es };
export const LANG_KEY = 'crinkl.lang';

// Fills `{name}` placeholders. A missing var leaves the placeholder visible.
export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

// The saved choice if it's valid, else the browser language: any es* is Spanish.
// localStorage can throw (private mode, blocked storage): then it's the browser's.
export function detectLang(): Lang {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANG_KEY);
  } catch {
    // fall through to the browser language
  }
  if (stored === 'en' || stored === 'es') return stored;
  return navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

type I18n = { lang: Lang; setLang: (lang: Lang) => void };
const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // not saved; the choice lasts until reload
    }
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useT needs an I18nProvider');
  return ctx;
}

export function useT() {
  const { lang } = useI18n();
  const t = useCallback((key: MessageKey, vars?: Vars) => interpolate(MESSAGES[lang][key], vars), [lang]);
  return { t, lang };
}

export function useSetLang() {
  return useI18n().setLang;
}
