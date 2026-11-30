export function formatCents(cents: number | null): string {
  if (cents === null) return '';
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// "12", "12.5", "$1,234.56" → cents. Empty → null. Anything else → undefined (invalid).
export function parseDollars(input: string): number | null | undefined {
  const s = input.trim().replace(/^\$/, '').replace(/,/g, '').trim();
  if (s === '') return null;
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return undefined;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function centsToInput(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2);
}
