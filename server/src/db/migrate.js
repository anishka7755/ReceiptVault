import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

/** 001 is the full schema. Later changes are numbered files in server/migrations. */
function listMigrations() {
  const later = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d{3}_.+\.sql$/.test(file))
    .sort()
    .map((file) => ({ id: path.basename(file, '.sql'), file: path.join(MIGRATIONS_DIR, file) }));
  return [
    { id: '001_initial', file: path.resolve(__dirname, '../../../docs/schema.sql') },
    ...later,
  ];
}

export async function runMigrations(pool = getPool()) {
  const client = await pool.connect();
  const applied = [];
  try {
    await client.query('BEGIN');
    // Two servers starting together must not both run the same change
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('receiptvault_migrations'))`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const done = await client.query('SELECT id FROM schema_migrations');
    const doneIds = new Set(done.rows.map((row) => row.id));
    for (const { id, file } of listMigrations()) {
      if (doneIds.has(id)) continue;
      await client.query(fs.readFileSync(file, 'utf8'));
      await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [id]);
      applied.push(id);
    }
    await client.query('COMMIT');
    return { applied };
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
