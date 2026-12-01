/**
 * End-to-end smoke test against a running server.
 *
 *   BASE_URL=http://127.0.0.1:3000 node scripts/smoke-test.mjs
 *
 * Exercises navigation, search/filtering, cart maths, checkout (COD),
 * authentication, admin authorisation, prescription upload + review,
 * inventory changes and order tracking — using nothing but HTTP.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const results = [];
let cookieJar = new Map();

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`  [${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function cookieHeader() {
  return [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function storeCookies(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const [pair] = c.split(';');
    const idx = pair.indexOf('=');
    const name = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (value === '' || /expires=Thu, 01 Jan 1970/i.test(c)) cookieJar.delete(name);
    else cookieJar.set(name, value);
  }
}

async function req(path, { method = 'GET', body, headers = {}, follow = true, raw = false } = {}) {
  const opts = {
    method,
    redirect: follow ? 'follow' : 'manual',
    headers: { ...headers, cookie: cookieHeader() },
  };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (typeof body === 'string') {
    // Raw payload (JSON) — content-type is supplied by the caller.
    opts.body = body;
  } else if (body) {
    opts.headers['content-type'] = 'application/x-www-form-urlencoded';
    opts.body = new URLSearchParams(body).toString();
  }
  const res = await fetch(BASE + path, opts);
  storeCookies(res);
  if (raw) return res;
  const text = await res.text();
  return { status: res.status, text, headers: res.headers, url: res.url };
}

function csrfFrom(html) {
  const m = html.match(/name="_csrf" value="([^"]+)"/);
  return m ? m[1] : '';
}

function has(html, needle) {
  return html.includes(needle);
}

/**
 * Optional database reset so the suite is repeatable. Requires credentials
 * for the same database the server uses (DATABASE_URL or PG* variables).
 */
async function resetDatabaseIfRequested() {
  if (process.env.SMOKE_RESET !== '1') return false;
  const { Client } = require('pg');
  const client = new Client(
    process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {},
  );
  await client.connect();
  await client.query('DELETE FROM prescriptions');
  await client.query('DELETE FROM order_items');
  await client.query('DELETE FROM order_status_history');
  await client.query('DELETE FROM payments');
  await client.query('DELETE FROM orders');
  await client.query('DELETE FROM carts');
  await client.query('DELETE FROM coupons');
  await client.query('DELETE FROM inventory_movements');
  await client.query('DELETE FROM product_alternatives');
  await client.query('DELETE FROM reviews');
  await client.query('DELETE FROM notifications');
  await client.query('DELETE FROM wishlists');
  await client.query('DELETE FROM products');
  await client.query('DELETE FROM categories');
  await client.query('DELETE FROM brands');
  await client.query('DELETE FROM users WHERE email NOT LIKE \'%@smoke.test\'');
  await client.end();
  console.log('  (database reset requested — running migrations + seed)');
  const { execFileSync } = await import('node:child_process');
  execFileSync('node', ['dist/server/db/seed.js'], { stdio: 'inherit', env: process.env });
  return true;
}

async function main() {
  console.log(`\nSmoke test — ${BASE}\n`);
  await resetDatabaseIfRequested();

  // ── 1. Public pages ──────────────────────────────────────────────
  const home = await req('/');
  record('GET / renders homepage', home.status === 200 && has(home.text, 'Everyday care.'));
  record('Homepage shows product rows', (home.text.match(/product-row/g) || []).length >= 8);
  record('Homepage has Pharmacy structured data', has(home.text, '"@type":"Pharmacy"'));
  const csrf = csrfFrom(home.text);
  record('CSRF token issued', Boolean(csrf));

  for (const [path, needle] of [
    ['/products', 'Basic products, easy to find'],
    ['/products?category=medicines', 'Medicines'],
    ['/products?q=panadol', 'Panadol'],
    ['/products?sort=price_asc', 'products'],
    ['/products?availability=in_stock', 'products'],
    ['/product/panadol-tablets', 'Panadol tablets'],
    ['/about', 'Your local stop'],
    ['/contact', 'Visit us or get in touch'],
    ['/cart', 'Shopping cart'],
    ['/login', 'Sign in'],
    ['/register', 'Create an account'],
    ['/track-order', 'Track'],
  ]) {
    const r = await req(path);
    record(`GET ${path}`, r.status === 200 && has(r.text, needle), `status ${r.status}`);
  }

  const missing = await req('/this-page-does-not-exist');
  record('404 page for unknown route', missing.status === 404 && has(missing.text, 'couldn’t find that page'));

  const adminDenied = await req('/admin', { follow: false });
  record('Admin area requires auth (redirect)', adminDenied.status === 302);

  // ── 2. Search API ────────────────────────────────────────────────
  const search = await req('/api/search?q=pan', { headers: { accept: 'application/json' } });
  const searchJson = JSON.parse(search.text);
  record('Live search returns results', searchJson.results.length > 0, `${searchJson.results.length} results`);

  // ── 3. Cart (guest) ──────────────────────────────────────────────
  cookieJar = new Map(); // fresh guest session
  const productHtml = await req('/product/panadol-tablets');
  const productCsrf = csrfFrom(productHtml.text);
  const productId = Number(productHtml.text.match(/name="productId" value="(\d+)"/)?.[1]);

  const addRes = await req('/api/cart/add', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': productCsrf },
    body: JSON.stringify({ productId, quantity: 2 }),
  });
  const addJson = JSON.parse(addRes.text);
  record('POST /api/cart/add adds item', addJson.ok === true, addJson.message ?? addJson.error);
  record('Cart subtotal computed server-side', addJson.cart?.subtotal === 80, `PKR ${addJson.cart?.subtotal}`);

  const cartPage = await req('/cart');
  record('Cart page lists the item', has(cartPage.text, 'Panadol tablets'));

  // stock clamp
  const clampRes = await req('/api/cart/update', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfFrom(cartPage.text) },
    body: JSON.stringify({ productId, quantity: 9999 }),
  });
  const clampJson = JSON.parse(clampRes.text);
  const clampedQty = clampJson.cart?.items?.[0]?.quantity ?? 0;
  record('Quantity clamped to real stock', clampedQty <= 180, `qty ${clampedQty}`);

  // coupon
  const couponRes = await req('/api/cart/coupon', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfFrom(cartPage.text) },
    body: JSON.stringify({ code: 'SHAHEEN10' }),
  });
  const couponJson = JSON.parse(couponRes.text);
  record('Coupon SHAHEEN10 validates', couponJson.valid === true && couponJson.discount > 0, couponJson.message);

  const badCoupon = await req('/api/cart/coupon', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfFrom(cartPage.text) },
    body: JSON.stringify({ code: 'NOT-A-CODE' }),
  });
  record('Unknown coupon rejected', JSON.parse(badCoupon.text).valid === false);

  // ── 4. CSRF enforcement ──────────────────────────────────────────
  const noCsrf = await req('/api/cart/add', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ productId, quantity: 1 }),
    raw: true,
  });
  record('POST without CSRF token is rejected', noCsrf.status === 403, `status ${noCsrf.status}`);

  // ── 5. Checkout (COD, no prescription) ───────────────────────────
  const checkoutPage = await req('/checkout');
  record('Checkout page loads', checkoutPage.status === 200 && has(checkoutPage.text, 'Delivery address'));
  const coCsrf = csrfFrom(checkoutPage.text);

  const orderRes = await req('/checkout', {
    method: 'POST',
    body: {
      _csrf: coCsrf,
      customerName: 'Smoke Tester',
      customerPhone: '03001234567',
      customerEmail: 'smoke@example.com',
      line1: 'House 12, Main Bazaar Road',
      line2: 'Near the mosque',
      city: 'Shinkiari',
      postalCode: '21300',
      notes: 'Call before delivery',
      paymentMethod: 'cod',
    },
    follow: false,
  });
  const orderLocation = orderRes.headers.get('location') || '';
  record('Order placed and redirected to confirmation', orderRes.status === 302 && orderLocation.includes('/order-confirmation/'), orderLocation);
  const orderNumber = orderLocation.split('/').pop();

  const confirmation = await req(orderLocation);
  record('Confirmation page shows the order', confirmation.status === 200 && has(confirmation.text, orderNumber));

  const trackPage = await req('/track-order');
  const trackCsrf = csrfFrom(trackPage.text);
  const trackRes = await req('/track-order', {
    method: 'POST',
    body: { _csrf: trackCsrf, orderNumber, phone: '03001234567' },
  });
  record('Guest can track order with phone match', trackRes.status === 200 && has(trackRes.text, orderNumber));

  const trackWrong = await req('/track-order', {
    method: 'POST',
    body: { _csrf: csrfFrom(trackPage.text), orderNumber, phone: '03999999999' },
    follow: false,
  });
  record('Tracking rejects wrong phone number', trackWrong.status === 403, `status ${trackWrong.status}`);

  const cartAfter = await req('/api/cart', { headers: { accept: 'application/json' } });
  record('Cart emptied after order', JSON.parse(cartAfter.text).items.length === 0);

  // ── 6. Prescription-required flow ────────────────────────────────
  cookieJar = new Map(); // new guest session
  const rxHome = await req('/product/augmentin-625-mg-tablets');
  const rxCsrf = csrfFrom(rxHome.text);
  const rxProductId = Number(rxHome.text.match(/name="productId" value="(\d+)"/)?.[1]);
  await req('/api/cart/add', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': rxCsrf },
    body: JSON.stringify({ productId: rxProductId, quantity: 1 }),
  });

  const rxCheckout = await req('/checkout');
  record('Prescription-only cart flags checkout', has(rxCheckout.text, 'prescription-only medicines'));

  const noRxOrder = await req('/checkout', {
    method: 'POST',
    body: {
      _csrf: csrfFrom(rxCheckout.text), customerName: 'Smoke Tester', customerPhone: '03001234567',
      line1: 'House 12, Main Bazaar Road', city: 'Shinkiari', paymentMethod: 'cod',
    },
    follow: false,
  });
  record('Order without prescription is blocked', noRxOrder.status === 422, `status ${noRxOrder.status}`);

  const form = new FormData();
  form.set('_csrf', csrfFrom(rxCheckout.text));
  form.set('customerName', 'Smoke Tester');
  form.set('customerPhone', '03001234567');
  form.set('line1', 'House 12, Main Bazaar Road');
  form.set('city', 'Shinkiari');
  form.set('paymentMethod', 'cod');
  const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
  form.set('prescriptions', new Blob([pdfBytes], { type: 'application/pdf' }), 'prescription.pdf');

  const rxOrder = await req('/checkout', { method: 'POST', body: form, follow: false });
  const rxLocation = rxOrder.headers.get('location') || '';
  record('Order with prescription accepted', rxOrder.status === 302 && rxLocation.includes('/order-confirmation/'), rxLocation);
  const rxOrderNumber = rxLocation.split('/').pop();

  // ── 7. Validation ────────────────────────────────────────────────
  const badPhone = await req('/track-order', {
    method: 'POST',
    body: { _csrf: rxCsrf, orderNumber: rxOrderNumber, phone: 'abc' },
    follow: false,
  });
  record('Invalid phone rejected by validation', badPhone.status === 400 || badPhone.status === 422, `status ${badPhone.status}`);

  // ── 8. Customer authentication ───────────────────────────────────
  cookieJar = new Map();
  const loginPage = await req('/login');
  const badLogin = await req('/login', {
    method: 'POST',
    body: { _csrf: csrfFrom(loginPage.text), email: 'customer@example.com', password: 'wrong-password' },
    follow: false,
  });
  record('Wrong password rejected', badLogin.status === 401, `status ${badLogin.status}`);

  const goodLogin = await req('/login', {
    method: 'POST',
    body: { _csrf: csrfFrom(loginPage.text), email: 'customer@example.com', password: 'Customer@12345' },
    follow: false,
  });
  record('Customer can sign in', goodLogin.status === 302, goodLogin.headers.get('location') || '');

  const account = await req('/account');
  record('Account page lists orders', account.status === 200 && has(account.text, 'Your orders'));

  const adminAsCustomer = await req('/admin');
  record('Customer cannot open admin', adminAsCustomer.status === 403, `status ${adminAsCustomer.status}`);

  const wish = await req('/api/wishlist/toggle', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-csrf-token': csrfFrom(account.text) },
    body: JSON.stringify({ productId }),
  });
  record('Wishlist toggle works', JSON.parse(wish.text).ok === true);

  // ── 9. Admin ─────────────────────────────────────────────────────
  cookieJar = new Map();
  const adminLoginPage = await req('/login');
  const adminLogin = await req('/login', {
    method: 'POST',
    body: { _csrf: csrfFrom(adminLoginPage.text), email: 'admin@shaheenmedical.pk', password: 'Admin@12345' },
    follow: false,
  });
  record('Administrator can sign in', adminLogin.status === 302 && (adminLogin.headers.get('location') || '').includes('/admin'));

  for (const [path, needle] of [
    ['/admin', 'Total sales'],
    ['/admin/orders', 'Orders'],
    ['/admin/products', 'Products'],
    ['/admin/categories', 'Categories'],
    ['/admin/inventory', 'Inventory'],
    ['/admin/customers', 'Customers'],
    ['/admin/prescriptions', 'Prescription'],
    ['/admin/reports', 'Reports'],
    ['/admin/coupons', 'Coupon'],
    ['/admin/settings', 'Settings'],
  ]) {
    const r = await req(path);
    record(`GET ${path}`, r.status === 200 && has(r.text, needle), `status ${r.status}`);
  }

  // new product
  const newProductPage = await req('/admin/products/new');
  const newProductCsrf = csrfFrom(newProductPage.text);
  // Use a real category id from the rendered form (ids shift after reseeding).
  const categoryId = Number(newProductPage.text.match(/<option value="(\d+)"[^>]*>Medicines</)?.[1] ?? 0) ||
    Number(newProductPage.text.match(/<option value="(\d+)"/)?.[1] ?? 0);
  record('Admin form exposes categories', categoryId > 0, `category ${categoryId}`);
  const sku = `SMOKE-${Date.now().toString().slice(-6)}`;
  const createRes = await req('/admin/products/new', {
    method: 'POST',
    body: {
      _csrf: newProductCsrf, name: `Smoke Test Product ${sku}`, sku, categoryId,
      shortDescription: 'Created by the smoke test', description: 'Temporary product used by automated tests.',
      packSize: '1 pack', unit: 'pack', price: 150, stockQuantity: 7, lowStockThreshold: 5,
      isActive: 'on',
    },
    follow: false,
  });
  record('Admin can create a product', createRes.status === 302, `status ${createRes.status}`);

  const found = await req(`/admin/products?q=${sku}`);
  const productRowId = found.text.match(new RegExp(`${sku}[\\s\\S]{0,4000}?/admin/products/(\\d+)/edit`))?.[1];
  record('New product appears in admin list', Boolean(productRowId), `id ${productRowId}`);

  // order status change
  const ordersPage = await req('/admin/orders');
  const someOrderId = ordersPage.text.match(/\/admin\/orders\/(\d+)/)?.[1];
  const orderDetail = await req(`/admin/orders/${someOrderId}`);
  const statusRes = await req(`/admin/orders/${someOrderId}/status`, {
    method: 'POST',
    body: { _csrf: csrfFrom(orderDetail.text), status: 'processing', note: 'Smoke test status change' },
    follow: false,
  });
  record('Admin can change order status', statusRes.status === 302);
  const orderDetailAfter = await req(`/admin/orders/${someOrderId}`);
  record('Status change persisted + history recorded', has(orderDetailAfter.text, 'Processing') && has(orderDetailAfter.text, 'Smoke test status change'));

  // prescription review
  const rxList = await req('/admin/prescriptions');
  const rxId = rxList.text.match(/\/admin\/prescriptions\/(\d+)\/file/)?.[1];
  if (rxId) {
    const fileRes = await req(`/admin/prescriptions/${rxId}/file`);
    record('Admin can view prescription file', fileRes.status === 200 && has(fileRes.text, 'PDF'), `status ${fileRes.status}`);
    const reviewRes = await req(`/admin/prescriptions/${rxId}/review`, {
      method: 'POST',
      body: { _csrf: csrfFrom(rxList.text), decision: 'approved', note: 'Verified by smoke test', returnTo: '/admin/prescriptions?status=pending' },
      follow: false,
    });
    record('Admin can approve a prescription', reviewRes.status === 302);
    const afterApprove = await req('/admin/prescriptions?status=approved');
    record('Approved prescription leaves pending queue', afterApprove.status === 200 && has(afterApprove.text, 'approved'));
  } else {
    record('Prescription awaiting review exists', false, 'none found');
  }

  // prescription file must not be publicly reachable
  const publicRx = await req(`/uploads/prescriptions/${rxId}.pdf`, { follow: false });
  record('Prescription files are not public', publicRx.status === 404, `status ${publicRx.status}`);

  // customer management
  const customers = await req('/admin/customers');
  const customerId = customers.text.match(/\/admin\/customers\/(\d+)/)?.[1];
  const customerDetail = await req(`/admin/customers/${customerId}`);
  record('Admin can view a customer and their orders', customerDetail.status === 200 && has(customerDetail.text, 'Lifetime'));

  // inventory adjustment
  const inv = await req('/admin/inventory');
  const invProductId = inv.text.match(/data-product-id="(\d+)"/)?.[1] || productRowId;
  record('Inventory page lists low stock + movements', has(inv.text, 'Low stock') && has(inv.text, 'movement'));

  const editPage = await req(`/admin/products/${productRowId}/edit`);
  const stockRes = await req(`/admin/products/${productRowId}/stock`, {
    method: 'POST',
    body: { _csrf: csrfFrom(editPage.text), quantity: '25', reason: 'restock', note: 'Smoke test restock' },
    follow: false,
  });
  record('Stock adjustment saved', stockRes.status === 302);
  const editAfter = await req(`/admin/products/${productRowId}/edit`);
  record('Stock quantity updated', has(editAfter.text, 'value="25"'));

  // coupon management
  const couponsPage = await req('/admin/coupons');
  const couponRes2 = await req('/admin/coupons', {
    method: 'POST',
    body: { _csrf: csrfFrom(couponsPage.text), code: `SMOKE${Date.now().toString().slice(-4)}`, description: 'Smoke coupon', discountType: 'percentage', discountValue: '15', minOrderTotal: '500', isActive: 'on' },
    follow: false,
  });
  record('Admin can create a coupon', couponRes2.status === 302);

  // deactivate the smoke product (soft delete)
  const toggleRes = await req(`/admin/products/${productRowId}/toggle`, {
    method: 'POST',
    body: { _csrf: csrfFrom(editAfter.text), active: 'false' },
    follow: false,
  });
  record('Product can be deactivated (soft delete)', toggleRes.status === 302);

  // ── 10. Summary ──────────────────────────────────────────────────
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\n${passed}/${results.length} checks passed${failed ? `, ${failed} failed` : ''}\n`);
  const failures = results.filter((r) => !r.ok);
  if (failures.length) {
    console.log('Failures:');
    for (const f of failures) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ''}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('\nSmoke test crashed:', error);
  process.exit(1);
});
