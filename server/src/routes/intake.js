import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errors.js';
import { intakeRateLimiter } from '../middleware/rateLimit.js';
import { uploadAudio, uploadImage } from '../middleware/upload.js';
import { parseBody } from '../middleware/validate.js';
import { MAX_NOTE_CHARS } from '../rules/note.js';
import { hasSpeech } from '../rules/speech.js';
import { processImageIntake, processTextIntake } from '../services/intakeService.js';

const NOTE_TOO_LONG = `Please keep it under ${MAX_NOTE_CHARS} characters.`;

const textSchema = z.object({
  note: z
    .string({ required_error: 'Please enter an expense note.' })
    .trim()
    .min(1, 'Please enter an expense note.')
    .max(MAX_NOTE_CHARS, NOTE_TOO_LONG),
});

const voiceSchema = z.object({
  transcript: z
    .string({ required_error: 'Please provide a voice transcript.' })
    .trim()
    .min(1, 'Please provide a voice transcript.')
    .max(MAX_NOTE_CHARS, NOTE_TOO_LONG),
});

export function createIntakeRouter({ llmClient, storageClient, disableRateLimit = false }) {
  const router = Router();
  router.use(requireAuth);
  if (!disableRateLimit) {
    router.use(intakeRateLimiter);
  }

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

  // Only turns speech into text. The user checks the text before it is sent as an expense.
  router.post('/transcribe', uploadAudio, async (req, res) => {
    if (!hasSpeech(req.audio)) {
      res.status(200).json({ transcript: '' });
      return;
    }
    const transcript = await llmClient.transcribe(req.audio);
    if (transcript === null) {
      throw new AppError(503, 'AI_UNAVAILABLE', 'Voice is busy right now. Try again, or type instead.');
    }
    res.status(200).json({ transcript: transcript.slice(0, MAX_NOTE_CHARS) });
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

  router.post('/image', uploadImage, async (req, res, next) => {
    try {
      let note = null;
      if (req.body?.note !== undefined && req.body?.note !== null) {
        const trimmed = String(req.body.note).replaceAll('\u0000', '').trim();
        if (trimmed.length > MAX_NOTE_CHARS) {
          throw new AppError(400, 'VALIDATION', NOTE_TOO_LONG, {
            note: NOTE_TOO_LONG,
          });
        }
        note = trimmed.length > 0 ? trimmed : null;
      }

      const reply = await processImageIntake({
        userId: req.user.id,
        image: req.uploadedImage,
        note,
        llmClient,
        storageClient,
      });
      res.status(200).json(reply);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
