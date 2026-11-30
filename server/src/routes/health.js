import { Router } from 'express';
import { getPool } from '../db/pool.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    return res.json({ ok: true, db: true });
  } catch {
    return res.status(500).json({ ok: false, db: false });
  }
});

export default router;
