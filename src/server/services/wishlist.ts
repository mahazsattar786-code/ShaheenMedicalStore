import { many, one, query } from '../db/pool';
import { mapProduct, type ProductListRow, type ProductView } from './catalog';

export async function getWishlistCount(userId: number): Promise<number> {
  const row = await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM wishlists WHERE user_id=$1', [userId]);
  return row?.n ?? 0;
}

export async function listWishlist(userId: number): Promise<ProductView[]> {
  const rows = await many<ProductListRow>(
    `SELECT p.id, p.name, p.slug, p.sku, p.price, p.discount_price, p.stock_quantity, p.low_stock_threshold,
            p.requires_prescription, p.pack_size, p.short_description, p.unit, p.sold_count, p.is_featured, p.created_at,
            c.name AS category_name, c.slug AS category_slug, b.name AS brand_name,
            (SELECT url FROM product_images pi WHERE pi.product_id=p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image,
            (SELECT ROUND(AVG(r.rating)::numeric,1) FROM reviews r WHERE r.product_id=p.id AND r.is_approved) AS rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id AND r.is_approved)::int AS review_count
     FROM wishlists w
     JOIN products p ON p.id = w.product_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE w.user_id=$1 AND p.is_active
     ORDER BY w.created_at DESC`,
    [userId],
  );
  return rows.map(mapProduct);
}

export async function isWishlisted(userId: number, productId: number): Promise<boolean> {
  const row = await one('SELECT 1 FROM wishlists WHERE user_id=$1 AND product_id=$2', [userId, productId]);
  return Boolean(row);
}

export async function toggleWishlist(userId: number, productId: number): Promise<boolean> {
  const existing = await one('SELECT 1 FROM wishlists WHERE user_id=$1 AND product_id=$2', [userId, productId]);
  if (existing) {
    await query('DELETE FROM wishlists WHERE user_id=$1 AND product_id=$2', [userId, productId]);
    return false;
  }
  await query('INSERT INTO wishlists (user_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, productId]);
  return true;
}

export async function addToWishlist(userId: number, productId: number): Promise<void> {
  await query('INSERT INTO wishlists (user_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [userId, productId]);
}
