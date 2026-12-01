import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { env } from '../config';

/**
 * Prescription uploads.
 *  - Stored in UPLOAD_DIR/prescriptions (outside /public, never web-served directly)
 *  - Randomised filenames, original names kept only in the database
 *  - Extension + MIME allow-list, size cap
 */

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);

fs.mkdirSync(env.paths.prescriptions, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.paths.prescriptions),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.bin';
    cb(null, `${Date.now()}-${randomUUID()}${safeExt}`);
  },
});

export const prescriptionUpload = multer({
  storage,
  limits: {
    fileSize: env.maxPrescriptionMb * 1024 * 1024,
    files: 4,
    fields: 20,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME.has(file.mimetype)) {
      cb(new Error('Prescriptions must be a JPG, PNG, WEBP or PDF file.'));
      return;
    }
    if (!ALLOWED_EXT.has(ext)) {
      cb(new Error('Prescriptions must be a JPG, PNG, WEBP or PDF file.'));
      return;
    }
    cb(null, true);
  },
});

/** Product images (admin only) — same hardening, PNG/JPG/WEBP/SVG. */
const PRODUCT_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const PRODUCT_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

fs.mkdirSync(env.paths.productImages, { recursive: true });

export const productImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, env.paths.productImages),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${randomUUID()}${PRODUCT_EXT.has(ext) ? ext : '.bin'}`);
    },
  }),
  limits: { fileSize: env.maxImageMb * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!PRODUCT_MIME.has(file.mimetype) || !PRODUCT_EXT.has(ext)) {
      cb(new Error('Product images must be a JPG, PNG or WEBP file.'));
      return;
    }
    cb(null, true);
  },
});
