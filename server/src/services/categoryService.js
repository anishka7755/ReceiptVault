import { getPool } from '../db/pool.js';
import { AppError } from '../middleware/errors.js';

const MAX_CATEGORIES = 50;

function formatCategory(row) {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
  };
}

export async function listCategories(userId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT id, name, color, created_at
     FROM categories
     WHERE user_id = $1
     ORDER BY created_at ASC, name ASC`,
    [userId],
  );
  return res.rows.map(formatCategory);
}

export async function createCategory(userId, { name, color }) {
  const pool = getPool();
  const trimmedName = name.trim();
  const cleanedColor = color ? color.trim() : null;
  const count = await pool.query('SELECT count(*)::int AS n FROM categories WHERE user_id = $1', [
    userId,
  ]);
  if (count.rows[0].n >= MAX_CATEGORIES) {
    throw new AppError(409, 'CONFLICT', `You can have up to ${MAX_CATEGORIES} categories.`);
  }

  try {
    const res = await pool.query(
      `INSERT INTO categories (user_id, name, color)
       VALUES ($1, $2, $3)
       RETURNING id, name, color, created_at`,
      [userId, trimmedName, cleanedColor],
    );
    return formatCategory(res.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'A category with this name already exists.', {
        name: 'A category with this name already exists.',
      });
    }
    throw err;
  }
}

export async function updateCategory(userId, categoryId, { name, color }) {
  const pool = getPool();
  const fields = [];
  const values = [];
  let idx = 1;

  if (name !== undefined) {
    fields.push(`name = $${idx++}`);
    values.push(name.trim());
  }
  if (color !== undefined) {
    fields.push(`color = $${idx++}`);
    values.push(color ? color.trim() : null);
  }

  if (fields.length === 0) {
    const existing = await pool.query(
      `SELECT id, name, color, created_at
       FROM categories
       WHERE id = $1 AND user_id = $2`,
      [categoryId, userId],
    );
    if (existing.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Category not found.');
    }
    return formatCategory(existing.rows[0]);
  }

  values.push(categoryId, userId);

  try {
    const res = await pool.query(
      `UPDATE categories
       SET ${fields.join(', ')}
       WHERE id = $${idx++} AND user_id = $${idx}
       RETURNING id, name, color, created_at`,
      values,
    );
    if (res.rowCount === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Category not found.');
    }
    return formatCategory(res.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      throw new AppError(409, 'CONFLICT', 'A category with this name already exists.', {
        name: 'A category with this name already exists.',
      });
    }
    throw err;
  }
}

export async function deleteCategory(userId, categoryId) {
  const pool = getPool();
  const res = await pool.query(
    `DELETE FROM categories
     WHERE id = $1 AND user_id = $2`,
    [categoryId, userId],
  );
  if (res.rowCount === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Category not found.');
  }
}
