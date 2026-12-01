import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { intakeRateLimiter } from '../middleware/rateLimit.js';
import { parseBody } from '../middleware/validate.js';
import { processTextIntake } from '../services/intakeService.js';

const textSchema = z.object({
  note: z
    .string({ required_error: 'Please enter an expense note.' })
    .trim()
    .min(1, 'Please enter an expense note.')
    .max(500, 'Note must be 500 characters or fewer.'),
});

const voiceSchema = z.object({
  transcript: z
    .string({ required_error: 'Please provide a voice transcript.' })
    .trim()
    .min(1, 'Please provide a voice transcript.')
    .max(500, 'Transcript must be 500 characters or fewer.'),
});

export function createIntakeRouter({ llmClient }) {
  const router = Router();
  router.use(requireAuth);
  router.use(intakeRateLimiter);

  router.post('/text', async (req, res, next) => {
    try {
      const { note } = parseBody(textSchema, req.body);
      const reply = await processTextIntake({
        userId: req.user.id,
        note,
        source: 'text',
        llmClient,
      });
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  router.post('/voice', async (req, res, next) => {
    try {
      const { transcript } = parseBody(voiceSchema, req.body);
      const reply = await processTextIntake({
        userId: req.user.id,
        note: transcript,
        source: 'voice',
        llmClient,
      });
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
