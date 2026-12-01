/**
 * Generates clean, white-background product packshots (SVG) for the seeded
 * catalogue. These are the repository's own assets — no third-party imagery —
 * and match the reference design's restrained, product-first aesthetic.
 *
 * IMPORTANT: no <text> / WebFonts are used. SVG files loaded through <img>
 * run in a restricted mode where external fonts are blocked, so all marks are
 * drawn as paths and shapes — guaranteed identical in every browser.
 *
 * Run: node scripts/generate-product-images.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'public/assets/images/products');
fs.mkdirSync(OUT, { recursive: true });

/** Deterministic pseudo-randomness so regenerating gives identical assets. */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const PALETTES = [
  { accent: '#143E39', soft: '#EDF5EF', tint: '#CFE2D6', cap: '#1F5C55' },
  { accent: '#1F5C55', soft: '#EAF3EE', tint: '#C9DFD3', cap: '#143E39' },
  { accent: '#8A2B2E', soft: '#FBEAEA', tint: '#F0CFD0', cap: '#6E2225' },
  { accent: '#2B4C7E', soft: '#EAF0F9', tint: '#CFDCEE', cap: '#22406B' },
  { accent: '#6B4A1F', soft: '#F7F0E6', tint: '#E7D8C0', cap: '#573A16' },
  { accent: '#4A3566', soft: '#F1ECF8', tint: '#DCCFEC', cap: '#3B2A52' },
];

/* ── generic label band drawn with shapes only ─────────────────────────── */
function labelBand(x, y, w, pal, bars = 3) {
  const barW = [w * 0.55, w * 0.38, w * 0.46];
  let out = `<rect x="${x}" y="${y}" width="${w}" height="${14 + bars * 9}" rx="3" fill="#fff" stroke="${pal.accent}" stroke-opacity=".18"/>`;
  for (let i = 0; i < bars; i++) {
    out += `<rect x="${x + 8}" y="${y + 8 + i * 9}" width="${barW[i % barW.length]}" height="4" rx="2" fill="${pal.accent}" opacity="${0.55 - i * 0.1}"/>`;
  }
  return out;
}

function silhouette(kind, pal) {
  switch (kind) {
    case 'bottle':
      return `
        <rect x="198" y="120" width="36" height="22" rx="5" fill="${pal.cap}"/>
        <rect x="204" y="140" width="24" height="12" fill="${pal.accent}" opacity=".55"/>
        <path d="M176 152h80c9 0 16 7 16 16v146c0 11-9 20-20 20h-72c-11 0-20-9-20-20V168c0-9 7-16 16-16z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        ${labelBand(186, 210, 60, pal, 3)}
        <rect x="186" y="278" width="60" height="6" rx="3" fill="${pal.tint}"/>`;
    case 'tube':
      return `
        <rect x="204" y="118" width="24" height="16" rx="4" fill="${pal.cap}"/>
        <path d="M186 134h60c5 0 8 4 7 9l-19 158c-1 9-9 15-18 15h-20c-9 0-17-7-18-16l-16-157c-1-5 3-9 8-9z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        ${labelBand(196, 196, 40, pal, 3)}
        <path d="M196 262h40" stroke="${pal.tint}" stroke-width="6" stroke-linecap="round"/>`;
    case 'box':
      return `
        <path d="M148 178 216 140l68 38v124l-68 38-68-38z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <path d="M148 178l68 38 68-38" fill="none" stroke="${pal.accent}" stroke-opacity=".5" stroke-width="2.5"/>
        <path d="M216 216v124" stroke="${pal.accent}" stroke-opacity=".35" stroke-width="2.5"/>
        <rect x="180" y="230" width="46" height="40" rx="4" fill="#fff" stroke="${pal.accent}" stroke-opacity=".2"/>
        <rect x="188" y="240" width="30" height="4" rx="2" fill="${pal.accent}" opacity=".5"/>
        <rect x="188" y="250" width="20" height="4" rx="2" fill="${pal.accent}" opacity=".35"/>`;
    case 'strip':
      return `
        <rect x="124" y="196" width="184" height="120" rx="16" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <g fill="#fff" stroke="${pal.accent}" stroke-opacity=".3" stroke-width="2">
          <circle cx="180" cy="240" r="17"/><circle cx="248" cy="240" r="17"/>
          <circle cx="180" cy="288" r="17"/><circle cx="248" cy="288" r="17"/>
        </g>
        <path d="M124 256h184" stroke="${pal.tint}" stroke-width="4" stroke-dasharray="3 14" stroke-linecap="round"/>`;
    case 'device':
      return `
        <rect x="164" y="112" width="104" height="208" rx="20" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="180" y="146" width="72" height="56" rx="7" fill="#fff" stroke="${pal.accent}" stroke-opacity=".28" stroke-width="2"/>
        <g fill="${pal.accent}">
          <rect x="192" y="166" width="8" height="18" rx="2" opacity=".75"/>
          <rect x="206" y="158" width="8" height="26" rx="2" opacity=".9"/>
          <rect x="220" y="172" width="8" height="12" rx="2" opacity=".55"/>
          <rect x="234" y="162" width="8" height="22" rx="2" opacity=".8"/>
        </g>
        <circle cx="216" cy="248" r="30" fill="none" stroke="${pal.accent}" stroke-opacity=".3" stroke-width="3"/>
        <path d="M216 228v20l14 9" fill="none" stroke="${pal.accent}" stroke-width="3" stroke-linecap="round"/>
        <rect x="196" y="292" width="40" height="8" rx="4" fill="${pal.tint}"/>`;
    case 'softgel':
      return `
        <g stroke="${pal.accent}" stroke-width="2.2" fill="${pal.soft}">
          <ellipse cx="178" cy="232" rx="33" ry="18"/>
          <ellipse cx="254" cy="232" rx="33" ry="18"/>
          <ellipse cx="178" cy="290" rx="33" ry="18"/>
          <ellipse cx="254" cy="290" rx="33" ry="18"/>
        </g>
        <g fill="#fff" opacity=".85">
          <ellipse cx="170" cy="226" rx="8" ry="5"/>
          <ellipse cx="246" cy="226" rx="8" ry="5"/>
          <ellipse cx="170" cy="284" rx="8" ry="5"/>
          <ellipse cx="246" cy="284" rx="8" ry="5"/>
        </g>`;
    case 'jar':
      return `
        <rect x="170" y="128" width="92" height="26" rx="9" fill="${pal.cap}"/>
        <rect x="176" y="150" width="80" height="8" fill="${pal.accent}" opacity=".4"/>
        <path d="M166 156h100c7 0 12 6 12 13v118c0 12-10 22-22 22h-80c-12 0-22-10-22-22V169c0-7 5-13 12-13z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        ${labelBand(176, 194, 80, pal, 3)}
        <rect x="176" y="252" width="80" height="6" rx="3" fill="${pal.tint}"/>`;
    case 'mask':
      return `
        <path d="M120 190c34-18 62-26 96-26s62 8 96 26c6 3 8 10 5 16-6 13-14 24-24 33-12 10-26 15-42 15h-70c-16 0-30-5-42-15-10-9-18-20-24-33-3-6-1-13 5-16z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <g stroke="${pal.accent}" stroke-opacity=".28" stroke-width="2.5">
          <path d="M132 212h168M140 236h152M152 258h128"/>
        </g>
        <path d="M120 190c-8 4-14 12-16 22M312 190c8 4 14 12 16 22" fill="none" stroke="${pal.accent}" stroke-width="3" stroke-linecap="round"/>`;
    case 'cotton':
      return `
        <rect x="150" y="176" width="132" height="120" rx="26" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <g fill="none" stroke="${pal.accent}" stroke-opacity=".22" stroke-width="2.5">
          <path d="M170 200c26 14 26 56 0 72M262 200c-26 14-26 56 0 72M216 188v96"/>
        </g>
        <path d="M216 150c18 12 30 26 30 42h-60c0-16 12-30 30-42z" fill="${pal.tint}" stroke="${pal.accent}" stroke-width="2.5"/>`;
    case 'sanitizer':
      return `
        <rect x="196" y="104" width="40" height="14" rx="4" fill="${pal.cap}"/>
        <path d="M186 126h60c8 0 14 6 14 14v160c0 12-10 22-22 22h-44c-12 0-22-10-22-22V140c0-8 6-14 14-14z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <path d="M196 152h40" stroke="${pal.accent}" stroke-width="8" stroke-linecap="round" opacity=".35"/>
        ${labelBand(184, 186, 64, pal, 3)}
        <g fill="none" stroke="${pal.accent}" stroke-opacity=".45" stroke-width="2.5">
          <circle cx="216" cy="286" r="9"/><path d="M216 268v8M216 296v8"/>
        </g>`;
    default:
      return `
        <rect x="160" y="180" width="112" height="168" rx="18" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        ${labelBand(174, 214, 84, pal, 3)}`;
  }
}

const KIND_BY_SKU = {
  'MED-PAN-500': 'strip', 'MED-PAN-EXTRA': 'strip', 'MED-DIS-500': 'strip', 'MED-ACE-125': 'bottle',
  'MED-AUG-625': 'strip', 'MED-FLAG-400': 'strip', 'MED-BRUF-400': 'strip', 'MED-OMZ-20': 'box',
  'MED-CET-10': 'strip', 'MED-CAL-C': 'jar', 'MED-ORS-1': 'box', 'MED-MOT-5': 'strip',
  'MED-AMO-250': 'bottle', 'MED-SOFT-10': 'strip',
  'VIT-VITC-500': 'jar', 'VIT-NF-CAL': 'jar', 'VIT-MULT-30': 'jar', 'VIT-OMG-3': 'softgel',
  'VIT-FOL-5': 'jar', 'VIT-IRON': 'bottle',
  'SKN-SUN-50': 'tube', 'SKN-VAS-100': 'jar', 'SKN-MOIST-250': 'bottle',
  'PC-SHAM-400': 'bottle', 'PC-SOAP-3': 'box', 'PC-TOOTH-150': 'tube',
  'BAB-DIA-S': 'box', 'BAB-WIPE-80': 'box', 'BAB-LOTION-200': 'bottle', 'BAB-FEED-250': 'bottle',
  'DEV-THERMO': 'device', 'DEV-BP-OMR': 'device', 'DEV-GLUCO': 'device', 'DEV-OXIM': 'device', 'DEV-NEB': 'device',
  'FA-COTTON-50': 'cotton', 'FA-ANTI-100': 'sanitizer', 'FA-MASK-10': 'mask', 'FA-BAND-A20': 'box',
  'FA-GAUZE-10': 'box', 'FA-CREPE': 'jar', 'FA-TOURNIQUET': 'device',
  'EQ-GLOVE-100': 'box', 'EQ-SYRINGE-5': 'box', 'EQ-ICE-BAG': 'device', 'EQ-WALKER': 'device',
  'BAB-WIPE': 'box',
};

const SKUS = Object.keys(KIND_BY_SKU);

let written = 0;
for (const sku of SKUS) {
  const pal = PALETTES[hash(sku) % PALETTES.length];
  const kind = KIND_BY_SKU[sku];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432" width="432" height="432" role="img">
  <title>${sku}</title>
  <rect width="432" height="432" fill="#FFFFFF"/>
  <ellipse cx="216" cy="356" rx="104" ry="14" fill="#143E39" opacity=".05"/>
  ${silhouette(kind, pal)}
  <g opacity=".55">
    <rect x="188" y="398" width="56" height="5" rx="2.5" fill="${pal.accent}"/>
    <rect x="200" y="408" width="32" height="4" rx="2" fill="${pal.accent}" opacity=".6"/>
  </g>
</svg>`;
  fs.writeFileSync(path.join(OUT, `${sku}.svg`), svg);
  written++;
}

// Placeholder used by templates when a product has no image yet.
fs.writeFileSync(
  path.join(OUT, 'placeholder.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432" width="432" height="432">
  <rect width="432" height="432" fill="#FFFFFF"/>
  <rect x="126" y="150" width="180" height="132" rx="18" fill="#F6F8F5" stroke="#E2E7E6" stroke-width="3"/>
  <circle cx="216" cy="216" r="34" fill="#EDF5EF" stroke="#143E39" stroke-opacity=".25" stroke-width="3"/>
  <path d="M216 198v36M198 216h36" stroke="#143E39" stroke-width="6" stroke-linecap="round" opacity=".45"/>
  <rect x="176" y="302" width="80" height="6" rx="3" fill="#E2E7E6"/>
</svg>`,
);

console.log(`[images] wrote ${written} product packshots + placeholder to public/assets/images/products`);
