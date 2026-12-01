import crypto from 'node:crypto';
import { AppError } from '../middleware/errors.js';

export function createFakeStorage({
  failUpload = false,
  failFetch = false,
  failDelete = false,
} = {}) {
  const store = new Map();
  let counter = 0;

  const calls = {
    upload: 0,
    fetchBytes: 0,
    destroy: 0,
    destroyedIds: [],
  };

  return {
    store,
    calls,

    async upload({ buffer, mimeType, sha256 }) {
      calls.upload += 1;
      if (failUpload) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Could not upload receipt image. Please try again.');
      }
      counter += 1;
      const nonce = crypto.randomUUID().slice(0, 8);
      const proofPublicId = `fake/proofs/${counter}-${nonce}-${sha256.slice(0, 12)}`;
      const proofUrl = `fake://proofs/${proofPublicId}`;
      store.set(proofPublicId, {
        buffer: Buffer.from(buffer),
        mimeType,
      });
      return { proofUrl, proofPublicId };
    },

    async fetchBytes({ proofPublicId }) {
      calls.fetchBytes += 1;
      if (failFetch) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Could not load receipt image.');
      }
      const entry = store.get(proofPublicId);
      if (!entry) {
        throw new AppError(404, 'NOT_FOUND', 'Receipt proof not found.');
      }
      return {
        buffer: Buffer.from(entry.buffer),
        mimeType: entry.mimeType,
      };
    },

    async destroy(proofPublicId) {
      calls.destroy += 1;
      calls.destroyedIds.push(proofPublicId);
      if (failDelete) {
        throw new AppError(502, 'UPLOAD_FAILED', 'Could not delete receipt image.');
      }
      store.delete(proofPublicId);
      return { result: 'ok' };
    },
  };
}
