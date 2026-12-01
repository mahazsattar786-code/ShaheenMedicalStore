import type { Express, Request, Response } from 'express';
import { listProducts, getProductBySlug } from '../services/catalog';
import { getCart, validateCoupon } from '../services/cart';
import { toggleWishlist } from '../services/wishlist';
import { requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { cartAddSchema } from '../validation/schemas';
import { addToCart, removeFromCart, updateQuantity } from '../services/cart-mutations';

/** JSON API used by the client-side TypeScript (search, live cart updates). */
export default function registerApiRoutes(app: Express): void {
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'shaheen-medical-store', time: new Date().toISOString() });
  });

  // Live product search suggestions
  app.get('/api/search', async (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 1) {
      res.json({ results: [] });
      return;
    }
    const { items } = await listProducts({ q, limit: 6, sort: 'popular', availability: 'in_stock' });
    res.json({
      results: items.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        packSize: p.packSize,
        price: p.finalPrice,
        wasPrice: p.discountPrice ? p.price : null,
        image: p.image,
        requiresPrescription: p.requiresPrescription,
        stock: p.stock,
      })),
    });
  });

  app.get('/api/products', async (req, res) => {
    const { items, total } = await listProducts({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      sort: 'popular',
      limit: Number(req.query.limit) || 12,
    });
    res.json({ total, items });
  });

  app.get('/api/products/:slug', async (req, res) => {
    const product = await getProductBySlug(req.params.slug);
    if (!product) throw new HttpError(404, 'Product not found.');
    res.json(product);
  });

  // Cart operations — always re-priced from PostgreSQL
  app.get('/api/cart', async (req, res) => {
    res.json(await getCart(req));
  });

  app.post('/api/cart/add', async (req, res) => {
    const data = cartAddSchema.parse(req.body);
    const result = await addToCart(req, data.productId, data.quantity);
    res.status(result.ok ? 200 : 409).json({ ...result, cart: await getCart(req) });
  });

  app.post('/api/cart/update', async (req, res) => {
    const result = await updateQuantity(req, Number(req.body.productId), Number(req.body.quantity));
    res.status(result.ok ? 200 : 409).json({ ...result, cart: await getCart(req) });
  });

  app.post('/api/cart/remove', async (req, res) => {
    await removeFromCart(req, Number(req.body.productId));
    res.json({ ok: true, cart: await getCart(req) });
  });

  app.post('/api/cart/coupon', async (req, res) => {
    const cart = await getCart(req);
    const result = await validateCoupon(String(req.body.code ?? ''), cart.subtotal);
    if (result.valid) req.session.couponCode = result.code;
    res.status(result.valid ? 200 : 422).json({ ...result, cart: await getCart(req) });
  });

  app.post('/api/wishlist/toggle', requireAuth, async (req, res) => {
    const saved = await toggleWishlist(req.session.user!.id, Number(req.body.productId));
    res.json({ ok: true, saved });
  });
}
