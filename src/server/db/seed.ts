import bcrypt from 'bcryptjs';
import { query, one, transaction, closePool } from './pool';
import { env } from '../config';

/** Development seed data. Idempotent: safe to run repeatedly.
 *  Prices are realistic PKR shelf prices for a neighbourhood medical store. */

const CATEGORIES: { name: string; slug: string; description: string; icon: string; sort: number }[] = [
  { name: 'Medicines', slug: 'medicines', description: 'Everyday relief for pain, fever, cold and stomach upsets.', icon: 'pill', sort: 10 },
  { name: 'Vitamins & Supplements', slug: 'vitamins-supplements', description: 'Daily multivitamins, iron, calcium and immunity support.', icon: 'sparkles', sort: 20 },
  { name: 'Personal Care', slug: 'personal-care', description: 'Skin, hair and hygiene essentials for the whole family.', icon: 'droplets', sort: 30 },
  { name: 'Baby Care', slug: 'baby-care', description: 'Nappies, wipes and gentle care for little ones.', icon: 'baby', sort: 40 },
  { name: 'Healthcare Devices', slug: 'healthcare-devices', description: 'Thermometers, monitors and everyday health devices.', icon: 'stethoscope', sort: 50 },
  { name: 'First Aid', slug: 'first-aid', description: 'Bandages, antiseptics and dressings for home emergencies.', icon: 'bandage', sort: 60 },
  { name: 'Medical Equipment', slug: 'medical-equipment', description: 'Masks, gloves and professional-use supplies.', icon: 'gloves', sort: 70 },
  { name: 'Skin Care', slug: 'skin-care', description: 'Creams, lotions and sunscreens for healthy skin.', icon: 'shield-plus', sort: 80 },
];

const BRANDS = [
  'GSK Pakistan', 'Getz Pharma', 'Searle Pakistan', 'Abbott Pakistan', 'Martin Dow',
  'Hilton Pharma', 'Sami Pharmaceuticals', 'Platinum Pharmaceutical', 'Atco Laboratories',
  'High-Q International', 'Nutrifactor', 'Pampers', 'OMRON', 'Dr. Morepen', 'BDF Pakistan',
];

type SeedProduct = {
  sku: string; name: string; category: string; brand: string; pack: string; unit: string;
  price: number; discount?: number; stock: number; rx?: boolean; featured?: boolean; sold?: number;
  short: string; description: string; alternatives?: string[];
};

const PRODUCTS: SeedProduct[] = [
  // ── Medicines ──────────────────────────────────────────────────────────
  {
    sku: 'MED-PAN-500', name: 'Panadol tablets', category: 'medicines', brand: 'GSK Pakistan',
    pack: '500 mg · 10 tablets', unit: 'strip', price: 40, stock: 180, sold: 940, featured: true,
    short: '500 mg · 10 tablets',
    description: 'Panadol tablets relieve mild to moderate pain and reduce fever. Each tablet contains 500 mg paracetamol. Suitable for headaches, body aches, toothache and colds. Always read the label and do not exceed the stated dose.',
    alternatives: ['MED-PAN-EXTRA', 'MED-DIS-500'],
  },
  {
    sku: 'MED-PAN-EXTRA', name: 'Panadol Extra tablets', category: 'medicines', brand: 'GSK Pakistan',
    pack: '10 tablets', unit: 'strip', price: 65, stock: 120, sold: 520,
    short: '10 tablets · paracetamol + caffeine',
    description: 'Panadol Extra combines paracetamol 500 mg with caffeine 65 mg to relieve pain and the fatigue that often comes with it.',
  },
  {
    sku: 'MED-DIS-500', name: 'Disprin tablets', category: 'medicines', brand: 'Sami Pharmaceuticals',
    pack: '300 mg · 20 tablets', unit: 'strip', price: 35, stock: 90, sold: 410,
    short: '300 mg · 20 tablets',
    description: 'Disprin (aspirin) dispersible tablets for headache and fever relief in adults. Not suitable for children under 16 or for people with stomach ulcers.',
  },
  {
    sku: 'MED-ACE-125', name: 'Acefyl syrup', category: 'medicines', brand: 'Sami Pharmaceuticals',
    pack: '125 ml bottle', unit: 'bottle', price: 180, stock: 60, sold: 380, featured: true,
    short: '125 ml bottle · caramel flavour',
    description: 'Acefyl syrup contains paracetamol in a pleasant caramel base, used to reduce fever and relieve pain in children. Dose by age as directed by your doctor or the pack leaflet.',
  },
  {
    sku: 'MED-AUG-625', name: 'Augmentin 625 mg tablets', category: 'medicines', brand: 'GSK Pakistan',
    pack: '625 mg · 6 tablets', unit: 'strip', price: 640, stock: 45, sold: 210, rx: true,
    short: '625 mg · 6 tablets · prescription required',
    description: 'Augmentin is a combination antibiotic (amoxicillin + clavulanic acid) used for bacterial infections. Prescription required — our pharmacist will review your prescription before the order is confirmed.',
  },
  {
    sku: 'MED-FLAG-400', name: 'Flagyl 400 mg tablets', category: 'medicines', brand: 'Sanofi Pakistan',
    pack: '400 mg · 20 tablets', unit: 'strip', price: 235, stock: 40, sold: 165, rx: true,
    short: '400 mg · 20 tablets · prescription required',
    description: 'Flagyl contains metronidazole and is prescribed for certain bacterial and protozoal infections. Prescription required. Do not consume alcohol while taking this medicine.',
  },
  {
    sku: 'MED-BRUF-400', name: 'Brufen 400 mg tablets', category: 'medicines', brand: 'Abbott Pakistan',
    pack: '400 mg · 20 tablets', unit: 'strip', price: 195, stock: 75, sold: 300, rx: true,
    short: '400 mg · 20 tablets · prescription required',
    description: 'Brufen (ibuprofen) relieves pain and inflammation. Not suitable for people with certain stomach or kidney conditions. Prescription required.',
  },
  {
    sku: 'MED-OMZ-20', name: 'Omega 20 mg capsules', category: 'medicines', brand: 'Atco Laboratories',
    pack: '20 mg · 14 capsules', unit: 'pack', price: 210, stock: 55, sold: 190, rx: true,
    short: '20 mg · 14 capsules · prescription required',
    description: 'Omega capsules contain omeprazole, used for acid reflux and stomach ulcers. Prescription required.',
  },
  {
    sku: 'MED-CET-10', name: 'Cetirizine 10 mg tablets', category: 'medicines', brand: 'Hilton Pharma',
    pack: '10 mg · 10 tablets', unit: 'strip', price: 55, stock: 140, sold: 470,
    short: '10 mg · 10 tablets · antihistamine',
    description: 'Allergy relief tablets used for sneezing, runny nose, itchy eyes and skin reactions. May cause drowsiness in some people.',
  },
  {
    sku: 'MED-CAL-C', name: 'Calcimax-D tablets', category: 'medicines', brand: 'Searle Pakistan',
    pack: '30 tablets', unit: 'bottle', price: 385, stock: 70, sold: 230,
    short: '30 tablets · calcium + vitamin D3',
    description: 'Calcium and vitamin D3 supplement for bone strength and everyday calcium needs, particularly during pregnancy and later life.',
  },
  {
    sku: 'MED-ORS-1', name: 'ORS sachet', category: 'medicines', brand: 'Getz Pharma',
    pack: '1 sachet · orange flavour', unit: 'sachet', price: 35, stock: 220, sold: 610,
    short: '1 sachet · oral rehydration salts',
    description: 'Oral rehydration salts to replace water and electrolytes lost through vomiting, diarrhoea or heat. Dissolve one sachet in one litre of clean water.',
  },
  {
    sku: 'MED-MOT-5', name: 'Motilium tablets', category: 'medicines', brand: 'Searle Pakistan',
    pack: '10 mg · 10 tablets', unit: 'strip', price: 285, stock: 3, sold: 150, rx: true,
    short: '10 mg · 10 tablets · prescription required',
    description: 'Motilium is used for nausea and vomiting under medical supervision. Prescription required.',
  },
  {
    sku: 'MED-AMO-250', name: 'Amoxil 250 mg syrup', category: 'medicines', brand: 'GSK Pakistan',
    pack: '100 ml bottle', unit: 'bottle', price: 420, stock: 28, sold: 95, rx: true,
    short: '100 ml bottle · prescription required',
    description: 'Amoxil is an amoxicillin antibiotic suspension for children. Prescription required — never start or stop antibiotics without medical advice.',
  },
  {
    sku: 'MED-SOFT-10', name: 'Softin tablets', category: 'medicines', brand: 'Platinum Pharmaceutical',
    pack: '10 tablets', unit: 'strip', price: 95, stock: 0, sold: 260,
    short: '10 tablets · antihistamine',
    description: 'Softin is used for allergy symptoms including itching and hives. Consult the pharmacist before use if you take any other medicines.',
  },

  // ── Vitamins & Supplements ─────────────────────────────────────────────
  {
    sku: 'VIT-VITC-500', name: 'Vitamin C 500 mg tablets', category: 'vitamins-supplements', brand: 'Nutrifactor',
    pack: '30 tablets', unit: 'bottle', price: 260, discount: 230, stock: 95, sold: 340, featured: true,
    short: '30 tablets · immunity support',
    description: 'Vitamin C supports the immune system and normal collagen formation. One tablet daily with a meal, or as advised.',
  },
  {
    sku: 'VIT-NF-CAL', name: 'Nutrifactor Calcium Plus', category: 'vitamins-supplements', brand: 'Nutrifactor',
    pack: '30 tablets', unit: 'bottle', price: 480, stock: 60, sold: 210,
    short: '30 tablets · calcium + magnesium + D3',
    description: 'A daily calcium supplement with magnesium and vitamin D3 to support bone density.',
  },
  {
    sku: 'VIT-MULT-30', name: 'Multivitamin daily tablets', category: 'vitamins-supplements', brand: 'High-Q International',
    pack: '30 tablets', unit: 'bottle', price: 380, stock: 110, sold: 290,
    short: '30 tablets · 23 vitamins & minerals',
    description: 'A balanced daily multivitamin covering the common vitamin and mineral requirements of adults.',
  },
  {
    sku: 'VIT-OMG-3', name: 'Omega-3 fish oil 1000 mg', category: 'vitamins-supplements', brand: 'Nutrifactor',
    pack: '60 softgels', unit: 'bottle', price: 950, discount: 799, stock: 42, sold: 180, featured: true,
    short: '60 softgels · EPA & DHA',
    description: 'Fish oil softgels providing EPA and DHA to support heart and brain health.',
  },
  {
    sku: 'VIT-FOL-5', name: 'Folic acid 5 mg tablets', category: 'vitamins-supplements', brand: 'Getz Pharma',
    pack: '30 tablets', unit: 'strip', price: 90, stock: 130, sold: 175,
    short: '5 mg · 30 tablets',
    description: 'Folic acid is recommended before and during early pregnancy. Your doctor may prescribe it for other reasons.',
  },
  {
    sku: 'VIT-IRON', name: 'Ferosom iron syrup', category: 'vitamins-supplements', brand: 'High-Q International',
    pack: '200 ml bottle', unit: 'bottle', price: 340, stock: 48, sold: 120,
    short: '200 ml · iron + folic acid',
    description: 'An iron supplement syrup with folic acid, useful where additional iron is needed.',
  },

  // ── Personal Care / Skin Care ──────────────────────────────────────────
  {
    sku: 'SKN-SUN-50', name: 'Sunblock SPF 50 cream', category: 'skin-care', brand: 'BDF Pakistan',
    pack: '50 g tube', unit: 'tube', price: 780, stock: 38, sold: 220, featured: true,
    short: '50 g tube · SPF 50 PA+++',
    description: 'A broad-spectrum sunscreen that helps protect skin from sunburn and everyday sun exposure. Apply 15 minutes before going outdoors.',
  },
  {
    sku: 'SKN-VAS-100', name: 'Petroleum jelly', category: 'skin-care', brand: 'High-Q International',
    pack: '100 g jar', unit: 'jar', price: 250, stock: 85, sold: 260,
    short: '100 g jar · moisturising',
    description: 'A classic barrier ointment for dry skin, cracked lips and minor skin irritation.',
  },
  {
    sku: 'SKN-MOIST-250', name: 'Moisturising body lotion', category: 'skin-care', brand: 'Searle Pakistan',
    pack: '250 ml bottle', unit: 'bottle', price: 620, stock: 64, sold: 180,
    short: '250 ml · daily hydration',
    description: 'A lightweight daily lotion for dry, normal and combination skin. Fragrance-free formula.',
  },
  {
    sku: 'PC-SHAM-400', name: 'Herbal shampoo', category: 'personal-care', brand: 'High-Q International',
    pack: '400 ml bottle', unit: 'bottle', price: 540, stock: 72, sold: 310,
    short: '400 ml · gentle daily formula',
    description: 'A gentle everyday shampoo suitable for normal hair and daily use.',
  },
  {
    sku: 'PC-SOAP-3', name: 'Antibacterial soap', category: 'personal-care', brand: 'High-Q International',
    pack: '3 × 100 g bars', unit: 'pack', price: 320, stock: 130, sold: 420,
    short: '3 bars · family pack',
    description: 'Antibacterial bath soap for everyday hand and body washing.',
  },
  {
    sku: 'PC-TOOTH-150', name: 'Toothpaste', category: 'personal-care', brand: 'High-Q International',
    pack: '150 g tube', unit: 'tube', price: 230, stock: 150, sold: 520,
    short: '150 g · cavity protection',
    description: 'Fluoride toothpaste for daily cavity protection and fresher breath.',
  },

  // ── Baby Care ──────────────────────────────────────────────────────────
  {
    sku: 'BAB-DIA-S', name: 'Baby diapers', category: 'baby-care', brand: 'Pampers',
    pack: 'small pack · 10 pieces', unit: 'pack', price: 450, stock: 62, sold: 480, featured: true,
    short: 'small pack · 10 pieces',
    description: 'Soft, absorbent disposable nappies for newborns and small babies. Elastic waistband for a comfortable fit.',
  },
  {
    sku: 'BAB-WIPE-80', name: 'Baby wipes', category: 'baby-care', brand: 'Pampers',
    pack: 'pack of 80', unit: 'pack', price: 300, stock: 88, sold: 390, featured: true,
    short: 'pack of 80 · fragrance free',
    description: 'Alcohol-free baby wipes for gentle cleaning during nappy changes. Resealable pack to keep wipes moist.',
  },
  {
    sku: 'BAB-LOTION-200', name: 'Baby lotion', category: 'baby-care', brand: 'High-Q International',
    pack: '200 ml bottle', unit: 'bottle', price: 380, stock: 54, sold: 160,
    short: '200 ml · gentle moisturiser',
    description: 'A mild, fast-absorbing lotion for delicate baby skin. Dermatologically tested and free from strong fragrance.',
  },
  {
    sku: 'BAB-FEED-250', name: 'Feeding bottle', category: 'baby-care', brand: 'High-Q International',
    pack: '250 ml bottle', unit: 'bottle', price: 620, stock: 30, sold: 95,
    short: '250 ml · BPA free',
    description: 'BPA-free feeding bottle with a soft silicone teat and anti-colic venting.',
  },

  // ── Healthcare Devices ─────────────────────────────────────────────────
  {
    sku: 'DEV-THERMO', name: 'Digital thermometer', category: 'healthcare-devices', brand: 'Dr. Morepen',
    pack: '1 piece', unit: 'piece', price: 450, stock: 46, sold: 340, featured: true,
    short: '1 piece · fast reading',
    description: 'A digital thermometer with a clear LCD display, beeper and memory recall. Suitable for oral, underarm and rectal use in children and adults.',
  },
  {
    sku: 'DEV-BP-OMR', name: 'Blood pressure monitor', category: 'healthcare-devices', brand: 'OMRON',
    pack: '1 unit · upper arm', unit: 'piece', price: 6900, discount: 6200, stock: 12, sold: 74, featured: true,
    short: 'upper arm · automatic',
    description: 'An automatic upper-arm blood pressure monitor with irregular heartbeat detection and a large, easy-to-read display. Includes a standard adult cuff.',
  },
  {
    sku: 'DEV-GLUCO', name: 'Blood glucose meter', category: 'healthcare-devices', brand: 'Dr. Morepen',
    pack: '1 kit · 25 strips', unit: 'piece', price: 3800, stock: 8, sold: 60,
    short: 'kit with 25 test strips',
    description: 'A compact blood glucose meter for home monitoring, supplied with 25 test strips and a lancing device.',
  },
  {
    sku: 'DEV-OXIM', name: 'Pulse oximeter', category: 'healthcare-devices', brand: 'Dr. Morepen',
    pack: '1 piece', unit: 'piece', price: 2200, discount: 1850, stock: 18, sold: 140,
    short: 'fingertip · SpO2 & pulse',
    description: 'A fingertip pulse oximeter showing oxygen saturation and pulse rate on a bright OLED display.',
  },
  {
    sku: 'DEV-NEB', name: 'Nebuliser machine', category: 'healthcare-devices', brand: 'Dr. Morepen',
    pack: '1 unit · compressor', unit: 'piece', price: 8500, stock: 5, sold: 32, rx: true,
    short: 'compressor nebuliser with mask',
    description: 'A compressor nebuliser for home respiratory treatment. Used with prescribed medication only — prescription required.',
  },

  // ── First Aid ──────────────────────────────────────────────────────────
  {
    sku: 'FA-COTTON-50', name: 'Cotton roll', category: 'first-aid', brand: 'High-Q International',
    pack: '50 g roll', unit: 'roll', price: 120, stock: 160, sold: 520, featured: true,
    short: '50 g roll · absorbent',
    description: 'Absorbent cotton wool for cleaning wounds and everyday first-aid use.',
  },
  {
    sku: 'FA-ANTI-100', name: 'Antiseptic solution', category: 'first-aid', brand: 'BDF Pakistan',
    pack: '100 ml bottle', unit: 'bottle', price: 220, stock: 110, sold: 470, featured: true,
    short: '100 ml bottle',
    description: 'An antiseptic solution for cleaning minor cuts, grazes and insect bites. For external use only.',
  },
  {
    sku: 'FA-MASK-10', name: 'Surgical masks', category: 'medical-equipment', brand: 'High-Q International',
    pack: 'pack of 10', unit: 'pack', price: 100, stock: 240, sold: 760, featured: true,
    short: 'pack of 10 · 3-ply',
    description: 'Disposable three-ply surgical masks with ear loops and an adjustable nose bridge.',
  },
  {
    sku: 'FA-BAND-A20', name: 'Adhesive bandages', category: 'first-aid', brand: 'BDF Pakistan',
    pack: 'box of 20', unit: 'box', price: 150, stock: 180, sold: 610, featured: true,
    short: 'box of 20 · assorted sizes',
    description: 'Sterile adhesive bandages in assorted sizes for covering small cuts and scrapes.',
  },
  {
    sku: 'FA-GAUZE-10', name: 'Gauze pads', category: 'first-aid', brand: 'BDF Pakistan',
    pack: 'pack of 10', unit: 'pack', price: 180, stock: 95, sold: 240,
    short: 'pack of 10 · sterile',
    description: 'Sterile gauze pads for dressing and cleaning wounds.',
  },
  {
    sku: 'FA-CREPE', name: 'Crepe bandage 4"', category: 'first-aid', brand: 'BDF Pakistan',
    pack: '1 roll · 4 inch', unit: 'roll', price: 220, stock: 70, sold: 150,
    short: '4 inch elastic bandage',
    description: 'Elastic crepe bandage for supporting sprains and holding dressings in place.',
  },
  {
    sku: 'FA-TOURNIQUET', name: 'Bandage scissors', category: 'first-aid', brand: 'High-Q International',
    pack: '1 pair', unit: 'piece', price: 320, stock: 26, sold: 70,
    short: '1 pair · stainless steel',
    description: 'Stainless steel scissors with a blunt safety tip, for cutting dressings and bandages.',
  },

  // ── Medical Equipment ──────────────────────────────────────────────────
  {
    sku: 'EQ-GLOVE-100', name: 'Examination gloves', category: 'medical-equipment', brand: 'High-Q International',
    pack: 'box of 100 · medium', unit: 'box', price: 1150, stock: 24, sold: 130,
    short: 'box of 100 · latex free',
    description: 'Powder-free nitrile examination gloves for home care and clinical use.',
  },
  {
    sku: 'EQ-SYRINGE-5', name: 'Disposable syringes 5 ml', category: 'medical-equipment', brand: 'Atco Laboratories',
    pack: 'pack of 10', unit: 'pack', price: 260, stock: 90, sold: 210,
    short: 'pack of 10 · sterile',
    description: 'Sterile single-use syringes with needles. For professional use only.',
  },
  {
    sku: 'EQ-ICE-BAG', name: 'Hot & cold pack', category: 'medical-equipment', brand: 'High-Q International',
    pack: '1 piece', unit: 'piece', price: 480, stock: 34, sold: 88,
    short: 'reusable gel pack',
    description: 'A reusable gel pack that can be frozen or heated to soothe sprains, swelling and muscle discomfort.',
  },
  {
    sku: 'EQ-WALKER', name: 'Walking frame', category: 'medical-equipment', brand: 'High-Q International',
    pack: '1 unit · adjustable', unit: 'piece', price: 5400, stock: 6, sold: 18,
    short: 'adjustable height aluminium frame',
    description: 'A lightweight aluminium walking frame with adjustable height settings for added stability at home.',
  },
];

async function upsertRoles(): Promise<Record<string, number>> {
  const roles: Array<[string, string]> = [
    ['customer', 'Registered shopper'],
    ['staff', 'Store staff — can manage orders and inventory'],
    ['admin', 'Full administrative access'],
  ];
  const map: Record<string, number> = {};
  for (const [name, description] of roles) {
    const row = await one<{ id: number }>(
      `INSERT INTO roles (name, description) VALUES ($1,$2)
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description RETURNING id`,
      [name, description],
    );
    map[name] = Number(row!.id);
  }
  return map;
}

async function main(): Promise<void> {
  console.log('[seed] starting');

  const roles = await upsertRoles();

  // ── administrator ─────────────────────────────────────────────────────
  const adminHash = await bcrypt.hash(env.admin.password, 12);
  await query(
    `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active)
     VALUES ($1,$2,$3,$4,$5,TRUE)
     ON CONFLICT (email_normalised) DO UPDATE
       SET role_id = EXCLUDED.role_id, password_hash = EXCLUDED.password_hash, is_active = TRUE, updated_at = now()`,
    [roles.admin, env.admin.name, env.admin.email, env.store.phone, adminHash],
  );
  console.log(`[seed] admin ready: ${env.admin.email}`);

  // ── demo customer ─────────────────────────────────────────────────────
  const customerHash = await bcrypt.hash('Customer@12345', 12);
  await query(
    `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active)
     VALUES ($1,'Ayesha Khan','customer@example.com','03001234567',$2,TRUE)
     ON CONFLICT (email_normalised) DO UPDATE SET updated_at = now()`,
    [roles.customer, customerHash],
  );
  await query(
    `INSERT INTO users (role_id, full_name, email, phone, password_hash, is_active)
     VALUES ($1,'Bilal Ahmed','bilal@example.com','03129876543',$2,TRUE)
     ON CONFLICT (email_normalised) DO UPDATE SET updated_at = now()`,
    [roles.customer, customerHash],
  );
  console.log('[seed] demo customers ready (customer@example.com / Customer@12345)');

  // ── categories ───────────────────────────────────────────────────────
  const catIds: Record<string, number> = {};
  for (const c of CATEGORIES) {
    const row = await one<{ id: number }>(
      `INSERT INTO categories (name, slug, description, icon, sort_order)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description,
         icon=EXCLUDED.icon, sort_order=EXCLUDED.sort_order, updated_at=now()
       RETURNING id`,
      [c.name, c.slug, c.description, c.icon, c.sort],
    );
    catIds[c.slug] = Number(row!.id);
  }

  // ── brands ───────────────────────────────────────────────────────────
  const brandIds: Record<string, number> = {};
  for (const b of BRANDS) {
    const slug = b.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const row = await one<{ id: number }>(
      `INSERT INTO brands (name, slug) VALUES ($1,$2)
       ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [b, slug],
    );
    brandIds[b] = Number(row!.id);
  }

  // ── products ─────────────────────────────────────────────────────────
  const slugify = (s: string) =>
    s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

  for (const p of PRODUCTS) {
    const slug = slugify(p.name);
    const row = await one<{ id: number }>(
      `INSERT INTO products (category_id, brand_id, sku, name, slug, short_description, description, pack_size,
        price, discount_price, stock_quantity, low_stock_threshold, unit, requires_prescription,
        is_active, is_featured, sold_count)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,TRUE,$15,$16)
       ON CONFLICT (sku) DO UPDATE SET
         name=EXCLUDED.name, slug=EXCLUDED.slug, short_description=EXCLUDED.short_description,
         description=EXCLUDED.description, pack_size=EXCLUDED.pack_size, price=EXCLUDED.price,
         discount_price=EXCLUDED.discount_price, unit=EXCLUDED.unit,
         requires_prescription=EXCLUDED.requires_prescription, is_featured=EXCLUDED.is_featured,
         updated_at=now()
       RETURNING id`,
      [
        catIds[p.category], brandIds[p.brand] ?? null, p.sku, p.name, slug, p.short, p.description, p.pack,
        p.price, p.discount ?? null, p.stock, env.store.lowStockThreshold, p.unit, Boolean(p.rx),
        Boolean(p.featured), p.sold ?? 0,
      ],
    );
    const productId = Number(row!.id);

    // image (generated locally, served from /assets/images/products)
    await query(
      `INSERT INTO product_images (product_id, url, alt_text, sort_order, is_primary)
       SELECT $1, $2, $3, 0, TRUE
       WHERE NOT EXISTS (SELECT 1 FROM product_images WHERE product_id=$1)`,
      [productId, `/assets/images/products/${p.sku}.svg`, `${p.name} — ${p.pack}`],
    );

    // opening stock movement (only once)
    const existing = await one<{ n: number }>(
      'SELECT COUNT(*)::int AS n FROM inventory_movements WHERE product_id=$1',
      [productId],
    );
    if (!existing || existing.n === 0) {
      await query(
        `INSERT INTO inventory_movements (product_id, change_qty, reason, reference, note)
         VALUES ($1,$2,'purchase','OPENING','Opening stock')`,
        [productId, p.stock],
      );
    }
  }
  console.log(`[seed] ${PRODUCTS.length} products ready`);

  // ── alternatives ─────────────────────────────────────────────────────
  for (const p of PRODUCTS) {
    if (!p.alternatives?.length) continue;
    for (const altSku of p.alternatives) {
      await query(
        `INSERT INTO product_alternatives (product_id, alternative_id, note)
         SELECT a.id, b.id, 'Same active ingredient — confirm with your doctor or pharmacist.'
         FROM products a, products b WHERE a.sku=$1 AND b.sku=$2
         ON CONFLICT DO NOTHING`,
        [p.sku, altSku],
      );
    }
  }

  // ── coupons ──────────────────────────────────────────────────────────
  await query(
    `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_total, max_discount, usage_limit, expires_at)
     VALUES ('SHAHEEN10','10% off your first order','percentage',10,500,500,500, now() + interval '90 days')
     ON CONFLICT (code) DO NOTHING`,
  );
  await query(
    `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_total, usage_limit, expires_at)
     VALUES ('WELCOME200','PKR 200 off orders over PKR 1,500','fixed',200,1500,300, now() + interval '60 days')
     ON CONFLICT (code) DO NOTHING`,
  );

  // ── reviews ──────────────────────────────────────────────────────────
  const customerRows = await query<{ id: number }>(
    "SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='customer' ORDER BY u.id",
  );
  const customers = customerRows.rows;
  const reviewProducts = ['MED-PAN-500', 'DEV-THERMO', 'FA-COTTON-50', 'BAB-WIPE-80', 'VIT-VITC-500'];
  const comments = [
    'Exactly what I needed, and the price was the same as the shop counter.',
    'Delivered the same evening. Very helpful staff on the phone.',
    'Genuine product and properly packed. Will order again.',
    'Good value pack. The expiry date was well in the future.',
    'Ordered for my mother — she found it easy to use.',
  ];
  for (let i = 0; i < reviewProducts.length; i++) {
    const prod = await one<{ id: number }>('SELECT id FROM products WHERE sku=$1', [reviewProducts[i]]);
    if (!prod) continue;
    await query(
      `INSERT INTO reviews (product_id, user_id, rating, title, body)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (product_id, user_id) DO NOTHING`,
      [prod.id, customers[i % customers.length]?.id ?? null, 4 + (i % 2), 'Reliable', comments[i]],
    );
  }

  // ── settings ─────────────────────────────────────────────────────────
  const settings: Array<[string, string]> = [
    ['support_whatsapp', env.store.whatsapp],
    ['support_phone', env.store.phone],
    ['support_hours', env.store.hours],
    ['delivery_fee', String(env.store.deliveryFee)],
    ['free_delivery_threshold', String(env.store.freeDeliveryThreshold)],
  ];
  for (const [key, value] of settings) {
    await query(
      'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()',
      [key, value],
    );
  }

  // ── a couple of demo orders so the dashboard is not empty ────────────
  const orderCount = await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM orders');
  if ((orderCount?.n ?? 0) === 0) {
    await transaction(async (client) => {
      for (let i = 0; i < 4; i++) {
        const cust = await client.query("SELECT id, full_name, email, phone FROM users WHERE email IN ('customer@example.com','bilal@example.com') ORDER BY id OFFSET $1 LIMIT 1", [i % 2]);
        const c = cust.rows[0];
        const totalRes = await client.query('SELECT id, name, sku, price, discount_price, requires_prescription FROM products ORDER BY random() LIMIT 2');
        const subtotal = totalRes.rows.reduce((s: number, r: Record<string, string>) => {
          const price = Number(r.price); const dp = r.discount_price ? Number(r.discount_price) : price;
          return s + (dp < price ? dp : price) * 1;
        }, 0);
        const fee = subtotal >= env.store.freeDeliveryThreshold ? 0 : env.store.deliveryFee;
        const requiresRx = totalRes.rows.some((r: Record<string, boolean>) => r.requires_prescription);
        const statuses = ['delivered', 'shipped', 'processing', 'pending'];
        const status = requiresRx ? 'prescription_review' : statuses[i];
        const orderRes = await client.query(
          `INSERT INTO orders (order_number, user_id, status, customer_name, customer_phone, customer_email,
             delivery_line1, delivery_city, payment_method, subtotal, discount_total, delivery_fee, total,
             requires_prescription, prescription_status, placed_at)
           VALUES ($1,$2,$3,$4,$5,$6,'Main Bazaar Road','Shinkiari','cod',$7,0,$8,$9,$10,$11, now() - ($12 || ' days')::interval)
           RETURNING id, order_number`,
          [`SMC-DEMO-${1000 + i}`, c.id, status, c.full_name, c.phone || '03001234567', c.email,
            subtotal, fee, subtotal + fee, requiresRx, requiresRx ? 'pending' : 'not_required', i],
        );
        const orderId = orderRes.rows[0].id;
        for (const r of totalRes.rows) {
          const price = Number(r.price); const dp = r.discount_price ? Number(r.discount_price) : price;
          const unit = dp < price ? dp : price;
          await client.query(
            `INSERT INTO order_items (order_id, product_id, product_name, product_sku, unit_price, quantity, line_total, requires_prescription)
             VALUES ($1,$2,$3,$4,$5,1,$5,$6)`,
            [orderId, r.id, r.name, r.sku, unit, r.requires_prescription],
          );
        }
        await client.query(
          'INSERT INTO order_status_history (order_id, status, note) VALUES ($1,$2,$3)',
          [orderId, status, 'Demo order'],
        );
        await client.query(
          `INSERT INTO payments (order_id, method, provider, amount, status) VALUES ($1,'cod','manual',$2,'pending')`,
          [orderId, subtotal + fee],
        );
      }
    });
    console.log('[seed] demo orders created');
  }

  console.log('[seed] complete');
}

main()
  .then(() => closePool())
  .catch(async (error) => {
    console.error('[seed] failed:', error);
    await closePool().catch(() => undefined);
    process.exit(1);
  });
