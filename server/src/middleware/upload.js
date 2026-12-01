import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import { AppError } from './errors.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
            new AppError(413, 'FILE_TOO_LARGE', 'Image must be 10 MB or smaller.', {
              image: 'Image must be 10 MB or smaller.',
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
          new AppError(415, 'BAD_FILE_TYPE', 'Only JPG, PNG, and WebP images are supported.', {
            image: 'Only JPG, PNG, and WebP images are supported.',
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
