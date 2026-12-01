import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

// Works from source (src/server) and from the compiled output (dist/server).
const here = __dirname;
const root = here.includes(`${path.sep}dist${path.sep}`)
  ? path.resolve(here, '../..')
  : path.resolve(here, '../..');
dotenv.config({ path: path.join(root, '.env') });

function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const sessionSecret = process.env.SESSION_SECRET || '';

if (nodeEnv === 'production') {
  if (!sessionSecret || sessionSecret.length < 32 || sessionSecret.includes('change-me')) {
    throw new Error('SESSION_SECRET must be set to a strong value (32+ chars) in production.');
  }
}

export const env = {
  root,
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: num(process.env.PORT, 3000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `http://localhost:${num(process.env.PORT, 3000)}`).replace(/\/$/, ''),
  sessionSecret: sessionSecret || 'dev-only-insecure-session-secret-change-me',
  sessionMaxAgeHours: num(process.env.SESSION_MAX_AGE_HOURS, 168),
  cookieSecure: bool(process.env.COOKIE_SECURE, nodeEnv === 'production'),
  trustProxy: num(process.env.TRUST_PROXY, 0),
  databaseUrl: process.env.DATABASE_URL || '',
  pg: {
    host: process.env.PGHOST || 'localhost',
    port: num(process.env.PGPORT, 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'shaheen_medical',
  },
  uploadDir: path.isAbsolute(process.env.UPLOAD_DIR || '')
    ? (process.env.UPLOAD_DIR as string)
    : path.join(root, process.env.UPLOAD_DIR || 'storage'),
  rateLimit: {
    // Requests per minute per IP for general browsing; auth attempts per 15 min.
    general: num(process.env.RATE_LIMIT_PER_MINUTE, 240),
    auth: num(process.env.RATE_LIMIT_AUTH, 20),
    write: num(process.env.RATE_LIMIT_WRITE, 90),
  },
  maxPrescriptionMb: num(process.env.MAX_PRESCRIPTION_MB, 5),
  maxImageMb: num(process.env.MAX_IMAGE_MB, 4),
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@shaheenmedical.pk',
    password: process.env.ADMIN_PASSWORD || 'Admin@12345',
    name: process.env.ADMIN_NAME || 'Store Administrator',
  },
  store: {
    name: process.env.STORE_NAME || 'Shaheen Medical Centre',
    phone: process.env.STORE_PHONE || '03155175031',
    phoneAlt: process.env.STORE_PHONE_ALT || '03135065820',
    whatsapp: process.env.STORE_WHATSAPP || '923155175031',
    address: process.env.STORE_ADDRESS || 'WagonAdda, Shinkiari, KPK',
    hours: process.env.STORE_HOURS || '8:30 AM – 10:00 PM',
    email: process.env.STORE_EMAIL || 'support@shaheenmedical.pk',
    deliveryFee: num(process.env.DELIVERY_FEE, 100),
    freeDeliveryThreshold: num(process.env.FREE_DELIVERY_THRESHOLD, 2000),
    lowStockThreshold: num(process.env.LOW_STOCK_THRESHOLD, 10),
  },
  paths: {
    views: path.join(root, 'src/server/views'),
    public: path.join(root, 'public'),
    migrations: path.join(root, 'src/server/db/migrations'),
    prescriptions: path.join(path.isAbsolute(process.env.UPLOAD_DIR || '') ? (process.env.UPLOAD_DIR as string) : path.join(root, process.env.UPLOAD_DIR || 'storage'), 'prescriptions'),
    productImages: path.join(root, 'public/assets/images/products'),
  },
};

for (const dir of [env.uploadDir, env.paths.prescriptions, env.paths.productImages]) {
  fs.mkdirSync(dir, { recursive: true });
}
