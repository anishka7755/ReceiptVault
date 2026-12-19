import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../.env');
dotenv.config({ path: rootEnvPath });

const { Pool } = pg;

let poolInstance = null;

export function getDatabaseUrl() {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  if (isTest) {
    const testUrl = process.env.TEST_DATABASE_URL;
    const devUrl = process.env.DATABASE_URL;
    if (!testUrl) {
      throw new Error('TEST_DATABASE_URL must be set when running tests.');
    }
    if (devUrl && testUrl === devUrl) {
      throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
    }
    return testUrl;
  }

  const devUrl = process.env.DATABASE_URL;
  if (!devUrl) {
    throw new Error('DATABASE_URL must be set.');
  }
  return devUrl;
}

export function getPool() {
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: getDatabaseUrl(),
      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
    });
    // The database closes idle connections. Without a listener that would stop the whole server
    poolInstance.on('error', (err) => console.error('Database: idle connection lost:', err.message));
  }
  return poolInstance;
}

export async function closePool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
