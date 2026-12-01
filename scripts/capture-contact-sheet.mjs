/**
 * Renders every generated packshot into one contact-sheet PNG for review.
 *
 * The sheet is written into public/ and loaded over http:// so Chromium treats
 * the SVGs as same-origin images (SVGs inside <img> are not rendered from an
 * opaque about:blank origin).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const dir = path.join(process.cwd(), 'public/assets/images/products');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();

const cells = files
  .map(
    (f) =>
      `<figure><img src="/assets/images/products/${f}" alt="" loading="eager"><figcaption>${f.replace('.svg', '')}</figcaption></figure>`,
  )
  .join('');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Packshots</title><style>
  body{margin:0;background:#fff;font-family:system-ui,-apple-system,sans-serif;display:grid;grid-template-columns:repeat(8,1fr);gap:2px;padding:2px}
  figure{margin:0;border:1px solid #eee;text-align:center;background:#fff}
  img{width:100%;display:block;aspect-ratio:1;object-fit:contain}
  figcaption{font-size:8px;color:#6B7F79;padding:2px 0 3px}
</style></head><body>${cells}</body></html>`;

fs.writeFileSync(path.join(process.cwd(), 'public/__packshots.html'), html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page.goto(`${BASE}/__packshots.html`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const broken = await page.evaluate(() =>
  [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).length,
);
console.log(`images: ${files.length}, failed to decode: ${broken}`);
await page.screenshot({ path: path.join(OUT, 'packshots.png'), fullPage: true });
await browser.close();
fs.unlinkSync(path.join(process.cwd(), 'public/__packshots.html'));
