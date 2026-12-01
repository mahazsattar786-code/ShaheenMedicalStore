import bcrypt from 'bcryptjs';
import { one, query } from '../db/pool';
import type { SessionUser } from '../../shared/types';
import { HttpError } from '../middleware/error';

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  password_hash: string;
  is_active: boolean;
  role: 'customer' | 'admin' | 'staff';
}

const PUBLIC_USER_COLUMNS = `u.id, u.full_name, u.email, u.phone, u.is_active, r.name AS role`;

export async function authenticate(email: string, password: string): Promise<SessionUser> {
  const row = await one<UserRow>(
    `SELECT ${PUBLIC_USER_COLUMNS}, u.password_hash FROM users u JOIN roles r ON r.id=u.role_id
     WHERE u.email_normalised = lower($1)`,
    [email.trim()],
  );
  // Constant-ish time: always run a hash comparison
  const hash = row?.password_hash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
  const ok = await bcrypt.compare(password, hash).catch(() => false);
  if (!row || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  if (!row.is_active) throw new HttpError(403, 'This account has been disabled. Please contact the store.');

  await query('UPDATE users SET last_login_at = now() WHERE id=$1', [row.id]);
  return { id: Number(row.id), fullName: row.full_name, email: row.email, role: row.role };
}

export async function registerCustomer(input: {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
}): Promise<SessionUser> {
  const existing = await one<{ id: number }>('SELECT id FROM users WHERE email_normalised = lower($1)', [input.email]);
  if (existing) throw new HttpError(409, 'An account with this email already exists. Try signing in instead.');

  const role = await one<{ id: number }>("SELECT id FROM roles WHERE name='customer'");
  if (!role) throw new HttpError(500, 'Roles are not configured. Run the database seed.');

  const hash = await bcrypt.hash(input.password, 12);
  const row = await one<{ id: number; full_name: string; email: string; role: string }>(
    `WITH inserted AS (
       INSERT INTO users (role_id, full_name, email, phone, password_hash)
       VALUES ($1,$2,$3,$4,$5) RETURNING *
     )
     SELECT i.id, i.full_name, i.email, r.name AS role FROM inserted i JOIN roles r ON r.id = i.role_id`,
    [role.id, input.fullName.trim(), input.email.trim(), input.phone?.trim() || null, hash],
  );
  if (!row) throw new HttpError(500, 'Could not create the account.');
  return { id: Number(row.id), fullName: row.full_name, email: row.email, role: row.role as SessionUser['role'] };
}

export async function changePassword(userId: number, currentPassword: string, newPassword: string): Promise<void> {
  const row = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=$1', [userId]);
  if (!row) throw new HttpError(404, 'Account not found.');
  const ok = await bcrypt.compare(currentPassword, row.password_hash);
  if (!ok) throw new HttpError(401, 'Your current password is incorrect.');
  const hash = await bcrypt.hash(newPassword, 12);
  await query('UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2', [hash, userId]);
}

export async function getUserProfile(userId: number) {
  return one<UserRow & { role: string; created_at: Date }>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.created_at, r.name AS role
     FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1`,
    [userId],
  );
}
