import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { en } from './en';
import { es } from './es';
import { formatDate, formatMoney, formatNumber } from './format';
import { detectLang, I18nProvider, interpolate, LANG_KEY, useSetLang, useT } from './I18nProvider';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.lang = '';
});

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('messages', () => {
  test('es has exactly the keys of en', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });

  test('every placeholder in an en string is in its es string', () => {
    for (const [key, text] of Object.entries(en)) {
      expect(placeholders(es[key as keyof typeof es]), key).toEqual(placeholders(text));
    }
  });

  test('es.ts starts with the draft notice', async () => {
    const source = (await import('./es.ts?raw')).default;
    expect(source.split('\n')[0]).toBe('// DRAFT, pending review by a native speaker.');
  });

  test('no string is empty, and Crinkl is never translated', () => {
    for (const [key, text] of Object.entries(es)) expect(text.trim(), key).not.toBe('');
    for (const [key, text] of Object.entries(en)) {
      if (text.includes('Crinkl')) expect(es[key as keyof typeof es], key).toContain('Crinkl');
    }
  });
});

describe('interpolate', () => {
  test('fills placeholders', () => {
    expect(interpolate('Add receipts for {name} ({count})', { name: 'Sample Client', count: 3 })).toBe(
      'Add receipts for Sample Client (3)',
    );
  });

  test('a missing var leaves the placeholder visible, never undefined', () => {
    expect(interpolate('Hello {name}, {other}', { name: 'Sam' })).toBe('Hello Sam, {other}');
    expect(interpolate('Hello {name}')).toBe('Hello {name}');
  });
});

describe('detectLang', () => {
  const browser = (lang: string) => vi.spyOn(navigator, 'language', 'get').mockReturnValue(lang);

  test('a stored choice wins over the browser', () => {
    browser('en-US');
    localStorage.setItem(LANG_KEY, 'es');
    expect(detectLang()).toBe('es');
    browser('es-MX');
    localStorage.setItem(LANG_KEY, 'en');
    expect(detectLang()).toBe('en');
  });

  test('with nothing stored, es-MX gives es and fr gives en', () => {
    browser('es-MX');
    expect(detectLang()).toBe('es');
    browser('es');
    expect(detectLang()).toBe('es');
    browser('fr');
    expect(detectLang()).toBe('en');
    browser('en-US');
    expect(detectLang()).toBe('en');
  });

  test('an invalid stored value is ignored', () => {
    browser('es-MX');
    localStorage.setItem(LANG_KEY, 'de');
    expect(detectLang()).toBe('es');
  });

  test('a throwing localStorage falls back to the browser language', () => {
    browser('es-MX');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(detectLang()).toBe('es');
  });
});

function Probe() {
  const { t, lang } = useT();
  const setLang = useSetLang();
  return (
    <>
      <p>{t('nav.home')}</p>
      <p>lang:{lang}</p>
      <button onClick={() => setLang(lang === 'en' ? 'es' : 'en')}>switch</button>
    </>
  );
}

describe('I18nProvider', () => {
  test('switching updates <html lang> and crinkl.lang', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('Home')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
    act(() => screen.getByRole('button', { name: 'switch' }).click());
    expect(screen.getByText('Inicio')).toBeTruthy();
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem(LANG_KEY)).toBe('es');
  });

  test('the first visit follows an es-MX browser', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('es-MX');
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('Inicio')).toBeTruthy();
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem(LANG_KEY)).toBeNull();
  });

  test('with a throwing localStorage it loads in the browser language and switching still works', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('es-MX');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('Inicio')).toBeTruthy();
    act(() => screen.getByRole('button', { name: 'switch' }).click());
    expect(screen.getByText('Home')).toBeTruthy();
    expect(document.documentElement.lang).toBe('en');
    expect(setItem).toHaveBeenCalledWith(LANG_KEY, 'en');
  });
});

describe('format', () => {
  test('dates use en-US or es-US, and a date-only string keeps its day', () => {
    expect(formatDate('en', '2026-12-08')).toBe('Dec 8, 2026');
    // ICU versions differ on the abbreviation's period.
    expect(formatDate('es', '2026-12-08')).toMatch(/^8 dic\.? 2026$/);
    expect(formatDate('es', '2026-12-08', { month: 'long' })).toBe('diciembre');
  });

  test('money is USD from cents', () => {
    expect(formatMoney('en', 123456)).toBe('$1,234.56');
    expect(formatMoney('es', 123456)).toBe('$1,234.56');
    expect(formatMoney('en', 1850)).toBe('$18.50');
  });

  test('numbers use the locale', () => {
    expect(formatNumber('en', 1234.5)).toBe('1,234.5');
    expect(formatNumber('es', 1234.5)).toBe('1,234.5');
  });
});
