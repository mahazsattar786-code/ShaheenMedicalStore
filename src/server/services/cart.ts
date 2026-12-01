import type { Request } from 'express';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { many, one, query } from '../db/pool';
import { env } from '../config';
import { toMoney } from '../../shared/format';
import type { ApiCart, ApiCartLine } from '../../shared/types';

/** The cart lives in PostgreSQL. Guests get a cart keyed by a random
 *  session-scoped identifier; signing in merges the guest cart into the
 *  customer's persistent cart. */

export async function findOrCreateCart(req: Request, client?: PoolClient): Promise<number> {
  const userId = req.session.user?.id ?? null;
  const run = client ? (t: string, p?: unknown[]) => client.query(t, p as never[]) : (t: string, p?: unknown[]) => query(t, p);
  const sel = client
    ? (t: string, p?: unknown[]) => client.query(t, p as never[])
    : (t: string, p?: unknown[]) => query(t, p);

  if (userId) {
    const existing = await sel('SELECT id FROM carts WHERE user_id=$1 AND status=\'active\' LIMIT 1', [userId]);
    if (existing.rows[0]) return Number(existing.rows[0].id);
    const created = await sel('INSERT INTO carts (user_id) VALUES ($1) RETURNING id', [userId]);
    return Number(created.rows[0].id);
  }

  if (!req.session.cartKey) req.session.cartKey = randomUUID();
  const key = req.session.cartKey;
  const existing = await sel('SELECT id FROM carts WHERE session_key=$1 AND status=\'active\' LIMIT 1', [key]);
  if (existing.rows[0]) return Number(existing.rows[0].id);
  const created = await sel('INSERT INTO carts (session_key) VALUES ($1) RETURNING id', [key]);
  void run;
  return Number(created.rows[0].id);
}

/** Merge a guest cart into the signed-in user's cart, keeping the higher quantity. */
export async function mergeGuestCart(req: Request): Promise<void> {
  const key = req.session.cartKey;
  const userId = req.session.user?.id;
  if (!key || !userId) return;
  const guest = await one<{ id: number }>("SELECT id FROM carts WHERE session_key=$1 AND status='active'", [key]);
  if (!guest) return;
  const target = await findOrCreateCart(req);
  await query(
    `INSERT INTO cart_items (cart_id, product_id, quantity)
     SELECT $1, product_id, quantity FROM cart_items WHERE cart_id = $2
     ON CONFLICT (cart_id, product_id)
     DO UPDATE SET quantity = LEAST(99, cart_items.quantity + EXCLUDED.quantity), updated_at = now()`,
    [target, guest.id],
  );
  await query("UPDATE carts SET status='abandoned', updated_at=now() WHERE id=$1", [guest.id]);
  delete req.session.cartKey;
}

interface CartRow {
  cart_item_id: number;
  product_id: number;
  name: string;
  slug: string;
  price: string;
  discount_price: string | null;
  quantity: number;
  stock_quantity: number;
  requires_prescription: boolean;
  image: string | null;
}

export async function getCart(req: Request): Promise<ApiCart> {
  const userId = req.session.user?.id ?? null;
  const key = req.session.cartKey ?? null;

  let cartId: number | null = null;
  if (userId) {
    const row = await one<{ id: number }>("SELECT id FROM carts WHERE user_id=$1 AND status='active'", [userId]);
    cartId = row ? Number(row.id) : null;
  } else if (key) {
    const row = await one<{ id: number }>("SELECT id FROM carts WHERE session_key=$1 AND status='active'", [key]);
    cartId = row ? Number(row.id) : null;
  }

  let items: ApiCartLine[] = [];
  let couponCode: string | null = null;
  let discountTotal = 0;

  if (cartId) {
    const rows = await many<CartRow>(
      `SELECT ci.id AS cart_item_id, p.id AS product_id, p.name, p.slug, p.price, p.discount_price,
              ci.quantity, p.stock_quantity, p.requires_prescription,
              (SELECT url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1) AS image
       FROM cart_items ci JOIN products p ON p.id = ci.product_id
       WHERE ci.cart_id = $1 AND p.is_active = TRUE
       ORDER BY ci.created_at`,
      [cartId],
    );
    items = rows.map((r) => {
      const price = toMoney(r.price);
      const dp = r.discount_price === null ? null : toMoney(r.discount_price);
      const unitPrice = dp && dp < price ? dp : price;
      return {
        productId: Number(r.product_id),
        slug: r.slug,
        name: r.name,
        price: unitPrice,
        originalPrice: price,
        quantity: r.quantity,
        stock: r.stock_quantity,
        requiresPrescription: r.requires_prescription,
        image: r.image,
        lineTotal: toMoney(unitPrice * r.quantity),
      };
    });

    if (req.session.user?.id) {
      const coupon = req.session.couponCode;
      if (coupon) {
        const res = await validateCoupon(coupon, items.reduce((s, i) => s + i.lineTotal, 0));
        if (res.valid) {
          couponCode = coupon;
          discountTotal = res.discount;
        } else {
          delete req.session.couponCode;
        }
      }
    }
  }

  const subtotal = toMoney(items.reduce((s, i) => s + i.lineTotal, 0));
  const afterDiscount = Math.max(0, toMoney(subtotal - discountTotal));
  const deliveryFee =
    items.length === 0 || afterDiscount >= env.store.freeDeliveryThreshold ? 0 : env.store.deliveryFee;

  return {
    items,
    subtotal,
    discountTotal,
    deliveryFee,
    total: toMoney(afterDiscount + deliveryFee),
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    couponCode,
    requiresPrescription: items.some((i) => i.requiresPrescription),
    freeDeliveryThreshold: env.store.freeDeliveryThreshold,
  };
}

export async function getCartCount(req: Request): Promise<number> {
  const userId = req.session.user?.id ?? null;
  const key = req.session.cartKey ?? null;
  if (!userId && !key) return 0;
  const row = userId
    ? await one<{ n: number }>(
        `SELECT COALESCE(SUM(ci.quantity),0)::int AS n FROM cart_items ci
         JOIN carts c ON c.id=ci.cart_id JOIN products p ON p.id=ci.product_id
         WHERE c.user_id=$1 AND c.status='active' AND p.is_active`,
        [userId],
      )
    : await one<{ n: number }>(
        `SELECT COALESCE(SUM(ci.quantity),0)::int AS n FROM cart_items ci
         JOIN carts c ON c.id=ci.cart_id JOIN products p ON p.id=ci.product_id
         WHERE c.session_key=$1 AND c.status='active' AND p.is_active`,
        [key],
      );
  return row?.n ?? 0;
}

export interface CouponResult {
  valid: boolean;
  message: string;
  discount: number;
  code?: string;
}

export async function validateCoupon(code: string, subtotal: number): Promise<CouponResult> {
  const coupon = await one<{
    id: number; code: string; discount_type: 'percentage' | 'fixed'; discount_value: string;
    min_order_total: string; max_discount: string | null; usage_limit: number | null;
    used_count: number; starts_at: Date; expires_at: Date | null; is_active: boolean;
  }>('SELECT * FROM coupons WHERE upper(code) = upper($1)', [code.trim()]);

  if (!coupon) return { valid: false, message: 'That promotional code does not exist.', discount: 0 };
  if (!coupon.is_active) return { valid: false, message: 'That promotional code is no longer active.', discount: 0 };
  const now = Date.now();
  if (new Date(coupon.starts_at).getTime() > now) return { valid: false, message: 'That promotional code is not active yet.', discount: 0 };
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now)
    return { valid: false, message: 'That promotional code has expired.', discount: 0 };
  if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit)
    return { valid: false, message: 'That promotional code has reached its usage limit.', discount: 0 };
  if (subtotal < toMoney(coupon.min_order_total))
    return {
      valid: false,
      message: `This code needs a minimum order of PKR ${toMoney(coupon.min_order_total).toLocaleString('en-PK')}.`,
      discount: 0,
    };

  let discount =
    coupon.discount_type === 'percentage'
      ? (subtotal * toMoney(coupon.discount_value)) / 100
      : toMoney(coupon.discount_value);
  if (coupon.max_discount) discount = Math.min(discount, toMoney(coupon.max_discount));
  discount = Math.min(toMoney(discount), subtotal);

  return { valid: true, message: `Code ${coupon.code} applied.`, discount, code: coupon.code };
}
