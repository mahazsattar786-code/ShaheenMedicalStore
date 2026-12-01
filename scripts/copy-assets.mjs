/**
 * Copies/generates runtime assets that are not part of the TypeScript build:
 *  - Poppins woff2 files (self-hosted, no external CDN at runtime)
 *  - Product packshots (generated SVG, committed as source in scripts/)
 *  - Favicon
 * Run after `npm install`; safe to run repeatedly.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const signals = path.join(process.cwd(), 'public/assets/images');
fs.mkdirSync(signals, { recursive: true });

/* ── fonts ─────────────────────────────────────────────────────────────── */
const fontsOut = path.join(process.cwd(), 'public/assets/fonts');
fs.mkdirSync(fontsOut, { recursive: true });

const weights = [300, 400, 500, 600, 700];
let copied = 0;
for (const w of weights) {
  const src = path.join(process.cwd(), `node_modules/@fontsource/poppins/files/poppins-latin-${w}-normal.woff2`);
  const dest = path.join(fontsOut, `poppins-${w}.woff2`);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    copied++;
  } else {
    console.warn(`[assets] missing font weight ${w}`);
  }
}
console.log(`[assets] copied ${copied} font files`);

/* ── product packshots ─────────────────────────────────────────────────── */
// public/ is git-ignored, so the generated SVG packshots must be rebuilt on
// every install (local and CI). Generation is deterministic.
execFileSync(process.execPath, [path.join(process.cwd(), 'scripts/generate-product-images.mjs')], {
  stdio: 'inherit',
});

/* ── favicon ───────────────────────────────────────────────────────────── */
const faviconSrc = path.join(process.cwd(), 'src/assets/favicon.svg');
const faviconOut = path.join(signals, 'favicon.svg');
if (fs.existsSync(faviconSrc)) {
  fs.copyFileSync(faviconSrc, faviconOut);
  console.log('[assets] favicon copied');
}
