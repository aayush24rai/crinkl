import type { Lang } from './I18nProvider';

const LOCALE: Record<Lang, string> = { en: 'en-US', es: 'es-US' };

// A 'YYYY-MM-DD' string is a calendar date (like receipt_date), shown as written,
// whatever the device's time zone. A Date is shown in local time.
export function formatDate(lang: Lang, value: Date | string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) {
  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = typeof value === 'string' ? new Date(dateOnly ? `${value}T00:00:00Z` : value) : value;
  return new Intl.DateTimeFormat(LOCALE[lang], { ...options, ...(dateOnly ? { timeZone: 'UTC' } : {}) }).format(date);
}

export function formatMoney(lang: Lang, cents: number) {
  return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function formatNumber(lang: Lang, value: number) {
  return new Intl.NumberFormat(LOCALE[lang]).format(value);
}
