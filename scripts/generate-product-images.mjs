/**
 * Generates clean, white-background product packshots (SVG) for the seeded
 * catalogue. These are the repository's own assets — no third-party images —
 * and they match the reference design's restrained, product-first aesthetic.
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
  { accent: '#143E39', soft: '#EDF5EF', tint: '#D9E9DE' },
  { accent: '#1F5C55', soft: '#EAF3EE', tint: '#D2E6DB' },
  { accent: '#8A2B2E', soft: '#FBEAEA', tint: '#F3D6D7' },
  { accent: '#2B4C7E', soft: '#EAF0F9', tint: '#D4E0F0' },
  { accent: '#6B4A1F', soft: '#F7F0E6', tint: '#EADDC8' },
  { accent: '#4A3566', soft: '#F1ECF8', tint: '#E0D6EF' },
];

const escapeXml = (s) =>
  String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

function wrapText(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars && line) {
      lines.push(line);
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

/** Simple, consistent packshot silhouettes per product family. */
function silhouette(kind, pal) {
  switch (kind) {
    case 'bottle':
      return `
        <rect x="196" y="150" width="40" height="26" rx="6" fill="${pal.accent}" opacity=".85"/>
        <path d="M180 176h72c8 0 14 6 14 14v128c0 10-8 18-18 18h-64c-10 0-18-8-18-18V190c0-8 6-14 14-14z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="186" y="222" width="60" height="74" rx="4" fill="#fff" stroke="${pal.accent}" stroke-opacity=".25"/>`;
    case 'tube':
      return `
        <path d="M206 150h20v20h-20z" fill="${pal.accent}" opacity=".8"/>
        <path d="M188 170h56c4 0 7 4 6 8l-16 132c-1 8-8 14-16 14h-22c-9 0-16-7-17-16l-12-130c-1-4 3-8 7-8z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="196" y="212" width="44" height="62" rx="4" fill="#fff" stroke="${pal.accent}" stroke-opacity=".25"/>`;
    case 'box':
      return `
        <path d="M150 196 216 160l66 36v112l-66 36-66-36V196z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <path d="M150 196l66 36 66-36M216 232v112" stroke="${pal.accent}" stroke-width="2.5" fill="none" opacity=".55"/>
        <rect x="186" y="238" width="42" height="40" fill="#fff" opacity=".92" rx="3"/>`;
    case 'strip':
      return `
        <rect x="132" y="212" width="168" height="112" rx="14" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="132" y="212" width="168" height="112" rx="14" fill="none" stroke="${pal.tint}" stroke-width="10" stroke-dasharray="2 22"/>
        <circle cx="186" cy="256" r="15" fill="#fff" stroke="${pal.accent}" stroke-opacity=".35"/>
        <circle cx="246" cy="256" r="15" fill="#fff" stroke="${pal.accent}" stroke-opacity=".35"/>
        <circle cx="186" cy="300" r="15" fill="#fff" stroke="${pal.accent}" stroke-opacity=".35"/>`;
    case 'device':
      return `
        <rect x="168" y="146" width="96" height="196" rx="18" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="184" y="176" width="64" height="48" rx="6" fill="#fff" stroke="${pal.accent}" stroke-opacity=".3"/>
        <text x="216" y="208" text-anchor="middle" font-family="Poppins, sans-serif" font-size="22" font-weight="600" fill="${pal.accent}">36.6</text>
        <circle cx="216" cy="286" r="28" fill="none" stroke="${pal.accent}" stroke-width="2.5" opacity=".55"/>
        <circle cx="216" cy="286" r="12" fill="${pal.accent}" opacity=".2"/>`;
    case 'softgel':
      return `
        <g stroke="${pal.accent}" stroke-width="2" fill="${pal.soft}">
          <ellipse cx="182" cy="238" rx="30" ry="17" />
          <ellipse cx="250" cy="238" rx="30" ry="17" />
          <ellipse cx="182" cy="292" rx="30" ry="17" />
          <ellipse cx="250" cy="292" rx="30" ry="17" />
        </g>`;
    case 'jar':
      return `
        <rect x="176" y="164" width="80" height="24" rx="8" fill="${pal.accent}" opacity=".8"/>
        <path d="M170 188h92c6 0 10 5 10 11v118c0 10-8 18-18 18h-76c-10 0-18-8-18-18V199c0-6 4-11 10-11z" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="176" y="216" width="80" height="54" rx="4" fill="#fff" stroke="${pal.accent}" stroke-opacity=".25"/>`;
    default:
      return `
        <rect x="164" y="196" width="104" height="164" rx="16" fill="${pal.soft}" stroke="${pal.accent}" stroke-width="2.5"/>
        <rect x="176" y="232" width="80" height="62" rx="4" fill="#fff" stroke="${pal.accent}" stroke-opacity=".25"/>`;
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
  'FA-COTTON-50': 'jar', 'FA-ANTI-100': 'bottle', 'FA-MASK-10': 'box', 'FA-BAND-A20': 'box',
  'FA-GAUZE-10': 'box', 'FA-CREPE': 'jar', 'FA-TOURNIQUET': 'device',
  'EQ-GLOVE-100': 'box', 'EQ-SYRINGE-5': 'box', 'EQ-ICE-BAG': 'device', 'EQ-WALKER': 'device',
};

const PRODUCTS = [
  ['MED-PAN-500', 'Panadol tablets', 'GSK Pakistan', '500 mg · 10 tablets'],
  ['MED-PAN-EXTRA', 'Panadol Extra', 'GSK Pakistan', '10 tablets'],
  ['MED-DIS-500', 'Disprin tablets', 'Sami', '300 mg · 20 tablets'],
  ['MED-ACE-125', 'Acefyl syrup', 'Sami', '125 ml'],
  ['MED-AUG-625', 'Augmentin 625', 'GSK Pakistan', '625 mg · 6 tablets'],
  ['MED-FLAG-400', 'Flagyl 400', 'Getz Pharma', '400 mg · 20 tablets'],
  ['MED-BRUF-400', 'Brufen 400', 'Abbott', '400 mg · 20 tablets'],
  ['MED-OMZ-20', 'Omega 20', 'Atco', '20 mg · 14 capsules'],
  ['MED-CET-10', 'Cetirizine 10', 'Hilton', '10 mg · 10 tablets'],
  ['MED-CAL-C', 'Calcimax-D', 'Searle', '30 tablets'],
  ['MED-ORS-1', 'ORS sachet', 'Getz Pharma', 'Orange · 1 sachet'],
  ['MED-MOT-5', 'Motilium', 'Searle', '10 mg · 10 tablets'],
  ['MED-AMO-250', 'Amoxil 250', 'GSK Pakistan', '100 ml suspension'],
  ['MED-SOFT-10', 'Softin', 'Platinum', '10 tablets'],
  ['VIT-VITC-500', 'Vitamin C 500', 'Nutrifactor', '30 tablets'],
  ['VIT-NF-CAL', 'Calcium Plus', 'Nutrifactor', '30 tablets'],
  ['VIT-MULT-30', 'Multivitamin', 'High-Q', '30 tablets'],
  ['VIT-OMG-3', 'Omega-3 1000', 'Nutrifactor', '60 softgels'],
  ['VIT-FOL-5', 'Folic acid 5', 'Getz Pharma', '30 tablets'],
  ['VIT-IRON', 'Ferosom iron', 'High-Q', '200 ml syrup'],
  ['SKN-SUN-50', 'Sunblock SPF 50', 'BDF', '50 g tube'],
  ['SKN-VAS-100', 'Petroleum jelly', 'High-Q', '100 g jar'],
  ['SKN-MOIST-250', 'Body lotion', 'Searle', '250 ml'],
  ['PC-SHAM-400', 'Herbal shampoo', 'High-Q', '400 ml'],
  ['PC-SOAP-3', 'Antibacterial soap', 'High-Q', '3 × 100 g'],
  ['PC-TOOTH-150', 'Toothpaste', 'High-Q', '150 g'],
  ['BAB-DIA-S', 'Baby diapers', 'Pampers', '10 pieces'],
  ['BAB-WIPE-80', 'Baby wipes', 'Pampers', '80 wipes'],
  ['BAB-LOTION-200', 'Baby lotion', 'High-Q', '200 ml'],
  ['BAB-FEED-250', 'Feeding bottle', 'High-Q', '250 ml'],
  ['DEV-THERMO', 'Digital thermometer', 'Dr. Morepen', 'Digital'],
  ['DEV-BP-OMR', 'BP monitor', 'OMRON', 'Upper arm'],
  ['DEV-GLUCO', 'Glucose meter', 'Dr. Morepen', '25 strips'],
  ['DEV-OXIM', 'Pulse oximeter', 'Dr. Morepen', 'Fingertip'],
  ['DEV-NEB', 'Nebuliser', 'Dr. Morepen', 'Compressor'],
  ['FA-COTTON-50', 'Cotton roll', 'High-Q', '50 g'],
  ['FA-ANTI-100', 'Antiseptic', 'BDF', '100 ml'],
  ['FA-MASK-10', 'Surgical masks', 'High-Q', 'Pack of 10'],
  ['FA-BAND-A20', 'Adhesive bandages', 'BDF', 'Box of 20'],
  ['FA-GAUZE-10', 'Gauze pads', 'BDF', 'Pack of 10'],
  ['FA-CREPE', 'Crepe bandage', 'BDF', '4 inch'],
  ['FA-TOURNIQUET', 'Bandage scissors', 'High-Q', 'Stainless'],
  ['EQ-GLOVE-100', 'Examination gloves', 'High-Q', 'Box of 100'],
  ['EQ-SYRINGE-5', 'Syringes 5 ml', 'Atco', 'Pack of 10'],
  ['EQ-ICE-BAG', 'Hot & cold pack', 'High-Q', 'Reusable'],
  ['EQ-WALKER', 'Walking frame', 'High-Q', 'Aluminium'],
];

let written = 0;
for (const [sku, name, brand, pack] of PRODUCTS) {
  const pal = PALETTES[hash(sku) % PALETTES.length];
  const kind = KIND_BY_SKU[sku] ?? 'box';
  const lines = wrapText(name, 15);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432" width="432" height="432" role="img" aria-label="${escapeXml(name)}">
  <rect width="432" height="432" fill="#FFFFFF"/>
  <rect x="1" y="1" width="430" height="430" rx="0" fill="none" stroke="#F1F4F2"/>
  ${silhouette(kind, pal)}
  <text x="216" y="392" text-anchor="middle" font-family="Poppins, Helvetica, Arial, sans-serif" font-size="17" font-weight="600" fill="#143E39">${escapeXml(lines[0] ?? name)}</text>
  ${lines[1] ? `<text x="216" y="412" text-anchor="middle" font-family="Poppins, Helvetica, Arial, sans-serif" font-size="17" font-weight="600" fill="#143E39">${escapeXml(lines[1])}</text>` : ''}
  <text x="216" y="30" text-anchor="middle" font-family="Poppins, Helvetica, Arial, sans-serif" font-size="10" font-weight="700" letter-spacing="1.6" fill="${pal.accent}" opacity=".7">${escapeXml(brand.toUpperCase())}</text>
  <text x="216" y="60" text-anchor="middle" font-family="Poppins, Helvetica, Arial, sans-serif" font-size="10" fill="#6B7F79">${escapeXml(pack)}</text>
</svg>`;
  fs.writeFileSync(path.join(OUT, `${sku}.svg`), svg);
  written++;
}

console.log(`[images] wrote ${written} product packshots to public/assets/images/products`);
