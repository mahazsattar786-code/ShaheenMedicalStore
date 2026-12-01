import type { Express, Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { requireAdmin } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { env } from '../config';
import { many, one, query } from '../db/pool';
import { productImageUpload } from '../middleware/upload';
import { verifyMultipartCsrf } from '../middleware/csrf';
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from '../../shared/types';
import { getCategoryTree } from '../services/catalog';
import {
  getDashboardStats, getSalesSeries, getTopProducts, adminListOrders, adminGetOrder,
  adminListProducts, adminGetProduct, createProduct, updateProduct, setProductStock,
  setProductImage, setAlternatives, toggleProductActive, adminListCategories, upsertCategory,
  deleteCategory, adminListBrands, upsertBrand, inventoryOverview, adminListCustomers,
  adminGetCustomer, setCustomerActive, adminListPrescriptions, reviewPrescription, salesReport,
  orderReport, inventoryReport, adminListCoupons, saveCoupon, deleteCoupon, toggleCoupon,
  type ProductInput,
} from '../services/admin';
import { updateOrderStatus } from '../services/orders';

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };

function render(res: Response, view: string, data: Record<string, unknown> = {}): void {
  data.adminNav = adminNav(res.req.path);
  res.render(view, data, (err, body) => {
    if (err) throw err;
    const layout = view.startsWith('admin/') ? 'layouts/admin' : 'layouts/main';
    res.render(layout, { ...data, body }, (layoutErr, html) => {
      if (layoutErr) throw layoutErr;
      res.send(html);
    });
  });
}

function adminNav(current: string): { href: string; label: string; icon: string; active: boolean }[] {
  const items = [
    { href: '/admin', label: 'Overview', icon: 'layout-dashboard' },
    { href: '/admin/orders', label: 'Orders', icon: 'shopping-bag' },
    { href: '/admin/prescriptions', label: 'Prescriptions', icon: 'clipboard-list' },
    { href: '/admin/products', label: 'Products', icon: 'pill' },
    { href: '/admin/categories', label: 'Categories', icon: 'tags' },
    { href: '/admin/inventory', label: 'Inventory', icon: 'boxes' },
    { href: '/admin/customers', label: 'Customers', icon: 'users' },
    { href: '/admin/coupons', label: 'Coupons', icon: 'ticket-percent' },
    { href: '/admin/reports', label: 'Reports', icon: 'chart-column' },
  ];
  return items.map((i) => ({ ...i, active: i.href === '/admin' ? current === '/admin' : current.startsWith(i.href) }));
}

function boolish(value: unknown): boolean {
  return value === 'on' || value === 'true' || value === '1' || value === true;
}

function numish(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const productSchema = z.object({
  name: z.string().trim().min(2, 'Enter a product name.').max(160),
  sku: z.string().trim().min(2, 'Enter a SKU.').max(40),
  categoryId: z.coerce.number().int().positive('Choose a category.'),
  brandId: z.coerce.number().int().positive().optional().nullable(),
  shortDescription: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(4000).optional().default(''),
  packSize: z.string().trim().max(80).optional().default(''),
  unit: z.string().trim().max(30).optional().default('piece'),
  price: z.coerce.number().min(0, 'Price cannot be negative.'),
  discountPrice: z.coerce.number().min(0).optional().nullable(),
  stockQuantity: z.coerce.number().int().min(0, 'Stock cannot be negative.'),
  lowStockThreshold: z.coerce.number().int().min(0).default(10),
  metaTitle: z.string().trim().max(160).optional().default(''),
  metaDescription: z.string().trim().max(300).optional().default(''),
});

export default function registerAdminRoutes(app: Express): void {
  // Everything under /admin requires an administrator session.
  app.use('/admin', requireAdmin);
  app.use('/admin', (_req, res, next) => {
    res.locals.metaRobots = 'noindex';
    next();
  });

  // ── Overview ─────────────────────────────────────────────────────────
  app.get(
    '/admin',
    wrap(async (_req, res) => {
      const [stats, series, top, recent] = await Promise.all([
        getDashboardStats(),
        getSalesSeries(14),
        getTopProducts(5),
        adminListOrders({ limit: 6 }),
      ]);
      const lowStock = await many(
        `SELECT id, name, sku, stock_quantity, low_stock_threshold FROM products
         WHERE is_active AND stock_quantity <= low_stock_threshold ORDER BY stock_quantity ASC LIMIT 6`,
      );
      res.locals.pageTitle = `Dashboard — ${env.store.name} admin`;
      render(res, 'admin/dashboard', {
        stats, series, top, recent: recent.rows, lowStock,
        maxSale: Math.max(1, ...series.map((s) => Number(s.sales))),
      });
    }),
  );

  // ── Orders ───────────────────────────────────────────────────────────
  app.get(
    '/admin/orders',
    wrap(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const page = Math.max(1, Number(req.query.page) || 1);
      const result = await adminListOrders({ status, q, limit: 25, offset: (page - 1) * 25 });
      res.locals.pageTitle = 'Orders — admin';
      render(res, 'admin/orders', {
        ...result, status, q, page, pages: Math.max(1, Math.ceil(result.total / 25)),
        statuses: ORDER_STATUSES, labels: ORDER_STATUS_LABELS,
      });
    }),
  );

  app.get(
    '/admin/orders/:id',
    wrap(async (req, res) => {
      const data = await adminGetOrder(Number(req.params.id));
      res.locals.pageTitle = `Order ${data.order.order_number} — admin`;
      render(res, 'admin/order-detail', { ...data, statuses: ORDER_STATUSES, labels: ORDER_STATUS_LABELS });
    }),
  );

  app.post(
    '/admin/orders/:id/status',
    wrap(async (req, res) => {
      const status = String(req.body.status) as OrderStatus;
      if (!ORDER_STATUSES.includes(status)) throw new HttpError(422, 'Unknown order status.');
      await updateOrderStatus(Number(req.params.id), status, req.session.user!.id, String(req.body.note ?? ''));
      res.locals.flash('success', `Order status updated to “${ORDER_STATUS_LABELS[status]}”.`);
      res.redirect(`/admin/orders/${req.params.id}`);
    }),
  );

  app.post(
    '/admin/orders/:id/note',
    wrap(async (req, res) => {
      await query('UPDATE orders SET admin_note=$1, updated_at=now() WHERE id=$2', [String(req.body.note ?? '').slice(0, 1000), req.params.id]);
      res.locals.flash('success', 'Internal note saved.');
      res.redirect(`/admin/orders/${req.params.id}`);
    }),
  );

  // ── Prescriptions ────────────────────────────────────────────────────
  app.get(
    '/admin/prescriptions',
    wrap(async (req, res) => {
      const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
      const prescriptions = await adminListPrescriptions(status);
      res.locals.pageTitle = 'Prescriptions — admin';
      render(res, 'admin/prescriptions', { prescriptions, status });
    }),
  );

  // Files are streamed only to authenticated administrators.
  app.get(
    '/admin/prescriptions/:id/file',
    wrap(async (req, res) => {
      const rx = await one<{ stored_name: string; mime_type: string; original_name: string }>(
        'SELECT stored_name, mime_type, original_name FROM prescriptions WHERE id=$1',
        [req.params.id],
      );
      if (!rx) throw new HttpError(404, 'Prescription not found.');
      const filePath = path.join(env.paths.prescriptions, path.basename(rx.stored_name));
      if (!fs.existsSync(filePath)) throw new HttpError(404, 'The stored file is missing.');
      res.setHeader('Content-Type', rx.mime_type);
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(rx.original_name)}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      fs.createReadStream(filePath).pipe(res);
    }),
  );

  app.post(
    '/admin/prescriptions/:id/review',
    wrap(async (req, res) => {
      const decision = req.body.decision === 'approved' ? 'approved' : 'rejected';
      await reviewPrescription(Number(req.params.id), decision, String(req.body.note ?? '').slice(0, 1000), req.session.user!.id);
      res.locals.flash('success', decision === 'approved' ? 'Prescription approved.' : 'Prescription rejected.');
      const target = typeof req.body.returnTo === 'string' && req.body.returnTo.startsWith('/')
        ? req.body.returnTo
        : '/admin/prescriptions';
      res.redirect(target);
    }),
  );

  // ── Products ─────────────────────────────────────────────────────────
  app.get(
    '/admin/products',
    wrap(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const lowStock = req.query.low_stock === '1';
      const page = Math.max(1, Number(req.query.page) || 1);
      const [result, categories, brands] = await Promise.all([
        adminListProducts({ q, lowStock, limit: 25, offset: (page - 1) * 25 }),
        adminListCategories(),
        adminListBrands(),
      ]);
      res.locals.pageTitle = 'Products — admin';
      render(res, 'admin/products', {
        ...result, q, lowStock, page, pages: Math.max(1, Math.ceil(result.total / 25)), categories, brands,
      });
    }),
  );

  app.get(
    '/admin/products/new',
    wrap(async (_req, res) => {
      const [categories, brands] = await Promise.all([adminListCategories(), adminListBrands()]);
      res.locals.pageTitle = 'New product — admin';
      render(res, 'admin/product-form', { product: null, categories, brands, images: [], alternatives: [], error: null, values: {} });
    }),
  );

  app.post(
    '/admin/products/new',
    productImageUpload.single('image'),
    verifyMultipartCsrf,
    wrap(async (req, res) => {
      const categories = await adminListCategories();
      const brands = await adminListBrands();
      try {
        const parsed = productSchema.parse(req.body);
        const input: ProductInput = {
          ...parsed,
          brandId: parsed.brandId ?? null,
          discountPrice: parsed.discountPrice && parsed.discountPrice > 0 ? parsed.discountPrice : null,
          requiresPrescription: boolish(req.body.requiresPrescription),
          isActive: req.body.isActive === undefined ? true : boolish(req.body.isActive),
          isFeatured: boolish(req.body.isFeatured),
        };
        if (input.discountPrice !== null && input.discountPrice >= input.price) {
          throw new HttpError(422, 'The discount price must be lower than the regular price.');
        }
        const id = await createProduct(input, req.session.user!.id);
        if (req.file) {
          await setProductImage(id, `/assets/images/products/${req.file.filename}`, input.name);
        }
        res.locals.flash('success', `${input.name} has been added to the catalogue.`);
        res.redirect('/admin/products');
      } catch (error) {
        res.locals.pageTitle = 'New product — admin';
        res.status(error instanceof HttpError ? error.status : 422);
        render(res, 'admin/product-form', {
          product: null, categories, brands, images: [], alternatives: [],
          error: error instanceof Error ? error.message : 'Please check the form.',
          values: req.body,
        });
      }
    }),
  );

  app.get(
    '/admin/products/:id/edit',
    wrap(async (req, res) => {
      const [data, categories, brands] = await Promise.all([
        adminGetProduct(Number(req.params.id)),
        adminListCategories(),
        adminListBrands(),
      ]);
      res.locals.pageTitle = `Edit ${data.product.name} — admin`;
      render(res, 'admin/product-form', {
        product: data.product, categories, brands, images: data.images,
        alternatives: data.alternatives, error: null, values: data.product,
      });
    }),
  );

  app.post(
    '/admin/products/:id/edit',
    productImageUpload.single('image'),
    verifyMultipartCsrf,
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      try {
        const parsed = productSchema.parse(req.body);
        const input: ProductInput = {
          ...parsed,
          brandId: parsed.brandId ?? null,
          discountPrice: parsed.discountPrice && parsed.discountPrice > 0 ? parsed.discountPrice : null,
          requiresPrescription: boolish(req.body.requiresPrescription),
          isActive: req.body.isActive === undefined ? true : boolish(req.body.isActive),
          isFeatured: boolish(req.body.isFeatured),
        };
        if (input.discountPrice !== null && input.discountPrice >= input.price) {
          throw new HttpError(422, 'The discount price must be lower than the regular price.');
        }
        await updateProduct(id, input);
        if (parsed.stockQuantity !== undefined) {
          const current = await one<{ stock_quantity: number }>('SELECT stock_quantity FROM products WHERE id=$1', [id]);
          if (current && current.stock_quantity !== parsed.stockQuantity) {
            await setProductStock(id, parsed.stockQuantity, 'adjustment', 'Stock edited on product form', req.session.user!.id);
          }
        }
        if (req.file) await setProductImage(id, `/assets/images/products/${req.file.filename}`, input.name);
        res.locals.flash('success', 'Product saved.');
        res.redirect(`/admin/products/${id}/edit`);
      } catch (error) {
        const [data, categories, brands] = await Promise.all([
          adminGetProduct(id), adminListCategories(), adminListBrands(),
        ]);
        res.locals.pageTitle = 'Edit product — admin';
        res.status(error instanceof HttpError ? error.status : 422);
        render(res, 'admin/product-form', {
          product: data.product, categories, brands, images: data.images, alternatives: data.alternatives,
          error: error instanceof Error ? error.message : 'Please check the form.',
          values: { ...data.product, ...req.body },
        });
      }
    }),
  );

  app.post(
    '/admin/products/:id/toggle',
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      const active = boolish(req.body.active);
      await toggleProductActive(id, active);
      res.locals.flash('success', active ? 'Product activated.' : 'Product deactivated (hidden from the storefront).');
      res.redirect(req.body.returnTo || '/admin/products');
    }),
  );

  app.post(
    '/admin/products/:id/stock',
    wrap(async (req, res) => {
      const qty = numish(req.body.quantity, -1);
      if (qty < 0) throw new HttpError(422, 'Enter a valid stock quantity.');
      await setProductStock(Number(req.params.id), qty, String(req.body.reason || 'adjustment'), String(req.body.note ?? ''), req.session.user!.id);
      res.locals.flash('success', 'Stock updated.');
      res.redirect(req.body.returnTo || `/admin/products/${req.params.id}/edit`);
    }),
  );

  app.post(
    '/admin/products/:id/alternatives',
    wrap(async (req, res) => {
      const ids = String(req.body.alternativeIds ?? '')
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      await setAlternatives(Number(req.params.id), ids);
      res.locals.flash('success', 'Alternative products updated.');
      res.redirect(`/admin/products/${req.params.id}/edit`);
    }),
  );

  // ── Categories & brands ──────────────────────────────────────────────
  app.get(
    '/admin/categories',
    wrap(async (_req, res) => {
      const [categories, brands] = await Promise.all([adminListCategories(), adminListBrands()]);
      res.locals.pageTitle = 'Categories — admin';
      render(res, 'admin/categories', { categories, brands, error: null });
    }),
  );

  app.post(
    '/admin/categories',
    wrap(async (req, res) => {
      await upsertCategory({
        id: req.body.id ? Number(req.body.id) : undefined,
        name: String(req.body.name ?? '').trim(),
        slug: String(req.body.slug ?? '').trim() || undefined,
        description: String(req.body.description ?? ''),
        icon: String(req.body.icon ?? 'pill'),
        sortOrder: numish(req.body.sortOrder, 100),
        isActive: req.body.isActive === undefined ? true : boolish(req.body.isActive),
        parentId: req.body.parentId ? Number(req.body.parentId) : null,
      });
      res.locals.flash('success', 'Category saved.');
      res.redirect('/admin/categories');
    }),
  );

  app.post(
    '/admin/categories/:id/delete',
    wrap(async (req, res) => {
      await deleteCategory(Number(req.params.id));
      res.locals.flash('success', 'Category deleted.');
      res.redirect('/admin/categories');
    }),
  );

  app.post(
    '/admin/brands',
    wrap(async (req, res) => {
      await upsertBrand({ id: req.body.id ? Number(req.body.id) : undefined, name: String(req.body.name ?? '').trim() });
      res.locals.flash('success', 'Brand saved.');
      res.redirect('/admin/categories');
    }),
  );

  // ── Inventory ────────────────────────────────────────────────────────
  app.get(
    '/admin/inventory',
    wrap(async (_req, res) => {
      const data = await inventoryOverview();
      res.locals.pageTitle = 'Inventory — admin';
      render(res, 'admin/inventory', data);
    }),
  );

  // ── Customers ────────────────────────────────────────────────────────
  app.get(
    '/admin/customers',
    wrap(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const customers = await adminListCustomers(q);
      res.locals.pageTitle = 'Customers — admin';
      render(res, 'admin/customers', { customers, q });
    }),
  );

  app.get(
    '/admin/customers/:id',
    wrap(async (req, res) => {
      const data = await adminGetCustomer(Number(req.params.id));
      res.locals.pageTitle = `Customer — admin`;
      render(res, 'admin/customer-detail', data);
    }),
  );

  app.post(
    '/admin/customers/:id/toggle',
    wrap(async (req, res) => {
      await setCustomerActive(Number(req.params.id), boolish(req.body.active));
      res.locals.flash('success', 'Customer account updated.');
      res.redirect(`/admin/customers/${req.params.id}`);
    }),
  );

  // ── Coupons ──────────────────────────────────────────────────────────
  app.get(
    '/admin/coupons',
    wrap(async (_req, res) => {
      const coupons = await adminListCoupons();
      res.locals.pageTitle = 'Coupons — admin';
      render(res, 'admin/coupons', { coupons, error: null });
    }),
  );

  app.post(
    '/admin/coupons',
    wrap(async (req, res) => {
      await saveCoupon({
        id: req.body.id ? Number(req.body.id) : undefined,
        code: String(req.body.code ?? '').trim(),
        description: String(req.body.description ?? ''),
        discountType: req.body.discountType === 'fixed' ? 'fixed' : 'percentage',
        discountValue: numish(req.body.discountValue, 0),
        minOrderTotal: numish(req.body.minOrderTotal, 0),
        maxDiscount: req.body.maxDiscount ? numish(req.body.maxDiscount, 0) : null,
        usageLimit: req.body.usageLimit ? numish(req.body.usageLimit, 0) : null,
        expiresAt: req.body.expiresAt ? String(req.body.expiresAt) : null,
        isActive: req.body.isActive === undefined ? true : boolish(req.body.isActive),
      });
      res.locals.flash('success', 'Coupon saved.');
      res.redirect('/admin/coupons');
    }),
  );

  app.post(
    '/admin/coupons/:id/delete',
    wrap(async (req, res) => {
      await deleteCoupon(Number(req.params.id));
      res.locals.flash('success', 'Coupon deleted.');
      res.redirect('/admin/coupons');
    }),
  );

  app.post(
    '/admin/coupons/:id/toggle',
    wrap(async (req, res) => {
      await toggleCoupon(Number(req.params.id), boolish(req.body.active));
      res.locals.flash('success', 'Coupon updated.');
      res.redirect('/admin/coupons');
    }),
  );

  // ── Reports ──────────────────────────────────────────────────────────
  app.get(
    '/admin/reports',
    wrap(async (req, res) => {
      const range = (['daily', 'weekly', 'monthly'].includes(String(req.query.range)) ? String(req.query.range) : 'daily') as
        | 'daily' | 'weekly' | 'monthly';
      const [sales, orders, inventory, top] = await Promise.all([
        salesReport(range), orderReport(), inventoryReport(), getTopProducts(10),
      ]);
      const trends = await getSalesSeries(30);
      res.locals.pageTitle = 'Reports — admin';
      render(res, 'admin/reports', {
        range, sales, orders, inventory, top, trends,
        maxTrend: Math.max(1, ...trends.map((t) => Number(t.sales))),
        categoryTree: await getCategoryTree(false),
      });
    }),
  );

  // ── Settings ─────────────────────────────────────────────────────────
  app.get(
    '/admin/settings',
    wrap(async (_req, res) => {
      const settings = await many('SELECT * FROM settings ORDER BY key');
      res.locals.pageTitle = 'Settings — admin';
      render(res, 'admin/settings', { settings });
    }),
  );

  app.post(
    '/admin/settings',
    wrap(async (req, res) => {
      const keys = ['support_whatsapp', 'support_phone', 'support_hours', 'delivery_fee', 'free_delivery_threshold'];
      for (const key of keys) {
        if (req.body[key] === undefined) continue;
        await query(
          `INSERT INTO settings (key, value) VALUES ($1,$2)
           ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
          [key, String(req.body[key]).slice(0, 200)],
        );
      }
      res.locals.flash('success', 'Store settings saved.');
      res.redirect('/admin/settings');
    }),
  );
}
