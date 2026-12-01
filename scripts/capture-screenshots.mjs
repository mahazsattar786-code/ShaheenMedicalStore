/**
 * Visual QA helper — renders key pages with Playwright and writes PNGs to
 * docs/screenshots/. Run in CI (or locally with `npx playwright install`).
 *
 * Covers the public storefront, an authenticated customer flow (add to cart →
 * checkout) and the admin area, because those are the screens most likely to
 * regress without anyone noticing.
 */
// Playwright is installed in CI only (npm i --no-save playwright).
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const ADMIN = { email: 'admin@shaheenmedical.pk', password: 'Admin@12345' };
const CUSTOMER = { email: 'customer@example.com', password: 'Customer@12345' };

const browser = await chromium.launch();

async function shoot(ctx, name, url, opts = {}) {
  const page = await ctx.newPage();
  const res = await page
    .goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 })
    .catch((e) => console.error(name, e.message));
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  await page.screenshot({ path: path.join(OUT, `${name}-full.png`), fullPage: true });
  console.log(`captured ${name} ${res ? res.status() : 'ERR'}`);
  if (opts.keepOpen) return page;
  await page.close();
  return null;
}

/** Signs in through the real form so CSRF + session handling are exercised. */
async function signIn(ctx, creds, label) {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', creds.email);
  await page.fill('input[name="password"]', creds.password);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle', timeout: 20000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);
  const url = page.url();
  const ok = !url.includes('/login');
  console.log(`${label} sign-in → ${ok ? 'ok' : 'FAILED'} (${url})`);
  if (!ok) {
    const flash = await page.locator('[role="alert"], .alert, .flash').first().textContent().catch(() => '');
    console.log(`${label} flash: ${(flash || '').trim().slice(0, 160)}`);
  }
  await page.close();
  return ok;
}

/* ── public storefront ─────────────────────────────────────────────────── */
const publicPages = [
  ['home', '/', 1440],
  ['home-mobile', '/', 420],
  ['products', '/products', 1440],
  ['products-mobile', '/products', 420],
  ['product', '/product/panadol-tablets', 1440],
  ['cart', '/cart', 1440],
  ['login', '/login', 1440],
  ['about', '/about', 1440],
  ['contact', '/contact', 1440],
  ['track-order', '/track-order', 1440],
];

for (const [name, url, width] of publicPages) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  await shoot(ctx, name, url);
  await ctx.close();
}

/* ── customer: add to cart then checkout ───────────────────────────────── */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/product/panadol-tablets`, { waitUntil: 'networkidle' });
  await Promise.all([
    page.waitForURL(/\/cart/, { timeout: 15000 }).catch(() => {}),
    page.click('button[type="submit"]:has-text("Add to cart")'),
  ]);
  console.log(`add-to-cart → ${page.url().includes('/cart') ? 'cart' : page.url()}`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'cart-filled.png') });
  await page.goto(`${BASE}/checkout`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, 'checkout.png'), fullPage: true });
  console.log(`captured checkout (${page.url()})`);
  await ctx.close();
}

/* ── admin ─────────────────────────────────────────────────────────────── */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (await signIn(ctx, ADMIN, 'admin')) {
    for (const [name, url] of [
      ['admin-dashboard', '/admin'],
      ['admin-products', '/admin/products'],
      ['admin-orders', '/admin/orders'],
      ['admin-inventory', '/admin/inventory'],
      ['admin-prescriptions', '/admin/prescriptions'],
    ]) {
      await shoot(ctx, name, url);
    }
  }
  await ctx.close();
}

/* ── signed-in customer account page ───────────────────────────────────── */
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (await signIn(ctx, CUSTOMER, 'customer')) {
    await shoot(ctx, 'account', '/account');
  }
  await ctx.close();
}

await browser.close();
console.log('screenshots complete');
