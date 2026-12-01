import { many, one, query, transaction } from '../db/pool';
import { toMoney } from '../../shared/format';
import { HttpError } from '../middleware/error';
import type { OrderStatus } from '../../shared/types';

/* ── Dashboard ───────────────────────────────────────────────────────── */

export interface DashboardStats {
  totalSales: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  lowStock: number;
  outOfStock: number;
  pendingOrders: number;
  pendingPrescriptions: number;
  todaySales: number;
  todayOrders: number;
  weekSales: number;
  monthSales: number;
  avgOrderValue: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const row = await one<Record<string, string>>(`
    SELECT
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled') AS total_sales,
      (SELECT COUNT(*) FROM orders) AS total_orders,
      (SELECT COUNT(*) FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='customer') AS total_customers,
      (SELECT COUNT(*) FROM products WHERE is_active) AS total_products,
      (SELECT COUNT(*) FROM products WHERE is_active AND stock_quantity > 0 AND stock_quantity <= low_stock_threshold) AS low_stock,
      (SELECT COUNT(*) FROM products WHERE is_active AND stock_quantity = 0) AS out_of_stock,
      (SELECT COUNT(*) FROM orders WHERE status IN ('pending','prescription_review')) AS pending_orders,
      (SELECT COUNT(*) FROM prescriptions WHERE status='pending') AS pending_prescriptions,
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled' AND placed_at::date = now()::date) AS today_sales,
      (SELECT COUNT(*) FROM orders WHERE placed_at::date = now()::date) AS today_orders,
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled' AND placed_at >= now() - interval '7 days') AS week_sales,
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled' AND placed_at >= now() - interval '30 days') AS month_sales,
      (SELECT COALESCE(AVG(total),0) FROM orders WHERE status <> 'cancelled') AS avg_order_value
  `);
  return {
    totalSales: toMoney(row?.total_sales),
    totalOrders: Number(row?.total_orders ?? 0),
    totalCustomers: Number(row?.total_customers ?? 0),
    totalProducts: Number(row?.total_products ?? 0),
    lowStock: Number(row?.low_stock ?? 0),
    outOfStock: Number(row?.out_of_stock ?? 0),
    pendingOrders: Number(row?.pending_orders ?? 0),
    pendingPrescriptions: Number(row?.pending_prescriptions ?? 0),
    todaySales: toMoney(row?.today_sales),
    todayOrders: Number(row?.today_orders ?? 0),
    weekSales: toMoney(row?.week_sales),
    monthSales: toMoney(row?.month_sales),
    avgOrderValue: toMoney(row?.avg_order_value),
  };
}

export async function getSalesSeries(days = 14) {
  return many<{ day: string; orders: number; sales: string }>(
    `SELECT to_char(d.day,'YYYY-MM-DD') AS day,
            COALESCE(COUNT(o.id),0)::int AS orders,
            COALESCE(SUM(o.total),0) AS sales
     FROM generate_series(now()::date - ($1::int - 1), now()::date, '1 day') AS d(day)
     LEFT JOIN orders o ON o.placed_at::date = d.day AND o.status <> 'cancelled'
     GROUP BY d.day ORDER BY d.day`,
    [days],
  );
}

export async function getTopProducts(limit = 5) {
  return many<{ id: number; name: string; slug: string; qty: number; revenue: string }>(
    `SELECT p.id, p.name, p.slug,
            COALESCE(SUM(oi.quantity),0)::int AS qty,
            COALESCE(SUM(oi.line_total),0) AS revenue
     FROM products p
     LEFT JOIN order_items oi ON oi.product_id = p.id
     LEFT JOIN orders o ON o.id = oi.order_id AND o.status <> 'cancelled'
     GROUP BY p.id ORDER BY qty DESC, revenue DESC LIMIT $1`,
    [limit],
  );
}

/* ── Orders ──────────────────────────────────────────────────────────── */

export interface AdminOrderRow {
  id: number;
  order_number: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  total: string;
  placed_at: Date;
  payment_method: string;
  prescription_status: string;
  item_count: number;
  city: string;
  user_id: number | null;
}

export async function adminListOrders(opts: { status?: string; q?: string; limit?: number; offset?: number } = {}) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.status && opts.status !== 'all') {
    params.push(opts.status);
    where.push(`o.status = $${params.length}`);
  }
  if (opts.q) {
    params.push(`%${opts.q.toLowerCase()}%`);
    where.push(`(lower(o.order_number) LIKE $${params.length} OR lower(o.customer_name) LIKE $${params.length} OR o.customer_phone LIKE $${params.length})`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(opts.limit ?? 25, 100);
  const offset = Math.max(opts.offset ?? 0, 0);

  const total = await one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM orders o ${whereSql}`, params);
  params.push(limit, offset);
  const rows = await many<AdminOrderRow>(
    `SELECT o.id, o.order_number, o.status, o.customer_name, o.customer_phone, o.customer_email, o.total,
            o.placed_at, o.payment_method, o.prescription_status, o.delivery_city AS city, o.user_id,
            (SELECT COALESCE(SUM(quantity),0)::int FROM order_items oi WHERE oi.order_id=o.id) AS item_count
     FROM orders o ${whereSql}
     ORDER BY o.placed_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { rows, total: total?.n ?? 0, limit, offset };
}

export async function adminGetOrder(id: number) {
  const order = await one<Record<string, unknown>>(
    `SELECT o.*, u.full_name AS account_name, u.email AS account_email
     FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.id = $1`,
    [id],
  );
  if (!order) throw new HttpError(404, 'Order not found.');
  const [items, history, prescriptions, payments] = await Promise.all([
    many('SELECT * FROM order_items WHERE order_id=$1 ORDER BY id', [id]),
    many('SELECT h.*, u.full_name AS changed_by_name FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.order_id=$1 ORDER BY h.created_at', [id]),
    many('SELECT p.*, u.full_name AS uploaded_by FROM prescriptions p LEFT JOIN users u ON u.id=p.user_id WHERE p.order_id=$1 ORDER BY p.id', [id]),
    many('SELECT * FROM payments WHERE order_id=$1 ORDER BY created_at', [id]),
  ]);
  return { order, items, history, prescriptions, payments };
}

/* ── Products ────────────────────────────────────────────────────────── */

export async function adminListProducts(opts: { q?: string; category?: number; lowStock?: boolean; limit?: number; offset?: number } = {}) {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.q) {
    params.push(`%${opts.q.toLowerCase()}%`);
    where.push(`(lower(p.name) LIKE $${params.length} OR lower(p.sku) LIKE $${params.length})`);
  }
  if (opts.category) {
    params.push(opts.category);
    where.push(`p.category_id = $${params.length}`);
  }
  if (opts.lowStock) where.push('p.stock_quantity <= p.low_stock_threshold');
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(opts.limit ?? 30, 200);
  const offset = Math.max(opts.offset ?? 0, 0);

  const total = await one<{ n: number }>(`SELECT COUNT(*)::int AS n FROM products p ${whereSql}`, params);
  params.push(limit, offset);
  const rows = await many(
    `SELECT p.*, c.name AS category_name, b.name AS brand_name,
            (SELECT url FROM product_images pi WHERE pi.product_id=p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image
     FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN brands b ON b.id=p.brand_id
     ${whereSql} ORDER BY p.updated_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return { rows, total: total?.n ?? 0, limit, offset };
}

export async function adminGetProduct(id: number) {
  const product = await one<Record<string, unknown>>('SELECT * FROM products WHERE id=$1', [id]);
  if (!product) throw new HttpError(404, 'Product not found.');
  const images = await many('SELECT * FROM product_images WHERE product_id=$1 ORDER BY is_primary DESC, sort_order', [id]);
  const alternatives = await many(
    `SELECT p.id, p.name FROM product_alternatives pa JOIN products p ON p.id=pa.alternative_id WHERE pa.product_id=$1`,
    [id],
  );
  const movements = await many(
    'SELECT * FROM inventory_movements WHERE product_id=$1 ORDER BY created_at DESC LIMIT 20',
    [id],
  );
  return { product, images, alternatives, movements };
}

export interface ProductInput {
  name: string;
  sku: string;
  categoryId: number;
  brandId: number | null;
  shortDescription: string;
  description: string;
  packSize: string;
  unit: string;
  price: number;
  discountPrice: number | null;
  stockQuantity: number;
  lowStockThreshold: number;
  requiresPrescription: boolean;
  isActive: boolean;
  isFeatured: boolean;
  metaTitle: string;
  metaDescription: string;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80);
}

export async function createProduct(input: ProductInput, userId: number): Promise<number> {
  return transaction(async (client) => {
    const baseSlug = slugify(input.name) || `product-${Date.now()}`;
    let slug = baseSlug;
    let n = 1;
    while ((await client.query('SELECT 1 FROM products WHERE slug=$1', [slug])).rowCount) {
      slug = `${baseSlug}-${++n}`;
    }
    const res = await client.query(
      `INSERT INTO products (category_id, brand_id, sku, name, slug, short_description, description, pack_size, unit,
         price, discount_price, stock_quantity, low_stock_threshold, requires_prescription, is_active, is_featured,
         meta_title, meta_description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [
        input.categoryId, input.brandId, input.sku, input.name, slug, input.shortDescription, input.description,
        input.packSize, input.unit, input.price, input.discountPrice, input.stockQuantity, input.lowStockThreshold,
        input.requiresPrescription, input.isActive, input.isFeatured, input.metaTitle, input.metaDescription,
      ],
    );
    const id = Number(res.rows[0].id);
    if (input.stockQuantity > 0) {
      await client.query(
        `INSERT INTO inventory_movements (product_id, change_qty, reason, reference, note, created_by)
         VALUES ($1,$2,'purchase','OPENING','Opening stock',$3)`,
        [id, input.stockQuantity, userId],
      );
    }
    return id;
  });
}

export async function updateProduct(id: number, input: ProductInput): Promise<void> {
  await query(
    `UPDATE products SET category_id=$1, brand_id=$2, sku=$3, name=$4, short_description=$5, description=$6,
       pack_size=$7, unit=$8, price=$9, discount_price=$10, low_stock_threshold=$11,
       requires_prescription=$12, is_active=$13, is_featured=$14, meta_title=$15, meta_description=$16,
       updated_at=now()
     WHERE id=$17`,
    [
      input.categoryId, input.brandId, input.sku, input.name, input.shortDescription, input.description,
      input.packSize, input.unit, input.price, input.discountPrice, input.lowStockThreshold,
      input.requiresPrescription, input.isActive, input.isFeatured, input.metaTitle, input.metaDescription,
      id,
    ],
  );
}

export async function setProductStock(id: number, newQty: number, reason: string, note: string, userId: number): Promise<void> {
  await transaction(async (client) => {
    const current = await client.query('SELECT stock_quantity FROM products WHERE id=$1 FOR UPDATE', [id]);
    if (!current.rows[0]) throw new HttpError(404, 'Product not found.');
    const before = Number(current.rows[0].stock_quantity);
    const delta = newQty - before;
    if (delta === 0) return;
    await client.query('UPDATE products SET stock_quantity=$1, updated_at=now() WHERE id=$2', [newQty, id]);
    await client.query(
      `INSERT INTO inventory_movements (product_id, change_qty, reason, reference, note, created_by)
       VALUES ($1,$2,$3,'ADMIN',$4,$5)`,
      [id, delta, reason, note || `Stock adjusted from ${before} to ${newQty}`, userId],
    );
  });
}

export async function setProductImage(productId: number, url: string, altText: string): Promise<void> {
  await transaction(async (client) => {
    await client.query('UPDATE product_images SET is_primary=FALSE WHERE product_id=$1', [productId]);
    await client.query(
      `INSERT INTO product_images (product_id, url, alt_text, is_primary, sort_order)
       VALUES ($1,$2,$3,TRUE,0)`,
      [productId, url, altText],
    );
  });
}

export async function setAlternatives(productId: number, alternativeIds: number[]): Promise<void> {
  await transaction(async (client) => {
    await client.query('DELETE FROM product_alternatives WHERE product_id=$1', [productId]);
    for (const altId of alternativeIds) {
      if (altId === productId) continue;
      await client.query(
        `INSERT INTO product_alternatives (product_id, alternative_id, note)
         VALUES ($1,$2,'Same active ingredient — confirm with your doctor or pharmacist.') ON CONFLICT DO NOTHING`,
        [productId, altId],
      );
    }
  });
}

export async function toggleProductActive(id: number, active: boolean): Promise<void> {
  await query('UPDATE products SET is_active=$1, updated_at=now() WHERE id=$2', [active, id]);
}

/* ── Categories & brands ─────────────────────────────────────────────── */

export async function adminListCategories() {
  return many(
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id=c.id)::int AS product_count
     FROM categories c ORDER BY c.sort_order, c.name`,
  );
}

export async function upsertCategory(input: {
  id?: number; name: string; slug?: string; description: string; icon: string; sortOrder: number;
  isActive: boolean; parentId: number | null;
}): Promise<number> {
  const slug = slugify(input.slug || input.name);
  if (input.id) {
    await query(
      'UPDATE categories SET name=$1, slug=$2, description=$3, icon=$4, sort_order=$5, is_active=$6, parent_id=$7, updated_at=now() WHERE id=$8',
      [input.name, slug, input.description, input.icon, input.sortOrder, input.isActive, input.parentId, input.id],
    );
    return input.id;
  }
  const res = await query(
    'INSERT INTO categories (name, slug, description, icon, sort_order, is_active, parent_id) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
    [input.name, slug, input.description, input.icon, input.sortOrder, input.isActive, input.parentId],
  );
  return Number(res.rows[0].id);
}

export async function deleteCategory(id: number): Promise<void> {
  const used = await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM products WHERE category_id=$1', [id]);
  if (used && used.n > 0) throw new HttpError(409, 'Move or delete the products in this category first.');
  await query('DELETE FROM categories WHERE id=$1', [id]);
}

export async function adminListBrands() {
  return many(
    `SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id=b.id)::int AS product_count FROM brands b ORDER BY b.name`,
  );
}

export async function upsertBrand(input: { id?: number; name: string }): Promise<void> {
  const slug = slugify(input.name);
  if (input.id) await query('UPDATE brands SET name=$1, slug=$2 WHERE id=$3', [input.name, slug, input.id]);
  else await query('INSERT INTO brands (name, slug) VALUES ($1,$2) ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name', [input.name, slug]);
}

/* ── Inventory ───────────────────────────────────────────────────────── */

export async function inventoryOverview() {
  const [low, movements] = await Promise.all([
    many(
      `SELECT p.id, p.name, p.sku, p.stock_quantity, p.low_stock_threshold, c.name AS category_name
       FROM products p JOIN categories c ON c.id=p.category_id
       WHERE p.stock_quantity <= p.low_stock_threshold ORDER BY p.stock_quantity ASC, p.name LIMIT 50`,
    ),
    many(
      `SELECT m.*, p.name AS product_name, p.sku, u.full_name AS user_name
       FROM inventory_movements m JOIN products p ON p.id=m.product_id
       LEFT JOIN users u ON u.id=m.created_by
       ORDER BY m.created_at DESC LIMIT 60`,
    ),
  ]);
  const totals = await one<{ products: number; units: number; value: string }>(
    `SELECT COUNT(*)::int AS products, COALESCE(SUM(stock_quantity),0)::int AS units,
            COALESCE(SUM(stock_quantity * COALESCE(discount_price, price)),0) AS value
     FROM products WHERE is_active`,
  );
  return { low, movements, totals };
}

/* ── Customers ───────────────────────────────────────────────────────── */

export async function adminListCustomers(q?: string) {
  const params: unknown[] = [];
  let whereSql = "WHERE r.name='customer'";
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    whereSql += ` AND (lower(u.full_name) LIKE $1 OR lower(u.email) LIKE $1 OR u.phone LIKE $1)`;
  }
  return many(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id=u.id)::int AS order_count,
            (SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.user_id=u.id AND o.status <> 'cancelled') AS lifetime_value
     FROM users u JOIN roles r ON r.id=u.role_id ${whereSql}
     ORDER BY u.created_at DESC LIMIT 100`,
    params,
  );
}

export async function adminGetCustomer(id: number) {
  const customer = await one(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at, u.last_login_at
     FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1 AND r.name='customer'`,
    [id],
  );
  if (!customer) throw new HttpError(404, 'Customer not found.');
  const orders = await many(
    'SELECT id, order_number, status, total, placed_at FROM orders WHERE user_id=$1 ORDER BY placed_at DESC',
    [id],
  );
  return { customer, orders };
}

export async function setCustomerActive(id: number, active: boolean): Promise<void> {
  await query("UPDATE users SET is_active=$1, updated_at=now() WHERE id=$2", [active, id]);
}

/* ── Prescriptions ───────────────────────────────────────────────────── */

export async function adminListPrescriptions(status?: string) {
  const params: unknown[] = [];
  let whereSql = '';
  if (status && status !== 'all') {
    params.push(status);
    whereSql = 'WHERE pr.status = $1';
  }
  return many(
    `SELECT pr.*, o.order_number, o.customer_name, o.customer_phone, u.full_name AS uploaded_by,
            rv.full_name AS reviewed_by_name
     FROM prescriptions pr
     LEFT JOIN orders o ON o.id = pr.order_id
     LEFT JOIN users u ON u.id = pr.user_id
     LEFT JOIN users rv ON rv.id = pr.reviewed_by
     ${whereSql} ORDER BY pr.created_at DESC LIMIT 100`,
    params,
  );
}

export async function reviewPrescription(
  id: number,
  decision: 'approved' | 'rejected',
  note: string,
  adminId: number,
): Promise<void> {
  await transaction(async (client) => {
    const res = await client.query('SELECT * FROM prescriptions WHERE id=$1 FOR UPDATE', [id]);
    const rx = res.rows[0];
    if (!rx) throw new HttpError(404, 'Prescription not found.');
    await client.query(
      'UPDATE prescriptions SET status=$1, review_note=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$4',
      [decision, note, adminId, id],
    );

    if (rx.order_id) {
      const siblings = await client.query(
        "SELECT COUNT(*)::int AS pending FROM prescriptions WHERE order_id=$1 AND status='pending'",
        [rx.order_id],
      );
      const stillPending = Number(siblings.rows[0].pending) > 0;
      const orderRow = await client.query('SELECT order_number, user_id FROM orders WHERE id=$1', [rx.order_id]);

      if (decision === 'rejected') {
        await client.query(
          "UPDATE orders SET prescription_status='rejected', status='prescription_review', updated_at=now() WHERE id=$1",
          [rx.order_id],
        );
        await client.query(
          `INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES ($1,'prescription_review',$2,$3)`,
          [rx.order_id, 'Prescription rejected — customer contacted for a valid prescription.', adminId],
        );
      } else if (!stillPending) {
        await client.query(
          "UPDATE orders SET prescription_status='approved', status='confirmed', updated_at=now() WHERE id=$1",
          [rx.order_id],
        );
        await client.query(
          `INSERT INTO order_status_history (order_id, status, note, changed_by) VALUES ($1,'confirmed',$2,$3)`,
          [rx.order_id, 'Prescription approved by pharmacist — order confirmed.', adminId],
        );
      }

      if (orderRow.rows[0]?.user_id) {
        await client.query(
          `INSERT INTO notifications (user_id, order_id, type, title, body) VALUES ($1,$2,'order_update',$3,$4)`,
          [
            orderRow.rows[0].user_id,
            rx.order_id,
            `Prescription ${decision} — order ${orderRow.rows[0].order_number}`,
            decision === 'approved'
              ? 'Your prescription has been approved. Your order is now confirmed.'
              : note || 'Your prescription could not be approved. Please contact the store.',
          ],
        );
      }
    }
  });
}

/* ── Reports ─────────────────────────────────────────────────────────── */

export async function salesReport(range: 'daily' | 'weekly' | 'monthly') {
  if (range === 'daily') {
    return many(
      `SELECT to_char(placed_at::date,'YYYY-MM-DD') AS period, COUNT(*)::int AS orders,
              COALESCE(SUM(total),0) AS revenue, COALESCE(AVG(total),0) AS average
       FROM orders WHERE status <> 'cancelled' AND placed_at >= now() - interval '30 days'
       GROUP BY 1 ORDER BY 1 DESC`,
    );
  }
  if (range === 'weekly') {
    return many(
      `SELECT to_char(date_trunc('week', placed_at),'YYYY-MM-DD') AS period, COUNT(*)::int AS orders,
              COALESCE(SUM(total),0) AS revenue, COALESCE(AVG(total),0) AS average
       FROM orders WHERE status <> 'cancelled' AND placed_at >= now() - interval '16 weeks'
       GROUP BY 1 ORDER BY 1 DESC`,
    );
  }
  return many(
    `SELECT to_char(date_trunc('month', placed_at),'YYYY-MM') AS period, COUNT(*)::int AS orders,
            COALESCE(SUM(total),0) AS revenue, COALESCE(AVG(total),0) AS average
     FROM orders WHERE status <> 'cancelled' AND placed_at >= now() - interval '12 months'
     GROUP BY 1 ORDER BY 1 DESC`,
  );
}

export async function orderReport() {
  const byStatus = await many(
    `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(total),0) AS value FROM orders GROUP BY status ORDER BY count DESC`,
  );
  const byPayment = await many(
    `SELECT payment_method, COUNT(*)::int AS count, COALESCE(SUM(total),0) AS value FROM orders GROUP BY payment_method`,
  );
  const byCity = await many(
    `SELECT delivery_city AS city, COUNT(*)::int AS count, COALESCE(SUM(total),0) AS value
     FROM orders GROUP BY 1 ORDER BY count DESC LIMIT 10`,
  );
  return { byStatus, byPayment, byCity };
}

export async function inventoryReport() {
  return many(
    `SELECT c.name AS category, COUNT(p.id)::int AS products,
            COALESCE(SUM(p.stock_quantity),0)::int AS units,
            COALESCE(SUM(p.stock_quantity * COALESCE(p.discount_price, p.price)),0) AS value,
            COUNT(*) FILTER (WHERE p.stock_quantity <= p.low_stock_threshold)::int AS low_stock
     FROM categories c LEFT JOIN products p ON p.category_id=c.id AND p.is_active
     GROUP BY c.name ORDER BY value DESC`,
  );
}

/* ── Coupons ─────────────────────────────────────────────────────────── */

export async function adminListCoupons() {
  return many('SELECT * FROM coupons ORDER BY created_at DESC');
}

export async function saveCoupon(input: {
  id?: number; code: string; description: string; discountType: 'percentage' | 'fixed';
  discountValue: number; minOrderTotal: number; maxDiscount: number | null;
  usageLimit: number | null; expiresAt: string | null; isActive: boolean;
}): Promise<void> {
  if (input.id) {
    await query(
      `UPDATE coupons SET code=$1, description=$2, discount_type=$3, discount_value=$4, min_order_total=$5,
         max_discount=$6, usage_limit=$7, expires_at=$8, is_active=$9 WHERE id=$10`,
      [
        input.code.toUpperCase(), input.description, input.discountType, input.discountValue, input.minOrderTotal,
        input.maxDiscount, input.usageLimit, input.expiresAt, input.isActive, input.id,
      ],
    );
    return;
  }
  await query(
    `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_total, max_discount, usage_limit, expires_at, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      input.code.toUpperCase(), input.description, input.discountType, input.discountValue, input.minOrderTotal,
      input.maxDiscount, input.usageLimit, input.expiresAt, input.isActive,
    ],
  );
}

export async function deleteCoupon(id: number): Promise<void> {
  await query('DELETE FROM coupons WHERE id=$1', [id]);
}

export async function toggleCoupon(id: number, active: boolean): Promise<void> {
  await query('UPDATE coupons SET is_active=$1 WHERE id=$2', [active, id]);
}
