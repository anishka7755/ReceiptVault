import { v2 as cloudinary } from 'cloudinary';
import { AppError } from '../middleware/errors.js';

function ensureConfigured() {
  if (process.env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
    return true;
  }
  if (
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    return true;
  }
  return false;
}

// Cloudinary needs the resource type on every call, so a PDF is marked in its id.
const PDF_SUFFIX = '-pdf';
const resourceTypeOf = (publicId) => (publicId.endsWith(PDF_SUFFIX) ? 'raw' : 'image');

function signedUrl(publicId) {
  if (resourceTypeOf(publicId) === 'raw') {
    // Free accounts block PDFs on the public CDN. A signed API download is not affected.
    return cloudinary.utils.private_download_url(publicId, '', {
      type: 'authenticated',
      resource_type: 'raw',
      expires_at: Math.floor(Date.now() / 1000) + 60,
    });
  }
  return cloudinary.url(publicId, {
    type: 'authenticated',
    resource_type: 'image',
    sign_url: true,
    secure: true,
  });
}

export function createStorageClient() {
  return {
    async upload({ buffer, mimeType, sha256, userId }) {
      if (!ensureConfigured()) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Image storage is not configured.');
      }

      const suffix = mimeType === 'application/pdf' ? PDF_SUFFIX : '';
      const publicId = `receiptvault/${userId}/${Date.now()}-${sha256.slice(0, 12)}${suffix}`;
      // Phone photos (HEIC) are stored as JPG, because most browsers cannot show HEIC
      const isPhonePhoto = mimeType === 'image/heic' || mimeType === 'image/heif';

      return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            public_id: publicId,
            type: 'authenticated',
            resource_type: resourceTypeOf(publicId),
            overwrite: false,
            ...(isPhonePhoto && { format: 'jpg' }),
          },
          (err, result) => {
            if (err) console.warn(`Storage: upload failed (${err.http_code ?? 'network'})`);
            if (err || !result?.secure_url || !result?.public_id) {
              return reject(
                new AppError(502, 'UPLOAD_FAILED', 'Could not upload receipt image. Please try again.'),
              );
            }
            return resolve({
              proofUrl: result.secure_url,
              proofPublicId: result.public_id,
            });
          },
        );

        stream.end(buffer);
      });
    },

    async fetchBytes({ proofPublicId }) {
      if (!ensureConfigured()) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Image storage is not configured.');
      }

      const response = await fetch(signedUrl(proofPublicId));
      if (!response.ok) {
        if (response.status === 404) {
          throw new AppError(404, 'NOT_FOUND', 'Receipt proof not found.');
        }
        throw new AppError(502, 'UPLOAD_FAILED', 'Could not load receipt image.');
      }

      const arrayBuffer = await response.arrayBuffer();
      const mimeType =
        resourceTypeOf(proofPublicId) === 'raw'
          ? 'application/pdf'
          : response.headers.get('content-type') || 'image/jpeg';
      return {
        buffer: Buffer.from(arrayBuffer),
        mimeType,
      };
    },

    async destroy(proofPublicId) {
      if (!proofPublicId) return { result: 'skipped' };
      if (!ensureConfigured()) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Image storage is not configured.');
      }

      const result = await cloudinary.uploader.destroy(proofPublicId, {
        type: 'authenticated',
        resource_type: resourceTypeOf(proofPublicId),
        invalidate: true,
      });
      if (result?.result !== 'ok' && result?.result !== 'not found') {
        throw new AppError(502, 'UPLOAD_FAILED', 'Could not delete receipt image.');
      }
      return result;
    },
  };
}
