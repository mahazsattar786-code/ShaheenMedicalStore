import type { Request } from 'express';
import { one, query } from '../db/pool';
import { findOrCreateCart } from './cart';

export interface MutationResult {
  ok: boolean;
  message: string;
}

/** Add a product to the current cart, clamped to real stock levels. */
export async function addToCart(req: Request, productId: number, quantity: number): Promise<MutationResult> {
  const cartId = await findOrCreateCart(req);
  const product = await one<{ name: string; stock_quantity: number; is_active: boolean }>(
    'SELECT name, stock_quantity, is_active FROM products WHERE id=$1',
    [productId],
  );
  if (!product || !product.is_active) return { ok: false, message: 'That product is no longer available.' };
  if (product.stock_quantity <= 0) return { ok: false, message: `${product.name} is currently out of stock.` };

  const existing = await one<{ quantity: number }>(
    'SELECT quantity FROM cart_items WHERE cart_id=$1 AND product_id=$2',
    [cartId, productId],
  );
  const desired = Math.min((existing?.quantity ?? 0) + Math.max(1, quantity), product.stock_quantity, 99);

  if (existing) {
    await query('UPDATE cart_items SET quantity=$1, updated_at=now() WHERE cart_id=$2 AND product_id=$3', [
      desired, cartId, productId,
    ]);
  } else {
    await query('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES ($1,$2,$3)', [
      cartId, productId, desired,
    ]);
  }

  const capped = existing && existing.quantity + quantity > product.stock_quantity;
  return {
    ok: true,
    message: capped
      ? `Only ${product.stock_quantity} × ${product.name} available — quantity adjusted.`
      : `${product.name} added to your cart.`,
  };
}

export async function updateQuantity(req: Request, productId: number, quantity: number): Promise<MutationResult> {
  const cartId = await findOrCreateCart(req);
  const product = await one<{ name: string; stock_quantity: number }>(
    'SELECT name, stock_quantity FROM products WHERE id=$1',
    [productId],
  );
  if (!product) return { ok: false, message: 'That product is no longer available.' };

  if (!Number.isFinite(quantity) || quantity <= 0) {
    await query('DELETE FROM cart_items WHERE cart_id=$1 AND product_id=$2', [cartId, productId]);
    return { ok: true, message: `${product.name} removed from your cart.` };
  }
  const desired = Math.min(Math.floor(quantity), product.stock_quantity, 99);
  if (desired <= 0) return { ok: false, message: `${product.name} is out of stock.` };
  await query('UPDATE cart_items SET quantity=$1, updated_at=now() WHERE cart_id=$2 AND product_id=$3', [
    desired, cartId, productId,
  ]);
  return {
    ok: true,
    message: desired < quantity
      ? `Only ${desired} × ${product.name} available — quantity adjusted.`
      : 'Cart updated.',
  };
}

export async function removeFromCart(req: Request, productId: number): Promise<void> {
  const cartId = await findOrCreateCart(req);
  await query('DELETE FROM cart_items WHERE cart_id=$1 AND product_id=$2', [cartId, productId]);
}
