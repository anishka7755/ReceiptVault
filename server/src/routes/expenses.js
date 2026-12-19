import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage } from '../middleware/upload.js';
import { assertUuid, parseBody } from '../middleware/validate.js';
import { MAX_NOTE_CHARS } from '../rules/note.js';
import {
  answerExpense,
  attachExpenseProof,
  deleteExpense,
  editExpense,
  getExpense,
  getExpenseProof,
  listReviewExpenses,
  resolveExpense,
} from '../services/expenseService.js';
import { searchExpenses, searchQuerySchema } from '../services/searchService.js';

const patchSchema = z.object({
  amount: z.union([z.number(), z.string(), z.null()]).optional(),
  merchant: z.string().max(120).nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  expenseDate: z.string().nullable().optional(),
  expenseTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM.')
    .nullable()
    .optional(),
  note: z.string().max(MAX_NOTE_CHARS).nullable().optional(),
});

const answerSchema = z.object({
  field: z.enum(['amount', 'date', 'confirm_amount']),
  value: z.union([z.string(), z.number()]),
});

const resolveSchema = z.object({
  action: z.enum(['log', 'keep_both', 'keep_new', 'discard']),
  fields: z
    .object({
      amount: z.union([z.number(), z.string()]).optional(),
      expenseDate: z.string().optional(),
      merchant: z.string().max(120).nullable().optional(),
      categoryId: z.string().uuid().nullable().optional(),
      note: z.string().max(MAX_NOTE_CHARS).nullable().optional(),
      confirmOldDate: z.boolean().optional(),
      confirmReceipt: z.boolean().optional(),
    })
    .optional(),
});

export function createExpensesRouter({ storageClient } = {}) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const params = parseBody(searchQuerySchema, req.query);
      res.status(200).json(await searchExpenses(req.user.id, params));
    } catch (err) {
      next(err);
    }
  });

  // Register /review before /:id so 'review' is not matched as an id
  router.get('/review', async (req, res, next) => {
    try {
      const result = await listReviewExpenses(req.user.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const result = await getExpense(req.user.id, expenseId);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/proof', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const { buffer, mimeType } = await getExpenseProof(req.user.id, expenseId, {
        storageClient,
      });
      res.set('Content-Type', mimeType || 'image/jpeg');
      res.set('Cache-Control', 'private');
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/proof', uploadImage, async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const result = await attachExpenseProof(req.user.id, expenseId, req.uploadedImage, {
        storageClient,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const input = parseBody(patchSchema, req.body);
      const result = await editExpense(req.user.id, expenseId, input);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/answer', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const input = parseBody(answerSchema, req.body);
      const reply = await answerExpense(req.user.id, expenseId, input);
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/resolve', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      const input = parseBody(resolveSchema, req.body);
      const result = await resolveExpense(req.user.id, expenseId, input, {
        storageClient,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const expenseId = assertUuid(req.params.id, 'Expense');
      await deleteExpense(req.user.id, expenseId, { storageClient });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
