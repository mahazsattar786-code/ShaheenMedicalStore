/**
 * Build guard — fails the build if the compiled output is incomplete.
 *
 * Catches two classes of production-only breakage that local dev hides:
 *  1. Tailwind content globs that stop matching on a case-sensitive filesystem
 *     (Linux CI), which silently produces a tiny, unstyled stylesheet.
 *  2. Missing runtime assets — product packshots, self-hosted fonts, client JS.
 *     `public/` is git-ignored, so these are generated at build time and could
 *     regress without anyone noticing until a browser renders broken images.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const fail = (msg) => {
  console.error(`[check-build] ${msg}`);
  process.exit(1);
};

/* ── stylesheet ────────────────────────────────────────────────────────── */
const cssPath = 'public/assets/css/app.css';
const required = ['product-row', 'btn-primary', 'eyebrow', 'shell', 'h1-hero', 'chip', 'pill-ok'];

if (!fs.existsSync(cssPath)) fail(`${cssPath} is missing — run npm run build:css`);

const css = fs.readFileSync(cssPath, 'utf8');
const missing = required.filter((cls) => !css.includes(`.${cls}`));
if (missing.length) {
  fail(`stylesheet is missing classes: ${missing.join(', ')} — check tailwind.config.js content globs (case-sensitive on Linux)`);
}
if (css.length < 20_000) {
  fail(`app.css is suspiciously small (${css.length} bytes) — the content globs probably did not match`);
}

/* ── runtime assets ───────────────────────────────────────────────────── */
const productsDir = path.join(root, 'public/assets/images/products');
const packshots = fs.existsSync(productsDir)
  ? fs.readdirSync(productsDir).filter((f) => f.endsWith('.svg'))
  : [];
if (packshots.length < 10) {
  fail(`only ${packshots.length} product images in public/assets/images/products — run node scripts/generate-product-images.mjs`);
}
if (!packshots.includes('placeholder.svg')) fail('missing product placeholder.svg');

const fontsDir = path.join(root, 'public/assets/fonts');
const fonts = fs.existsSync(fontsDir) ? fs.readdirSync(fontsDir).filter((f) => f.endsWith('.woff2')) : [];
if (fonts.length < 5) fail(`only ${fonts.length} self-hosted Poppins weights found — run node scripts/copy-assets.mjs`);

if (!fs.existsSync(path.join(root, 'public/assets/js/app.js'))) fail('missing public/assets/js/app.js');

console.log(
  `[check-build] OK — app.css ${(css.length / 1024).toFixed(1)} KB, ${packshots.length} packshots, ${fonts.length} font weights`,
);
