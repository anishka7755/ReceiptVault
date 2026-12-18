import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errors.js';
import { parseBody } from '../middleware/validate.js';
import {
  acceptSuggestion,
  allowSuggestions,
  dismissSuggestion,
  forgetHabit,
  listHabits,
  listSuggestions,
} from '../services/habitService.js';

const dismissSchema = z.object({ mode: z.enum(['today', 'never']) });
const habitSchema = z.object({ neverSuggest: z.literal(false) });

function readKey(req) {
  const { key } = req.params;
  if (key.length > 200 || key.includes('\u0000')) {
    throw new AppError(404, 'NOT_FOUND', 'Habit not found.');
  }
  return key;
}

// Express 5 passes a rejected async handler to the error middleware.
export const suggestionsRouter = Router();
suggestionsRouter.use(requireAuth);

suggestionsRouter.get('/', async (req, res) => {
  res.json(await listSuggestions(req.user.id));
});

suggestionsRouter.post('/:key/accept', async (req, res) => {
  res.json(await acceptSuggestion(req.user.id, readKey(req)));
});

suggestionsRouter.post('/:key/dismiss', async (req, res) => {
  const { mode } = parseBody(dismissSchema, req.body);
  await dismissSuggestion(req.user.id, readKey(req), mode);
  res.status(204).end();
});

export const habitsRouter = Router();
habitsRouter.use(requireAuth);

habitsRouter.get('/', async (req, res) => {
  res.json(await listHabits(req.user.id));
});

habitsRouter.delete('/:key', async (req, res) => {
  await forgetHabit(req.user.id, readKey(req));
  res.status(204).end();
});

habitsRouter.patch('/:key', async (req, res) => {
  parseBody(habitSchema, req.body);
  await allowSuggestions(req.user.id, readKey(req));
  res.status(204).end();
});
