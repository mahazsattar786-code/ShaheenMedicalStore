/**
 * Copies runtime assets that are not part of the TypeScript build:
 *  - Poppins woff2 files (self-hosted, no external CDN at runtime)
 * Run after `npm install`; safe to run repeatedly.
 */
import fs from 'node:fs';
import path from 'node:path';

const fontsOut = path.join(process.cwd(), 'public/assets/fonts');
fs.mkdirSync(fontsOut, { recursive: true });

const weights = [300, 400, 500, 600, 700];
let copied = 0;
for (const w of weights) {
  const src = path.join(
    process.cwd(),
    `node_modules/@fontsource/poppins/files/poppins-latin-${w}-normal.woff2`,
  );
  const dest = path.join(fontsOut, `poppins-${w}.woff2`);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    copied++;
  } else {
    console.warn(`[assets] missing font weight ${w}`);
  }
}
console.log(`[assets] copied ${copied} font files`);
