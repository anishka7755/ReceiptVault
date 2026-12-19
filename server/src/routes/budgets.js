import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { assertUuid, parseBody } from '../middleware/validate.js';
import { deleteBudget, listBudgets, upsertBudget } from '../services/budgetService.js';

const router = Router();
router.use(requireAuth);

const upsertSchema = z.object({
  categoryId: z.string().uuid('Select a valid category.'),
  month: z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format.'),
  limit: z.union([z.string(), z.number()]),
});

router.get('/', async (req, res, next) => {
  try {
    const result = await listBudgets(req.user.id, req.query.month);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const input = parseBody(upsertSchema, req.body);
    const budget = await upsertBudget(req.user.id, input);
    res.status(200).json({ budget });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const budgetId = assertUuid(req.params.id, 'Budget');
    await deleteBudget(req.user.id, budgetId);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
