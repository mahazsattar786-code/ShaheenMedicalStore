/**
 * Visual QA helper — renders key pages with Playwright and writes PNGs to
 * docs/screenshots/. Run in CI (or locally with `npx playwright install`).
 */
// Playwright is installed in CI only (npm i --no-save playwright).
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });

const pages = [
  ['home', '/', 1440],
  ['home-mobile', '/', 420],
  ['products', '/products', 1440],
  ['product', '/product/panadol-tablets', 1440],
  ['cart', '/cart', 1440],
  ['login', '/login', 1440],
  ['about', '/about', 1440],
  ['contact', '/contact', 1440],
  ['products-mobile', '/products', 420],
];

const browser = await chromium.launch();
for (const [name, url, width] of pages) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => console.error(name, e.message));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  await page.screenshot({ path: path.join(OUT, `${name}-full.png`), fullPage: true });
  console.log(`captured ${name} (${width}px)`);
  await ctx.close();
}
await browser.close();
