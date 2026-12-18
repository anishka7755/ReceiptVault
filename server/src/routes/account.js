import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { parseBody } from '../middleware/validate.js';
import { deleteAccount, getSettings, updateSettings } from '../services/accountService.js';
import { REFRESH_COOKIE_NAME } from '../services/authService.js';
import { buildCsv } from '../services/exportCsv.js';
import { exportExpenses, searchQuerySchema } from '../services/searchService.js';

function isTimezone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const TIMEZONE_MESSAGE = 'Choose a timezone from the list.';
const settingsSchema = z.object({
  timezone: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_+\-/]{1,63}$/, TIMEZONE_MESSAGE)
    .refine(isTimezone, TIMEZONE_MESSAGE)
    .optional(),
  displayName: z.string().trim().max(100).nullable().optional(),
  suggestionsEnabled: z.boolean().optional(),
  habitsEnabled: z.boolean().optional(),
});

const deleteSchema = z.object({
  password: z.string('Enter your password.').min(1, 'Enter your password.').max(200),
  confirm: z.literal('DELETE', 'Type DELETE to confirm.'),
});

/** Settings, CSV export and account deletion. */
export function createAccountRouter({ storageClient }) {
  const router = Router();

  router.get('/settings', requireAuth, async (req, res) => {
    res.json({ settings: await getSettings(req.user.id) });
  });

  router.patch('/settings', requireAuth, async (req, res) => {
    const changes = parseBody(settingsSchema, req.body);
    res.json({ settings: await updateSettings(req.user.id, changes) });
  });

  router.get('/export.csv', requireAuth, async (req, res) => {
    const params = parseBody(searchQuerySchema, req.query);
    const csv = buildCsv(await exportExpenses(req.user.id, params));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="receiptvault.csv"');
    res.set('Cache-Control', 'private, no-store');
    res.send(csv);
  });

  router.delete('/me', requireAuth, authRateLimiter, async (req, res) => {
    const { password } = parseBody(deleteSchema, req.body);
    await deleteAccount(req.user.id, password, { storageClient });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
    res.status(204).end();
  });

  return router;
}
