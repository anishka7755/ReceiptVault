import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, parseBody } from '../middleware/validate.js';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../services/categoryService.js';

const router = Router();
router.use(requireAuth);

const createSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(50, 'Category name is too long.'),
  color: z.string().trim().max(30).nullable().optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(50, 'Category name is too long.').optional(),
  color: z.string().trim().max(30).nullable().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const categories = await listCategories(req.user.id);
    res.status(200).json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const input = parseBody(createSchema, req.body);
    const category = await createCategory(req.user.id, input);
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const categoryId = assertUuid(req.params.id, 'Category');
    const input = parseBody(updateSchema, req.body);
    const category = await updateCategory(req.user.id, categoryId, input);
    res.status(200).json({ category });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const categoryId = assertUuid(req.params.id, 'Category');
    await deleteCategory(req.user.id, categoryId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
