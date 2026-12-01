import type { PoolClient } from 'pg';
import { query, one, transaction } from '../db/pool';
import { env } from '../config';
import { toMoney } from '../../shared/format';
import { HttpError } from '../middleware/error';
import type { OrderStatus, PaymentMethod } from '../../shared/types';
import { ORDER_STATUS_LABELS } from '../../shared/types';

export interface CheckoutInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  line1: string;
  line2?: string;
  city: string;
  postalCode?: string;
  notes?: string;
  paymentMethod: PaymentMethod;
}

export interface PlacedOrder {
  id: number;
  orderNumber: string;
  total: number;
  requiresPrescription: boolean;
  prescriptionIds: number[];
}

function orderNumber(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 9000 + 1000);
  return `SMC-${y}${m}${d}-${rand}`;
}

interface PricedLine {
  productId: number;
  name: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  requiresPrescription: boolean;
}

/** Server-side re-pricing: the browser's prices are never trusted. */
async function priceCartLines(
  client: PoolClient,
  cartId: number,
): Promise<{ lines: PricedLine[]; subtotal: number; requiresPrescription: boolean }> {
  const res = await client.query(
    `SELECT p.id, p.name, p.sku, p.price, p.discount_price, p.stock_quantity, p.requires_prescription, ci.quantity
     FROM cart_items ci JOIN products p ON p.id = ci.product_id
     WHERE ci.cart_id = $1 AND p.is_active = TRUE
     ORDER BY ci.created_at`,
    [cartId],
  );
  const lines: PricedLine[] = res.rows.map((r) => {
    const price = toMoney(r.price);
    const dp = r.discount_price === null ? null : toMoney(r.discount_price);
    const unitPrice = dp && dp < price ? dp : price;
    if (r.quantity > r.stock_quantity) {
      throw new HttpError(409, `Only ${r.stock_quantity} × ${r.name} left in stock. Please update your cart.`);
    }
    return {
      productId: Number(r.id),
      name: r.name,
      sku: r.sku,
      unitPrice,
      quantity: Number(r.quantity),
      lineTotal: toMoney(unitPrice * r.quantity),
      requiresPrescription: Boolean(r.requires_prescription),
    };
  });
  return {
    lines,
    subtotal: toMoney(lines.reduce((s, l) => s + l.lineTotal, 0)),
    requiresPrescription: lines.some((l) => l.requiresPrescription),
  };
}

export async function placeOrder(
  input: CheckoutInput,
  ctx: { userId: number | null; sessionKey: string | null; couponCode?: string; prescriptionFiles?: Express.Multer.File[] },
): Promise<PlacedOrder> {
  return transaction(async (client) => {
    // 1. locate the cart
    const cartRes = await client.query(
      ctx.userId
        ? "SELECT id FROM carts WHERE user_id=$1 AND status='active'"
        : "SELECT id FROM carts WHERE session_key=$1 AND status='active'",
      [ctx.userId ?? ctx.sessionKey],
    );
    const cart = cartRes.rows[0];
    if (!cart) throw new HttpError(400, 'Your cart is empty.');

    const { lines, subtotal, requiresPrescription } = await priceCartLines(client, Number(cart.id));
    if (lines.length === 0) throw new HttpError(400, 'Your cart is empty.');

    // 2. coupon (re-validated inside the transaction)
    let discountTotal = 0;
    let couponId: number | null = null;
    let couponCode = '';
    if (ctx.couponCode) {
      const c = await client.query(
        `SELECT * FROM coupons WHERE upper(code)=upper($1) AND is_active
           AND starts_at <= now() AND (expires_at IS NULL OR expires_at > now())
           AND (usage_limit IS NULL OR used_count < usage_limit) FOR UPDATE`,
        [ctx.couponCode],
      );
      const coupon = c.rows[0];
      if (coupon && subtotal >= toMoney(coupon.min_order_total)) {
        let d =
          coupon.discount_type === 'percentage'
            ? (subtotal * toMoney(coupon.discount_value)) / 100
            : toMoney(coupon.discount_value);
        if (coupon.max_discount) d = Math.min(d, toMoney(coupon.max_discount));
        discountTotal = Math.min(toMoney(d), subtotal);
        couponId = Number(coupon.id);
        couponCode = coupon.code;
        await client.query('UPDATE coupons SET used_count = used_count + 1 WHERE id=$1', [coupon.id]);
      }
    }

    // 3. prescription gate — prescription items cannot bypass review
    const prescriptionUploads = ctx.prescriptionFiles ?? [];
    if (requiresPrescription && prescriptionUploads.length === 0) {
      throw new HttpError(422, 'This order contains prescription-only medicines. Please upload a prescription.');
    }

    const afterDiscount = Math.max(0, toMoney(subtotal - discountTotal));
    const deliveryFee = afterDiscount >= env.store.freeDeliveryThreshold ? 0 : env.store.deliveryFee;
    const total = toMoney(afterDiscount + deliveryFee);
    const status: OrderStatus = requiresPrescription ? 'prescription_review' : 'pending';

    // 4. order header
    const orderRes = await client.query(
      `INSERT INTO orders (order_number, user_id, status, customer_name, customer_phone, customer_email,
        delivery_line1, delivery_line2, delivery_city, delivery_postal_code, notes, payment_method,
        subtotal, discount_total, delivery_fee, total, coupon_id, coupon_code,
        requires_prescription, prescription_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       RETURNING id, order_number`,
      [
        orderNumber(), ctx.userId, status, input.customerName, input.customerPhone, input.customerEmail || null,
        input.line1, input.line2 || '', input.city, input.postalCode || '', input.notes || '', input.paymentMethod,
        subtotal, discountTotal, deliveryFee, total, couponId, couponCode,
        requiresPrescription, requiresPrescription ? 'pending' : 'not_required',
      ],
    );
    const orderId = Number(orderRes.rows[0].id);
    const orderNo = orderRes.rows[0].order_number as string;

    // 5. items + stock + inventory movements
    for (const line of lines) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, line_total, requires_prescription)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [orderId, line.productId, line.name, line.sku, line.unitPrice, line.quantity, line.lineTotal, line.requiresPrescription],
      );
      const upd = await client.query(
        `UPDATE products SET stock_quantity = stock_quantity - $1, sold_count = sold_count + $2, updated_at = now()
         WHERE id = $3 AND stock_quantity >= $1 RETURNING stock_quantity`,
        [line.quantity, line.quantity, line.productId],
      );
      if (upd.rowCount === 0) throw new HttpError(409, `${line.name} just went out of stock. Please review your cart.`);
      await client.query(
        `INSERT INTO inventory_movements (product_id, change_qty, reason, reference, note, created_by)
         VALUES ($1,$2,'sale',$3,$4,$5)`,
        [line.productId, -line.quantity, orderNo, `Order ${orderNo}`, ctx.userId],
      );
    }

    // 6. payment record (architecture is extensible for gateways)
    await client.query(
      `INSERT INTO payments (order_id, method, provider, amount, status) VALUES ($1,$2,'manual',$3,'pending')`,
      [orderId, input.paymentMethod, total],
    );

    // 7. status history
    await client.query(
      `INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES ($1,$2,$3,$4)`,
      [orderId, status, requiresPrescription ? 'Order placed — awaiting prescription review.' : 'Order placed.', ctx.userId],
    );

    // 8. prescription file rows
    const prescriptionIds: number[] = [];
    for (const file of prescriptionUploads) {
      const storeName = (file as Express.Multer.File & { storedName?: string }).storedName ?? file.filename;
      const r = await client.query(
        `INSERT INTO prescriptions (user_id, order_id, original_name, stored_name, mime_type, size_bytes)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [ctx.userId, orderId, file.originalname, storeName, file.mimetype, file.size],
      );
      prescriptionIds.push(Number(r.rows[0].id));
    }

    // 9. clear the cart
    await client.query('DELETE FROM cart_items WHERE cart_id=$1', [cart.id]);
    await client.query("UPDATE carts SET status='ordered', updated_at=now() WHERE id=$1", [cart.id]);

    // 10. in-app notification for the customer
    if (ctx.userId) {
      await client.query(
        `INSERT INTO notifications (user_id, order_id, type, title, body)
         VALUES ($1,$2,'order_update',$3,$4)`,
        [ctx.userId, orderId, `Order ${orderNo} received`,
         requiresPrescription
           ? 'We received your order and prescription. Our pharmacist will review it shortly.'
           : 'We received your order. You can follow its progress in your account.'],
      );
    }

    return { id: orderId, orderNumber: orderNo, total, requiresPrescription, prescriptionIds };
  });
}

export interface OrderSummaryRow {
  id: number;
  order_number: string;
  status: OrderStatus;
  total: string;
  placed_at: Date;
  item_count: number;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  payment_method: string;
  prescription_status: string;
  user_id: number | null;
}

export async function listOrdersForUser(userId: number): Promise<OrderSummaryRow[]> {
  return (
    await query<OrderSummaryRow>(
      `SELECT o.id, o.order_number, o.status, o.total, o.placed_at, o.customer_name, o.customer_phone,
              o.customer_email, o.payment_method, o.prescription_status, o.user_id,
              (SELECT COALESCE(SUM(quantity),0)::int FROM order_items oi WHERE oi.order_id=o.id) AS item_count
       FROM orders o WHERE o.user_id=$1 ORDER BY o.placed_at DESC`,
      [userId],
    )
  ).rows;
}

export async function getOrderForUser(orderNumber: string, userId: number | null, allowGuestLookup = false) {
  const order = await one<OrderSummaryRow & Record<string, unknown>>(
    userId
      ? `SELECT o.*, (SELECT COALESCE(SUM(quantity),0)::int FROM order_items oi WHERE oi.order_id=o.id) AS item_count
         FROM orders o WHERE o.order_number=$1 AND o.user_id=$2`
      : `SELECT o.*, (SELECT COALESCE(SUM(quantity),0)::int FROM order_items oi WHERE oi.order_id=o.id) AS item_count
         FROM orders o WHERE o.order_number=$1`,
    userId ? [orderNumber, userId] : [orderNumber],
  );
  if (!order) return null;
  if (!userId && !allowGuestLookup) return null;

  const items = await query(
    `SELECT oi.*, (SELECT url FROM product_images pi WHERE pi.product_id=oi.product_id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image
     FROM order_items oi WHERE oi.order_id=$1 ORDER BY oi.id`,
    [order.id],
  );
  const history = await query(
    'SELECT status, note, created_at FROM order_status_history WHERE order_id=$1 ORDER BY created_at',
    [order.id],
  );
  const prescriptions = await query(
    'SELECT id, original_name, status, review_note, created_at FROM prescriptions WHERE order_id=$1 ORDER BY id',
    [order.id],
  );
  return { order, items: items.rows, history: history.rows, prescriptions: prescriptions.rows };
}

export async function updateOrderStatus(
  orderId: number,
  status: OrderStatus,
  changedBy: number,
  note = '',
): Promise<void> {
  await transaction(async (client) => {
    const current = await client.query('SELECT id, status, order_number, user_id FROM orders WHERE id=$1 FOR UPDATE', [orderId]);
    if (!current.rows[0]) throw new HttpError(404, 'Order not found.');
    if (current.rows[0].status === 'cancelled' && status !== 'cancelled') {
      throw new HttpError(409, 'A cancelled order cannot be reopened.');
    }
    await client.query('UPDATE orders SET status=$1, updated_at=now() WHERE id=$2', [status, orderId]);
    await client.query(
      'INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES ($1,$2,$3,$4)',
      [orderId, status, note, changedBy],
    );

    // restock on cancellation
    if (status === 'cancelled') {
      const items = await client.query('SELECT product_id, quantity FROM order_items WHERE order_id=$1 AND product_id IS NOT NULL', [orderId]);
      for (const it of items.rows) {
        await client.query('UPDATE products SET stock_quantity = stock_quantity + $1, updated_at=now() WHERE id=$2', [it.quantity, it.product_id]);
        await client.query(
          `INSERT INTO inventory_movements (product_id, change_qty, reason, reference, note, created_by)
           VALUES ($1,$2,'return',$3,'Order cancelled — stock restored',$4)`,
          [it.product_id, it.quantity, current.rows[0].order_number, changedBy],
        );
      }
    }

    if (current.rows[0].user_id) {
      await client.query(
        `INSERT INTO notifications (user_id, order_id, type, title, body) VALUES ($1,$2,'order_update',$3,$4)`,
        [
          current.rows[0].user_id,
          orderId,
          `Order ${current.rows[0].order_number} — ${ORDER_STATUS_LABELS[status]}`,
          note || `Your order status is now “${ORDER_STATUS_LABELS[status]}”.`,
        ],
      );
    }
  });
}

export async function cancelOrderByCustomer(orderId: number, userId: number): Promise<void> {
  const order = await one<{ status: string }>('SELECT status FROM orders WHERE id=$1 AND user_id=$2', [orderId, userId]);
  if (!order) throw new HttpError(404, 'Order not found.');
  if (!['pending', 'prescription_review', 'confirmed'].includes(order.status)) {
    throw new HttpError(409, 'This order can no longer be cancelled online. Please contact the store.');
  }
  await updateOrderStatus(orderId, 'cancelled', userId, 'Cancelled by customer.');
}
