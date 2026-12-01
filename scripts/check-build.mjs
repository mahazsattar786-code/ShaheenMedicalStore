/**
 * Build guard: fails the build if the compiled Tailwind bundle is missing
 * core component classes. This catches the case where content globs stop
 * matching on a case-sensitive filesystem (CI) and the page renders unstyled.
 */
import fs from 'node:fs';

const cssPath = 'public/assets/css/app.css';
const required = ['product-row', 'btn-primary', 'eyebrow', 'shell', 'h1-hero', 'chip', 'pill-ok'];

if (!fs.existsSync(cssPath)) {
  console.error(`[check-build] ${cssPath} is missing — run npm run build:css`);
  process.exit(1);
}

const css = fs.readFileSync(cssPath, 'utf8');
const missing = required.filter((cls) => !css.includes(`.${cls}`));

if (missing.length) {
  console.error(`[check-build] Tailwind CSS is missing classes: ${missing.join(', ')}`);
  console.error('[check-build] Check tailwind.config.js `content` globs (paths are case-sensitive on Linux).');
  process.exit(1);
}
if (css.length < 20_000) {
  console.error(`[check-build] app.css is suspiciously small (${css.length} bytes) — the content globs probably did not match.`);
  process.exit(1);
}
console.log(`[check-build] OK — app.css ${(css.length / 1024).toFixed(1)} KB with all core classes`);
