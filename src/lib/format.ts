/** MGT-local formatting utilities. Adapted from generic formatting patterns in the donor source; no donor configuration is imported. */
export function formatKES(amount: number): string {
  if (!Number.isFinite(amount)) throw new TypeError('Amount must be a finite number.');
  return new Intl.NumberFormat('en-KE', {
    style: 'currency', currency: 'KES', minimumFractionDigits: 0, maximumFractionDigits: 2,
  }).format(amount);
}

export function slugify(value: string): string {
  return value.normalize('NFKD').toLowerCase().trim()
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
