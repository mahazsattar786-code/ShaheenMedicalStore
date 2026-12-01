/** Money helpers — all monetary values are stored as NUMERIC in PostgreSQL
 *  and returned to the application as numbers / numeric strings. */
export function toMoney(value) {
    const n = typeof value === 'string' ? Number(value) : value ?? 0;
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
export function formatPKR(value) {
    const amount = toMoney(value);
    const hasFraction = Math.abs(amount % 1) > 0.004;
    return `PKR ${amount.toLocaleString('en-PK', {
        minimumFractionDigits: hasFraction ? 2 : 0,
        maximumFractionDigits: 2,
    })}`;
}
export function formatDate(value) {
    const date = typeof value === 'string' ? new Date(value) : value;
    return date.toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function formatDateTime(value) {
    const date = typeof value === 'string' ? new Date(value) : value;
    return `${formatDate(date)}, ${date.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}`;
}
export function discountPercent(price, discountPrice) {
    if (!discountPrice || discountPrice >= price || price <= 0)
        return null;
    return Math.round(((price - discountPrice) / price) * 100);
}
export function effectivePrice(price, discountPrice) {
    return discountPrice && discountPrice < price ? discountPrice : price;
}
