import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '../../../docs/schema.sql');

export async function runMigrations(pool = getPool()) {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const existing = await client.query(
      'SELECT 1 FROM schema_migrations WHERE id = $1',
      ['001_initial'],
    );
    if (existing.rowCount > 0) {
      return { applied: [] };
    }

    const sql = fs.readFileSync(schemaPath, 'utf8');
    await client.query('BEGIN');
    await client.query(sql);
    await client.query(
      'INSERT INTO schema_migrations (id) VALUES ($1)',
      ['001_initial'],
    );
    await client.query('COMMIT');
    return { applied: ['001_initial'] };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runMigrations()
    .then((result) => {
      console.log('Migrations complete:', result.applied.length ? result.applied.join(', ') : 'up to date');
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
