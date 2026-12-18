import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import { AppError } from './errors.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);
const TYPE_MESSAGE = 'Choose a photo (JPG, PNG, WebP, HEIC) or a PDF.';
const SIZE_MESSAGE = 'The file must be 10 MB or smaller.';

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
});

export function uploadImage(req, res, next) {
  memoryUpload.single('image')(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(413, 'FILE_TOO_LARGE', SIZE_MESSAGE, {
              image: SIZE_MESSAGE,
            }),
          );
        }
        return next(
          new AppError(400, 'VALIDATION', 'Invalid image upload.', {
            image: err.message,
          }),
        );
      }
      return next(err);
    }

    if (!req.file || !req.file.buffer) {
      return next(
        new AppError(400, 'VALIDATION', 'Please attach a receipt image.', {
          image: 'Please attach a receipt image.',
        }),
      );
    }

    try {
      const detected = await fileTypeFromBuffer(req.file.buffer);
      if (!detected || !ALLOWED_MIME_TYPES.has(detected.mime)) {
        return next(
          new AppError(415, 'BAD_FILE_TYPE', TYPE_MESSAGE, {
            image: TYPE_MESSAGE,
          }),
        );
      }

      const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      req.uploadedImage = {
        buffer: req.file.buffer,
        mimeType: detected.mime,
        ext: detected.ext,
        size: req.file.buffer.length,
        sha256,
      };
      return next();
    } catch (detectErr) {
      return next(detectErr);
    }
  });
}

const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // a little over 2 minutes
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
}).single('audio');

/** A WAV voice note, kept in memory only and never stored. */
export function uploadAudio(req, res, next) {
  audioUpload(req, res, async (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(new AppError(413, 'FILE_TOO_LARGE', 'Keep voice notes under 2 minutes.'));
    }
    if (err || !req.file) {
      return next(new AppError(400, 'VALIDATION', 'Please record a voice note.'));
    }
    const type = await fileTypeFromBuffer(req.file.buffer).catch(() => null);
    if (type?.ext !== 'wav') {
      return next(new AppError(415, 'BAD_FILE_TYPE', 'That recording could not be read.'));
    }
    req.audio = req.file.buffer;
    return next();
  });
}
