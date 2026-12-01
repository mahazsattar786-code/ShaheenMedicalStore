import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pool, query, closePool } from './pool';
import { env } from '../config';

const RESET = process.argv.includes('--reset');

async function ensureDatabaseExists(): Promise<void> {
  // With a single DATABASE_URL we cannot create the database; the migrations table is enough.
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id          SERIAL PRIMARY KEY,
      filename    TEXT NOT NULL UNIQUE,
      checksum    TEXT NOT NULL,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
}

async function resetSchema(): Promise<void> {
  console.log('[migrate] dropping public schema (--reset)');
  await query('DROP SCHEMA IF EXISTS public CASCADE');
  await query('CREATE SCHEMA public');
}

async function run(): Promise<void> {
  const files = fs
    .readdirSync(env.paths.migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (RESET) await resetSchema();
  await ensureDatabaseExists();

  const applied = await query<{ filename: string; checksum: string }>('SELECT filename, checksum FROM schema_migrations');
  const appliedMap = new Map(applied.rows.map((r) => [r.filename, r.checksum]));

  for (const file of files) {
    const sql = fs.readFileSync(path.join(env.paths.migrations, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const previous = appliedMap.get(file);

    if (previous === checksum) {
      console.log(`[migrate] ${file} — up to date`);
      continue;
    }
    if (previous && previous !== checksum) {
      throw new Error(`[migrate] ${file} was modified after it was applied. Create a new migration instead.`);
    }

    console.log(`[migrate] applying ${file}`);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [file, checksum]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  console.log('[migrate] complete');
}

run()
  .then(() => closePool())
  .catch(async (error) => {
    console.error('[migrate] failed:', error instanceof Error ? error.message : error);
    await closePool().catch(() => undefined);
    process.exit(1);
  });
