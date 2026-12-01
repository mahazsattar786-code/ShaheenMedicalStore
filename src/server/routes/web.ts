import type { Express, Request, Response, NextFunction } from 'express';
import { env } from '../config';
import {
  listProducts, getCategoryTree, getBrands, getProductBySlug, getProductImages,
  getAlternatives, getReviews, getPriceBounds, getProductById,
} from '../services/catalog';
import { getCart, validateCoupon, mergeGuestCart } from '../services/cart';
import { listWishlist, toggleWishlist, addToWishlist } from '../services/wishlist';
import { authenticate, registerCustomer, changePassword } from '../services/auth';
import {
  placeOrder, listOrdersForUser, getOrderForUser, cancelOrderByCustomer,
} from '../services/orders';
import { requireAuth, wantsJson } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import {
  loginSchema, registerSchema, checkoutSchema, cartAddSchema, couponSchema,
  contactSchema, passwordSchema, trackOrderSchema,
} from '../validation/schemas';
import { prescriptionUpload } from '../middleware/upload';
import { verifyMultipartCsrf } from '../middleware/csrf';
import { query, one } from '../db/pool';
import { formatPKR } from '../../shared/format';
import { ORDER_STATUSES } from '../../shared/types';

function render(res: Response, view: string, data: Record<string, unknown> = {}): void {
  res.render(view, data, (err, body) => {
    if (err) throw err;
    const layout = view.startsWith('admin/') ? 'layouts/admin' : 'layouts/main';
    res.render(layout, { ...data, body }, (layoutErr, html) => {
      if (layoutErr) throw layoutErr;
      res.send(html);
    });
  });
}

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };

/** Validate a `?next=` redirect target so it can never leave the site. */
function safeNext(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (!value.startsWith('/') || value.startsWith('//')) return '';
  return value;
}

export default function registerWebRoutes(app: Express): void {
  // ── Home ───────────────────────────────────────────────────────────────
  app.get(
    '/',
    wrap(async (_req, res) => {
      const [featured, fresh, categories] = await Promise.all([
        listProducts({ featured: true, limit: 10, sort: 'popular' }),
        listProducts({ sort: 'popular', limit: 10 }),
        getCategoryTree(),
      ]);
      const products = featured.items.length >= 8 ? featured.items.slice(0, 10) : fresh.items.slice(0, 10);
      const total = await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM products WHERE is_active');
      res.locals.pageTitle = `${env.store.name} — Everyday care, close to home`;
      res.locals.metaDescription =
        'Medicines, personal care, vitamins and everyday health essentials at Shaheen Medical Centre, Shinkiari. Check availability, order online, or contact the store.';
      res.locals.jsonLd = [
        {
          '@context': 'https://schema.org',
          '@type': 'Pharmacy',
          name: env.store.name,
          telephone: env.store.phone,
          address: {
            '@type': 'PostalAddress',
            streetAddress: env.store.address,
            addressLocality: 'Shinkiari',
            addressRegion: 'Khyber Pakhtunkhwa',
            addressCountry: 'PK',
          },
          openingHours: 'Mo-Su 08:30-22:00',
          url: env.publicBaseUrl,
        },
      ];
      render(res, 'pages/home', {
        products: products.map((p) => ({ ...p })),
        categories,
        productCount: total?.n ?? 0,
      });
    }),
  );

  // ── Catalogue ──────────────────────────────────────────────────────────
  app.get(
    '/products',
    wrap(async (req, res) => {
      const q = req.query;
      const page = Math.max(1, Number(q.page) || 1);
      const perPage = 12;
      const params = {
        q: typeof q.q === 'string' ? q.q.trim() : undefined,
        category: typeof q.category === 'string' ? q.category : undefined,
        brand: typeof q.brand === 'string' ? q.brand : undefined,
        minPrice: q.min ? Number(q.min) : undefined,
        maxPrice: q.max ? Number(q.max) : undefined,
        availability: (q.availability === 'in_stock' || q.availability === 'out_of_stock' ? q.availability : undefined) as
          | 'in_stock' | 'out_of_stock' | undefined,
        prescription: (q.rx === 'required' || q.rx === 'not_required' ? q.rx : undefined) as
          | 'required' | 'not_required' | undefined,
        sort: (['popular', 'newest', 'price_asc', 'price_desc', 'name'].includes(String(q.sort))
          ? String(q.sort)
          : 'popular') as 'popular' | 'newest' | 'price_asc' | 'price_desc' | 'name',
        onSale: q.sale === '1',
        limit: perPage,
        offset: (page - 1) * perPage,
      };

      const [result, categories, brands, bounds] = await Promise.all([
        listProducts(params),
        getCategoryTree(),
        getBrands(),
        getPriceBounds(),
      ]);

      const queryString = (overrides: Record<string, string | number | undefined>) => {
        const sp = new URLSearchParams();
        Object.entries({ ...q, ...overrides }).forEach(([k, v]) => {
          if (v !== undefined && v !== '' && v !== null && k !== 'page') sp.set(k, String(v));
        });
        if (overrides.page) sp.set('page', String(overrides.page));
        const s = sp.toString();
        return `/products${s ? `?${s}` : ''}`;
      };

      const activeCategory = categories.find((c) => c.slug === params.category) ??
        categories.flatMap((c) => c.children).find((c) => c.slug === params.category);

      res.locals.pageTitle = activeCategory
        ? `${activeCategory.name} — buy online at ${env.store.name}`
        : `All products — ${env.store.name}`;
      res.locals.metaDescription = activeCategory?.description ||
        'Browse medicines, vitamins, personal care, baby care, first aid and healthcare devices. Prices in PKR with home delivery in Shinkiari.';
      res.locals.jsonLd = [
        {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Products',
          numberOfItems: result.total,
          itemListElement: result.items.slice(0, 10).map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `${env.publicBaseUrl}/product/${p.slug}`,
            name: p.name,
          })),
        },
      ];

      render(res, 'pages/products', {
        products: result.items,
        total: result.total,
        page,
        perPage,
        pages: Math.max(1, Math.ceil(result.total / perPage)),
        categories,
        brands,
        bounds,
        activeCategory,
        filters: params,
        queryString,
        resultLabel: `${result.total} product${result.total === 1 ? '' : 's'}`,
      });
    }),
  );

  // ── Category shortcut ─────────────────────────────────────────────────
  app.get('/category/:slug', (req, res) => {
    res.redirect(301, `/products?category=${encodeURIComponent(req.params.slug)}`);
  });

  // ── Product detail ─────────────────────────────────────────────────────
  app.get(
    '/product/:slug',
    wrap(async (req, res) => {
      const product = await getProductBySlug(req.params.slug);
      if (!product) throw new HttpError(404, 'That product could not be found.');
      const [images, alternatives, reviews, related] = await Promise.all([
        getProductImages(product.id),
        getAlternatives(product.id),
        getReviews(product.id),
        listProducts({ category: product.categorySlug, limit: 5, sort: 'popular' }),
      ]);

      res.locals.pageTitle = `${product.name} (${product.packSize}) — PKR ${product.finalPrice.toLocaleString('en-PK')} | ${env.store.name}`;
      res.locals.metaDescription =
        product.shortDescription || `${product.name} available at ${env.store.name}. ${product.requiresPrescription ? 'Prescription required.' : ''}`;
      res.locals.canonicalUrl = `${env.publicBaseUrl}/product/${product.slug}`;
      res.locals.jsonLd = [
        {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.name,
          sku: product.sku,
          description: product.shortDescription,
          category: product.categoryName,
          brand: product.brandName ? { '@type': 'Brand', name: product.brandName } : undefined,
          offers: {
            '@type': 'Offer',
            priceCurrency: 'PKR',
            price: product.finalPrice,
            availability:
              product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            url: `${env.publicBaseUrl}/product/${product.slug}`,
            seller: { '@type': 'Organization', name: env.store.name },
          },
          ...(product.rating && product.reviewCount > 0
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: product.rating,
                  reviewCount: product.reviewCount,
                },
              }
            : {}),
        },
      ];

      render(res, 'pages/product', {
        product,
        images: images.length ? images : [{ url: product.image, alt_text: product.name }],
        alternatives,
        reviews,
        related: related.items.filter((r) => r.id !== product.id).slice(0, 4),
      });
    }),
  );

  // ── Static content pages ───────────────────────────────────────────────
  app.get(
    '/about',
    wrap(async (_req, res) => {
      res.locals.pageTitle = `About ${env.store.name} — your local medical store`;
      res.locals.metaDescription = `${env.store.name} is a neighbourhood medical store in Shinkiari, Mansehra, offering genuine medicines, personal care and everyday health essentials.`;
      const cats = await getCategoryTree();
      render(res, 'pages/about', { categories: cats });
    }),
  );

  app.get(
    '/contact',
    wrap(async (_req, res) => {
      res.locals.pageTitle = `Contact ${env.store.name} — phone, address & hours`;
      res.locals.metaDescription = `Visit ${env.store.name} at ${env.store.address}. Phone ${env.store.phone}. Open ${env.store.hours}.`;
      const cats = await getCategoryTree();
      render(res, 'pages/contact', { categories: cats, sent: false });
    }),
  );

  app.post(
    '/contact',
    wrap(async (req, res) => {
      const data = contactSchema.parse(req.body);
      await query(
        `INSERT INTO notifications (user_id, channel, type, title, body)
         VALUES ($1,'site','contact_message',$2,$3)`,
        [req.session.user?.id ?? null, `Website enquiry — ${data.name}`, `${data.phone} · ${data.message}`],
      );
      res.locals.flash('success', 'Thank you — your message has been sent to the store.');
      res.redirect('/contact');
    }),
  );

  // ── Authentication ─────────────────────────────────────────────────────
  app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect(safeNext(req.query.next) || '/account');
    res.locals.pageTitle = `Sign in — ${env.store.name}`;
    render(res, 'pages/login', { next: safeNext(req.query.next), error: null, email: '' });
  });

  app.post(
    '/login',
    wrap(async (req, res) => {
      const next = safeNext(req.body.next);
      try {
        const data = loginSchema.parse(req.body);
        const user = await authenticate(data.email, data.password);
        req.session.regenerate((err) => {
          if (err) throw err;
          req.session.user = user;
          req.session.flash = [{ type: 'success', message: `Welcome back, ${user.fullName.split(' ')[0]}.` }];
          void (async () => {
            await mergeGuestCart(req);
            const target = next || (user.role === 'customer' ? '/account' : '/admin');
            res.redirect(target);
          })();
        });
      } catch (error) {
        if (error instanceof HttpError) {
          res.locals.pageTitle = `Sign in — ${env.store.name}`;
          res.status(401);
          return render(res, 'pages/login', {
            next,
            error: error.message,
            email: typeof req.body.email === 'string' ? req.body.email : '',
          });
        }
        throw error;
      }
    }),
  );

  app.get('/register', (req, res) => {
    if (req.session.user) return res.redirect('/account');
    res.locals.pageTitle = `Create an account — ${env.store.name}`;
    render(res, 'pages/register', { next: safeNext(req.query.next), error: null, values: {} });
  });

  app.post(
    '/register',
    wrap(async (req, res) => {
      try {
        const data = registerSchema.parse(req.body);
        const user = await registerCustomer(data);
        req.session.regenerate((err) => {
          if (err) throw err;
          req.session.user = user;
          req.session.flash = [{ type: 'success', message: 'Your account is ready. Welcome to Shaheen Medical Centre.' }];
          void (async () => {
            await mergeGuestCart(req);
            res.redirect(safeNext(req.body.next) || '/account');
          })();
        });
      } catch (error) {
        if (error instanceof HttpError) {
          res.locals.pageTitle = `Create an account — ${env.store.name}`;
          res.status(409);
          return render(res, 'pages/register', {
            next: safeNext(req.body.next),
            error: error.message,
            values: req.body,
          });
        }
        throw error;
      }
    }),
  );

  app.post('/logout', (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('smc.sid');
      res.redirect('/');
    });
  });

  // ── Cart ───────────────────────────────────────────────────────────────
  app.get(
    '/cart',
    wrap(async (req, res) => {
      const cart = await getCart(req);
      res.locals.pageTitle = `Your cart — ${env.store.name}`;
      render(res, 'pages/cart', { cart });
    }),
  );

  app.post(
    '/cart/add',
    wrap(async (req, res) => {
      const data = cartAddSchema.parse(req.body);
      const product = await getProductById(data.productId);
      if (!product || !product.stock) throw new HttpError(404, 'That product is no longer available.');

      // find/create active cart then upsert the line (quantities are clamped server-side)
      const { addToCart } = await import('../services/cart-mutations');
      const result = await addToCart(req, data.productId, data.quantity);

      if (wantsJson(req)) {
        const cart = await getCart(req);
        res.json({ ok: true, message: result.message, cart });
        return;
      }
      res.locals.flash(result.ok ? 'success' : 'error', result.message);
      const back = safeNext(req.body.returnTo) || req.get('referer') || '/cart';
      res.redirect(back);
    }),
  );

  app.post(
    '/cart/update',
    wrap(async (req, res) => {
      const { updateQuantity } = await import('../services/cart-mutations');
      const productId = Number(req.body.productId);
      const quantity = Number(req.body.quantity);
      const result = await updateQuantity(req, productId, quantity);
      if (wantsJson(req)) {
        res.json({ ok: result.ok, message: result.message, cart: await getCart(req) });
        return;
      }
      res.locals.flash(result.ok ? 'success' : 'error', result.message);
      res.redirect('/cart');
    }),
  );

  app.post(
    '/cart/remove',
    wrap(async (req, res) => {
      const { removeFromCart } = await import('../services/cart-mutations');
      await removeFromCart(req, Number(req.body.productId));
      if (wantsJson(req)) {
        res.json({ ok: true, cart: await getCart(req) });
        return;
      }
      res.locals.flash('success', 'Item removed from your cart.');
      res.redirect('/cart');
    }),
  );

  app.post(
    '/cart/coupon',
    wrap(async (req, res) => {
      const data = couponSchema.parse(req.body);
      const cart = await getCart(req);
      const result = await validateCoupon(data.code, cart.subtotal);
      if (!result.valid) {
        res.locals.flash('error', result.message);
      } else {
        req.session.couponCode = result.code;
        res.locals.flash('success', result.message);
      }
      res.redirect('/cart');
    }),
  );

  app.post('/cart/coupon/remove', (req, res) => {
    delete req.session.couponCode;
    res.locals.flash('info', 'Promotional code removed.');
    res.redirect('/cart');
  });

  // ── Checkout ───────────────────────────────────────────────────────────
  app.get(
    '/checkout',
    wrap(async (req, res) => {
      const cart = await getCart(req);
      if (cart.items.length === 0) {
        res.locals.flash('info', 'Your cart is empty — add a few products first.');
        return res.redirect('/cart');
      }
      const profile = req.session.user
        ? await one<{ full_name: string; email: string; phone: string | null }>(
            'SELECT full_name, email, phone FROM users WHERE id=$1',
            [req.session.user.id],
          )
        : null;
      res.locals.pageTitle = `Checkout — ${env.store.name}`;
      render(res, 'pages/checkout', { cart, profile, values: {}, error: null });
    }),
  );

  app.post(
    '/checkout',
    prescriptionUpload.array('prescriptions', 4),
    verifyMultipartCsrf,
    wrap(async (req, res) => {
      const cart = await getCart(req);
      if (cart.items.length === 0) return res.redirect('/cart');

      try {
        const data = checkoutSchema.parse(req.body);
        if (cart.requiresPrescription && (!req.files || (req.files as Express.Multer.File[]).length === 0)) {
          throw new HttpError(422, 'This order contains prescription-only medicines. Please attach a prescription.');
        }
        const files = (req.files as Express.Multer.File[] | undefined) ?? [];
        const order = await placeOrder(
          {
            customerName: data.customerName,
            customerPhone: data.customerPhone,
            customerEmail: data.customerEmail,
            line1: data.line1,
            line2: data.line2,
            city: data.city,
            postalCode: data.postalCode,
            notes: data.notes,
            paymentMethod: data.paymentMethod,
          },
          {
            userId: req.session.user?.id ?? null,
            sessionKey: req.session.cartKey ?? null,
            couponCode: req.session.couponCode,
            prescriptionFiles: files,
          },
        );
        delete req.session.couponCode;
        req.session.lastOrderNumber = order.orderNumber;
        res.redirect(`/order-confirmation/${order.orderNumber}`);
      } catch (error) {
        if (error instanceof HttpError) {
          res.locals.pageTitle = `Checkout — ${env.store.name}`;
          res.status(error.status);
          const profile = req.session.user
            ? await one<{ full_name: string; email: string; phone: string | null }>(
                'SELECT full_name, email, phone FROM users WHERE id=$1',
                [req.session.user.id],
              )
            : null;
          return render(res, 'pages/checkout', {
            cart: await getCart(req),
            profile,
            values: req.body,
            error: error.message,
          });
        }
        throw error;
      }
    }),
  );

  app.get(
    '/order-confirmation/:orderNumber',
    wrap(async (req, res) => {
      const orderNumber = req.params.orderNumber;
      if (req.session.lastOrderNumber !== orderNumber) {
        // Allow signed-in owners to review their confirmation later
        if (!req.session.user) return res.redirect('/track-order');
      }
      const result = await getOrderForUser(orderNumber, req.session.user?.id ?? null, true);
      if (!result) return res.redirect('/track-order');
      res.locals.pageTitle = `Order ${orderNumber} confirmed — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/order-confirmation', result);
    }),
  );

  // ── Order tracking (guest + customer) ─────────────────────────────────
  app.get('/track-order', (req, res) => {
    res.locals.pageTitle = `Track an order — ${env.store.name}`;
    render(res, 'pages/track-order', { error: null, orderNumber: '', order: null, items: [], history: [], prescriptions: [] });
  });

  app.post(
    '/track-order',
    wrap(async (req, res) => {
      try {
        const data = trackOrderSchema.parse(req.body);
        const result = await getOrderForUser(data.orderNumber, req.session.user?.id ?? null, true);
        if (!result) throw new HttpError(404, 'No order found with that number.');
        const phoneOk =
          String(result.order.customer_phone).replace(/\D/g, '').slice(-10) ===
          data.phone.replace(/\D/g, '').slice(-10);
        if (!phoneOk) throw new HttpError(403, 'That phone number does not match the order.');
        res.locals.pageTitle = `Order ${data.orderNumber} — ${env.store.name}`;
        render(res, 'pages/track-order', {
          error: null,
          orderNumber: data.orderNumber,
          order: result.order,
          items: result.items,
          history: result.history,
          prescriptions: result.prescriptions,
        });
      } catch (error) {
        res.locals.pageTitle = `Track an order — ${env.store.name}`;
        res.status(error instanceof HttpError ? error.status : 400);
        render(res, 'pages/track-order', {
          error: error instanceof Error ? error.message : 'Please check the details and try again.',
          orderNumber: String(req.body.orderNumber ?? ''),
          order: null,
          items: [],
          history: [],
          prescriptions: [],
        });
      }
    }),
  );

  // ── Customer account ───────────────────────────────────────────────────
  app.get(
    '/account',
    requireAuth,
    wrap(async (req, res) => {
      const userId = req.session.user!.id;
      const [orders, profile] = await Promise.all([listOrdersForUser(userId), getProfile(userId)]);
      res.locals.pageTitle = `My account — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/account', { orders, profile, activeTab: 'orders' });
    }),
  );

  app.get(
    '/account/orders/:orderNumber',
    requireAuth,
    wrap(async (req, res) => {
      const result = await getOrderForUser(req.params.orderNumber, req.session.user!.id);
      if (!result) throw new HttpError(404, 'Order not found.');
      res.locals.pageTitle = `Order ${req.params.orderNumber} — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/account-order', result);
    }),
  );

  app.post(
    '/account/orders/:orderNumber/cancel',
    requireAuth,
    wrap(async (req, res) => {
      const result = await getOrderForUser(req.params.orderNumber, req.session.user!.id);
      if (!result) throw new HttpError(404, 'Order not found.');
      await cancelOrderByCustomer(Number(result.order.id), req.session.user!.id);
      res.locals.flash('success', 'Your order has been cancelled and the items returned to stock.');
      res.redirect(`/account/orders/${req.params.orderNumber}`);
    }),
  );

  app.get(
    '/account/profile',
    requireAuth,
    wrap(async (req, res) => {
      const [profile, orders] = await Promise.all([getProfile(req.session.user!.id), listOrdersForUser(req.session.user!.id)]);
      res.locals.pageTitle = `Profile — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/account', { orders, profile, activeTab: 'profile', error: null });
    }),
  );

  app.post(
    '/account/profile',
    requireAuth,
    wrap(async (req, res) => {
      const fullName = String(req.body.fullName ?? '').trim();
      const phone = String(req.body.phone ?? '').trim();
      if (fullName.length < 2) throw new HttpError(422, 'Please enter your full name.');
      await query('UPDATE users SET full_name=$1, phone=$2, updated_at=now() WHERE id=$3', [
        fullName, phone || null, req.session.user!.id,
      ]);
      req.session.user!.fullName = fullName;
      res.locals.flash('success', 'Your profile has been updated.');
      res.redirect('/account/profile');
    }),
  );

  app.post(
    '/account/password',
    requireAuth,
    wrap(async (req, res) => {
      const data = passwordSchema.parse(req.body);
      await changePassword(req.session.user!.id, data.currentPassword, data.newPassword);
      res.locals.flash('success', 'Your password has been changed.');
      res.redirect('/account/profile');
    }),
  );

  // ── Wishlist ───────────────────────────────────────────────────────────
  app.get(
    '/wishlist',
    requireAuth,
    wrap(async (req, res) => {
      const items = await listWishlist(req.session.user!.id);
      res.locals.pageTitle = `Your wishlist — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/wishlist', { items });
    }),
  );

  app.post(
    '/wishlist/toggle',
    requireAuth,
    wrap(async (req, res) => {
      const productId = Number(req.body.productId);
      if (!Number.isInteger(productId)) throw new HttpError(400, 'Invalid product.');
      const added = await toggleWishlist(req.session.user!.id, productId);
      if (wantsJson(req)) {
        res.json({ ok: true, saved: added, message: added ? 'Saved to your wishlist.' : 'Removed from your wishlist.' });
        return;
      }
      res.locals.flash('success', added ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
      res.redirect(req.get('referer') || '/wishlist');
    }),
  );

  app.post(
    '/wishlist/add',
    requireAuth,
    wrap(async (req, res) => {
      await addToWishlist(req.session.user!.id, Number(req.body.productId));
      res.json({ ok: true });
    }),
  );

  // ── Notifications ─────────────────────────────────────────────────────
  app.get(
    '/account/notifications',
    requireAuth,
    wrap(async (req, res) => {
      const notifications = await query(
        'SELECT * FROM notifications WHERE user_id=$1 AND channel=\'site\' ORDER BY created_at DESC LIMIT 50',
        [req.session.user!.id],
      );
      res.locals.pageTitle = `Notifications — ${env.store.name}`;
      res.locals.metaRobots = 'noindex';
      render(res, 'pages/notifications', { notifications: notifications.rows });
    }),
  );

  app.post(
    '/account/notifications/read',
    requireAuth,
    wrap(async (req, res) => {
      await query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1', [req.session.user!.id]);
      res.redirect('/account/notifications');
    }),
  );

  // ── 410 for retired paths ──────────────────────────────────────────────
  app.get('/statuses', (_req, res) => {
    res.json({ statuses: ORDER_STATUSES, deliveryFee: formatPKR(env.store.deliveryFee) });
  });
}

async function getProfile(userId: number) {
  return one<{ id: number; full_name: string; email: string; phone: string | null; created_at: Date; role: string }>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.created_at, r.name AS role
     FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1`,
    [userId],
  );
}
