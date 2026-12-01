/** Money helpers — all monetary values are stored as NUMERIC in PostgreSQL
 *  and returned to the application as numbers / numeric strings. */

export function toMoney(value: number | string | null | undefined): number {
  const n = typeof value === 'string' ? Number(value) : value ?? 0;
  return Number.isFinite(n) ? Math.round((n as number) * 100) / 100 : 0;
}

export function formatPKR(value: number | string | null | undefined): string {
  const amount = toMoney(value);
  const hasFraction = Math.abs(amount % 1) > 0.004;
  return `PKR ${amount.toLocaleString('en-PK', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${formatDate(date)}, ${date.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}`;
}

export function discountPercent(price: number, discountPrice: number | null): number | null {
  if (!discountPrice || discountPrice >= price || price <= 0) return null;
  return Math.round(((price - discountPrice) / price) * 100);
}

export function effectivePrice(price: number, discountPrice: number | null): number {
  return discountPrice && discountPrice < price ? discountPrice : price;
}
