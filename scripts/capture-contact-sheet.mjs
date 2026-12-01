/** Renders every generated packshot into one contact-sheet PNG for review. */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'docs/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const dir = path.join(process.cwd(), 'public/assets/images/products');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();

const cells = files
  .map((f) => `<figure><img src="http://127.0.0.1:3000/assets/images/products/${f}" alt=""><figcaption>${f.replace('.svg', '')}</figcaption></figure>`)
  .join('');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body{margin:0;background:#fff;font-family:system-ui,sans-serif;display:grid;grid-template-columns:repeat(8,1fr);gap:2px;padding:2px}
  figure{margin:0;border:1px solid #eee;text-align:center}
  img{width:100%;display:block}
  figcaption{font-size:8px;color:#6B7F79;padding:2px 0}
</style></head><body>${cells}</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page.setContent(html, { waitUntil: 'networkidle' });
await page.screenshot({ path: path.join(OUT, 'packshots.png'), fullPage: true });
await browser.close();
console.log(`contact sheet written (${files.length} images)`);
