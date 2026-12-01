export const ORDER_STATUSES = [
  'pending',
  'prescription_review',
  'confirmed',
  'processing',
  'ready_for_dispatch',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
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
export const ORDER_PROGRESS: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'ready_for_dispatch',
  'shipped',
  'delivered',
];

export type PaymentMethod = 'cod' | 'card' | 'bank_transfer' | 'easypaisa' | 'jazzcash';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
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
} as const;

export type StockState = 'in_stock' | 'low_stock' | 'out_of_stock';

export function stockState(stock: number, threshold: number): StockState {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= threshold) return 'low_stock';
  return 'in_stock';
}

export const STOCK_LABELS: Record<StockState, string> = {
  in_stock: 'In Stock',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
};

export interface ApiCartLine {
  productId: number;
  slug: string;
  name: string;
  price: number;
  originalPrice: number;
  quantity: number;
  stock: number;
  requiresPrescription: boolean;
  image: string | null;
  lineTotal: number;
}

export interface ApiCart {
  items: ApiCartLine[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  total: number;
  itemCount: number;
  couponCode: string | null;
  requiresPrescription: boolean;
  freeDeliveryThreshold: number;
}

export interface SessionUser {
  id: number;
  fullName: string;
  email: string;
  role: 'customer' | 'admin' | 'staff';
}
