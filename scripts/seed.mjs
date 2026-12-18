// Adds synthetic expenses to an existing account in DATABASE_URL.
// Usage: npm run seed -- <account email> [count, default 5000]
// Running it again replaces the rows it added before and leaves all other entries alone.
import { closePool, getPool } from '../server/src/db/pool.js';
import { seedExpenses } from '../server/src/db/seedExpenses.js';

const [email, countArg = '5000'] = process.argv.slice(2);
const count = Number(countArg);

try {
  const pool = getPool();
  if (process.env.NODE_ENV === 'production') throw new Error('Seeding is off in production.');
  if (!email || !Number.isInteger(count) || count < 1 || count > 50000) {
    throw new Error('Usage: npm run seed -- <account email> [count up to 50000]');
  }
  const user = await pool.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
  if (user.rowCount === 0) throw new Error('No account has that email. Sign up first.');
  const added = await seedExpenses(pool, user.rows[0].id, { count });
  console.log(`Added ${added} synthetic expenses.`);
} catch (err) {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
