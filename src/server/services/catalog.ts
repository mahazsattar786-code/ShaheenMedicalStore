import { many, one } from '../db/pool';
import { toMoney } from '../../shared/format';

export interface ProductListRow {
  id: number;
  name: string;
  slug: string;
  sku: string;
  price: string | number;
  discount_price: string | number | null;
  stock_quantity: number;
  low_stock_threshold: number;
  requires_prescription: boolean;
  pack_size: string;
  short_description: string;
  unit: string;
  category_name: string;
  category_slug: string;
  brand_name: string | null;
  image: string | null;
  sold_count: number;
  rating: string | null;
  review_count: number;
  is_featured: boolean;
  created_at: Date;
  total_count?: number;
}

export interface ProductView {
  id: number;
  name: string;
  slug: string;
  sku: string;
  price: number;
  discountPrice: number | null;
  finalPrice: number;
  stock: number;
  lowStockThreshold: number;
  requiresPrescription: boolean;
  packSize: string;
  shortDescription: string;
  description: string;
  unit: string;
  categoryName: string;
  categorySlug: string;
  brandName: string | null;
  brandSlug: string | null;
  image: string | null;
  soldCount: number;
  rating: number | null;
  reviewCount: number;
  isFeatured: boolean;
  createdAt: string;
}

const BASE_SELECT = `
  SELECT p.id, p.name, p.slug, p.sku, p.price, p.discount_price, p.stock_quantity,
         p.low_stock_threshold, p.requires_prescription, p.pack_size, p.short_description,
         p.unit, p.sold_count, p.is_featured, p.created_at,
         c.name AS category_name, c.slug AS category_slug,
         b.name AS brand_name,
         (SELECT url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1) AS image,
         (SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.product_id = p.id AND r.is_approved) AS rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.product_id = p.id AND r.is_approved)::int AS review_count
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN brands b ON b.id = p.brand_id`;

export function mapProduct(row: ProductListRow): ProductView {
  const price = toMoney(row.price);
  const discountPrice = row.discount_price === null ? null : toMoney(row.discount_price);
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    price,
    discountPrice,
    finalPrice: discountPrice && discountPrice < price ? discountPrice : price,
    stock: row.stock_quantity,
    lowStockThreshold: row.low_stock_threshold,
    requiresPrescription: row.requires_prescription,
    packSize: row.pack_size,
    shortDescription: row.short_description,
    description: (row as unknown as { description?: string }).description ?? '',
    unit: row.unit,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    brandName: row.brand_name,
    brandSlug: (row as unknown as { brand_slug?: string | null }).brand_slug ?? null,
    image: row.image,
    soldCount: row.sold_count,
    rating: row.rating === null ? null : Number(row.rating),
    reviewCount: row.review_count,
    isFeatured: row.is_featured,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export interface ProductQuery {
  category?: string;
  brand?: string;
  q?: string;
  minPrice?: number;
  maxPrice?: number;
  availability?: 'in_stock' | 'out_of_stock' | 'any';
  prescription?: 'required' | 'not_required' | 'any';
  sort?: 'popular' | 'newest' | 'price_asc' | 'price_desc' | 'name';
  featured?: boolean;
  onSale?: boolean;
  limit?: number;
  offset?: number;
  includeInactive?: boolean;
}

export async function listProducts(opts: ProductQuery = {}): Promise<{ items: ProductView[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (!opts.includeInactive) where.push('p.is_active = TRUE');
  if (opts.category) {
    params.push(opts.category);
    where.push(`(c.slug = $${params.length} OR c.parent_id = (SELECT id FROM categories WHERE slug = $${params.length}))`);
  }
  if (opts.brand) {
    params.push(opts.brand);
    where.push(`b.slug = $${params.length}`);
  }
  if (opts.q) {
    params.push(`%${opts.q.toLowerCase()}%`);
    where.push(`(lower(p.name) LIKE $${params.length} OR lower(p.short_description) LIKE $${params.length}
      OR lower(coalesce(b.name,'')) LIKE $${params.length} OR lower(p.sku) LIKE $${params.length}
      OR lower(c.name) LIKE $${params.length})`);
  }
  if (typeof opts.minPrice === 'number') {
    params.push(opts.minPrice);
    where.push(`COALESCE(p.discount_price, p.price) >= $${params.length}`);
  }
  if (typeof opts.maxPrice === 'number') {
    params.push(opts.maxPrice);
    where.push(`COALESCE(p.discount_price, p.price) <= $${params.length}`);
  }
  if (opts.availability === 'in_stock') where.push('p.stock_quantity > 0');
  if (opts.availability === 'out_of_stock') where.push('p.stock_quantity = 0');
  if (opts.prescription === 'required') where.push('p.requires_prescription = TRUE');
  if (opts.prescription === 'not_required') where.push('p.requires_prescription = FALSE');
  if (opts.featured) where.push('p.is_featured = TRUE');
  if (opts.onSale) where.push('p.discount_price IS NOT NULL AND p.discount_price < p.price');

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderMap: Record<string, string> = {
    popular: 'p.sold_count DESC, p.is_featured DESC, p.name ASC',
    newest: 'p.created_at DESC',
    price_asc: 'COALESCE(p.discount_price, p.price) ASC',
    price_desc: 'COALESCE(p.discount_price, p.price) DESC',
    name: 'p.name ASC',
  };
  const order = orderMap[opts.sort ?? 'popular'];
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 96);
  const offset = Math.max(opts.offset ?? 0, 0);

  const countRow = await one<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id ${whereSql}`,
    params,
  );
  params.push(limit, offset);
  const rows = await many<ProductListRow>(
    `${BASE_SELECT} ${whereSql} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { items: rows.map(mapProduct), total: countRow?.total ?? 0 };
}

export async function getProductBySlug(slug: string): Promise<ProductView | null> {
  const row = await one<ProductListRow & { description: string; brand_slug: string | null; meta_title: string; meta_description: string }>(
    `SELECT p.id, p.name, p.slug, p.sku, p.price, p.discount_price, p.stock_quantity, p.low_stock_threshold,
            p.requires_prescription, p.pack_size, p.short_description, p.description, p.unit, p.sold_count,
            p.is_featured, p.created_at, p.meta_title, p.meta_description,
            c.name AS category_name, c.slug AS category_slug,
            b.name AS brand_name, b.slug AS brand_slug,
            (SELECT url FROM product_images pi WHERE pi.product_id=p.id ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1) AS image,
            (SELECT ROUND(AVG(r.rating)::numeric,1) FROM reviews r WHERE r.product_id=p.id AND r.is_approved) AS rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id AND r.is_approved)::int AS review_count
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE p.slug = $1 AND p.is_active = TRUE`,
    [slug],
  );
  if (!row) return null;
  return mapProduct(row);
}

export async function getProductById(id: number): Promise<ProductView | null> {
  const row = await one<ProductListRow>(`${BASE_SELECT} WHERE p.id = $1`, [id]);
  if (!row) return null;
  return mapProduct(row);
}

export interface CategoryNode {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  productCount: number;
  children: CategoryNode[];
}

export async function getCategoryTree(onlyActive = true): Promise<CategoryNode[]> {
  const rows = await many<{
    id: number; name: string; slug: string; description: string; icon: string;
    parent_id: number | null; product_count: number;
  }>(
    `SELECT c.id, c.name, c.slug, c.description, c.icon, c.parent_id,
            (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active)::int AS product_count
     FROM categories c ${onlyActive ? 'WHERE c.is_active = TRUE' : ''} ORDER BY c.sort_order, c.name`,
  );
  const byId = new Map<number, CategoryNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id, name: r.name, slug: r.slug, description: r.description, icon: r.icon,
      productCount: r.product_count, children: [],
    });
  }
  const roots: CategoryNode[] = [];
  for (const r of rows) {
    const node = byId.get(r.id)!;
    if (r.parent_id && byId.has(r.parent_id)) byId.get(r.parent_id)!.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function getBrands(): Promise<{ id: number; name: string; slug: string; productCount: number }[]> {
  return many(
    `SELECT b.id, b.name, b.slug,
            (SELECT COUNT(*) FROM products p WHERE p.brand_id=b.id AND p.is_active)::int AS "productCount"
     FROM brands b ORDER BY b.name`,
  );
}

export async function getProductImages(productId: number) {
  return many<{ id: number; url: string; alt_text: string; is_primary: boolean }>(
    'SELECT id, url, alt_text, is_primary FROM product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order, id',
    [productId],
  );
}

export async function getAlternatives(productId: number): Promise<ProductView[]> {
  const rows = await many<ProductListRow>(
    `${BASE_SELECT}
     JOIN product_alternatives pa ON pa.alternative_id = p.id
     WHERE pa.product_id = $1 AND p.is_active = TRUE`,
    [productId],
  );
  return rows.map(mapProduct);
}

export async function getReviews(productId: number) {
  return many<{ id: number; rating: number; title: string; body: string; author: string; created_at: Date }>(
    `SELECT r.id, r.rating, r.title, r.body, u.full_name AS author, r.created_at
     FROM reviews r JOIN users u ON u.id = r.user_id
     WHERE r.product_id = $1 AND r.is_approved ORDER BY r.created_at DESC LIMIT 25`,
    [productId],
  );
}

export async function getPriceBounds(): Promise<{ min: number; max: number }> {
  const row = await one<{ min: string; max: string }>(
    'SELECT COALESCE(MIN(COALESCE(discount_price, price)),0) AS min, COALESCE(MAX(COALESCE(discount_price, price)),0) AS max FROM products WHERE is_active',
  );
  return { min: toMoney(row?.min), max: toMoney(row?.max) };
}
