import { createApp } from './app';
import { env } from './config';
import { pool } from './db/pool';

async function main(): Promise<void> {
  // Fail fast if the database is unreachable.
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    console.error('[startup] cannot reach PostgreSQL. Check DATABASE_URL / PG* settings.');
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(`[startup] ${env.store.name} listening on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`[shutdown] ${signal} received`);
    server.close(async () => {
      await pool.end().catch(() => undefined);
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error) => {
  console.error('[startup] fatal', error);
  process.exit(1);
});
