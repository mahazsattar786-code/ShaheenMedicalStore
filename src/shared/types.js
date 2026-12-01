export const ORDER_STATUSES = [
    'pending',
    'prescription_review',
    'confirmed',
    'processing',
    'ready_for_dispatch',
    'shipped',
    'delivered',
    'cancelled',
];
export const ORDER_STATUS_LABELS = {
    pending: 'Pending',
    prescription_review: 'Prescription Review',
    confirmed: 'Confirmed',
    processing: 'Processing',
    ready_for_dispatch: 'Ready for Dispatch',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
};
/** Statuses a customer may see as progress (cancelled handled separately). */
export const ORDER_PROGRESS = [
    'pending',
    'confirmed',
    'processing',
    'ready_for_dispatch',
    'shipped',
    'delivered',
];
export const PAYMENT_METHOD_LABELS = {
    cod: 'Cash on Delivery',
    card: 'Card / Online payment',
    bank_transfer: 'Bank transfer',
    easypaisa: 'Easypaisa',
    jazzcash: 'JazzCash',
};
export const PRESCRIPTION_STATUS_LABELS = {
    not_required: 'Not required',
    pending: 'Pending review',
    approved: 'Approved',
    rejected: 'Rejected',
};
export function stockState(stock, threshold) {
    if (stock <= 0)
        return 'out_of_stock';
    if (stock <= threshold)
        return 'low_stock';
    return 'in_stock';
}
export const STOCK_LABELS = {
    in_stock: 'In Stock',
    low_stock: 'Low Stock',
    out_of_stock: 'Out of Stock',
};
