import { z } from 'zod';

const name = z.string().trim().min(2, 'Please enter your full name.').max(120, 'That name is too long.');
const email = z.string().trim().email('Please enter a valid email address.').max(160);
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => /^(?:\+92|0)?3\d{9}$/.test(v) || /^0\d{9,10}$/.test(v), 'Enter a valid Pakistani phone number, e.g. 03001234567.');
const password = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Passwords cannot be longer than 72 characters.')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/\d/, 'Include at least one number.');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Please enter your password.').max(200),
  next: z.string().optional(),
});

export const registerSchema = z.object({
  fullName: name,
  email,
  phone: z.string().trim().optional().or(z.literal('')),
  password,
  confirmPassword: z.string(),
  next: z.string().optional(),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
});

export const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: password,
  confirmPassword: z.string(),
}).refine((d) => d.newPassword === d.confirmPassword, {
  message: 'New passwords do not match.',
  path: ['confirmPassword'],
});

export const checkoutSchema = z.object({
  customerName: name,
  customerPhone: phone,
  customerEmail: z.string().trim().email('Enter a valid email address.').optional().or(z.literal('')),
  line1: z.string().trim().min(6, 'Please enter your complete delivery address.').max(200),
  line2: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().min(2, 'Please enter your city.').max(80),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  paymentMethod: z.enum(['cod', 'card', 'bank_transfer', 'easypaisa', 'jazzcash']).default('cod'),
});

export const cartAddSchema = z.object({
  productId: z.coerce.number().int().positive('Invalid product.'),
  quantity: z.coerce.number().int().min(1).max(99).default(1),
  returnTo: z.string().optional(),
});

export const couponSchema = z.object({
  code: z.string().trim().min(2, 'Enter a promotional code.').max(40),
});

export const contactSchema = z.object({
  name,
  phone,
  message: z.string().trim().min(5, 'Please tell us how we can help.').max(1000),
});

export const trackOrderSchema = z.object({
  orderNumber: z.string().trim().min(4, 'Enter your order number.').max(40),
  phone,
});

export const reviewSchema = z.object({
  productId: z.coerce.number().int().positive(),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(80).optional().or(z.literal('')),
  body: z.string().trim().max(1000).optional().or(z.literal('')),
});
