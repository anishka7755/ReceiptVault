import { ApiError } from './api.js';

const MB = 1024 * 1024;
const MAX_UPLOAD_BYTES = 10 * MB;
// Phone photos are shrunk before sending, so a larger original is fine.
const MAX_PHOTO_BYTES = 50 * MB;
const MAX_DIMENSION = 1600;
const COMPRESS_ABOVE_BYTES = 1.5 * MB;
const SENT_AS_IS = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const RECEIPT_ACCEPT = 'image/*,application/pdf,.pdf,.heic,.heif';

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

export const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
// Windows gives HEIC photos no type at all, so the name counts too
const isHeic = (file) => /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);

export function validateReceiptFile(file) {
  if (!file) return 'Choose a photo or a PDF.';
  if (!isPdf(file) && !isHeic(file) && !file.type.startsWith('image/')) {
    return 'That file type cannot be read. Choose a photo or a PDF.';
  }
  if (file.size > (isPdf(file) ? MAX_UPLOAD_BYTES : MAX_PHOTO_BYTES)) {
    return isPdf(file) ? 'The PDF must be 10 MB or smaller.' : 'The photo is too large.';
  }
  return null;
}

async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function toJpeg(img, file) {
  const { naturalWidth: w, naturalHeight: h } = img;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  // A see-through background would turn black in a JPEG
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) return null;
  const name = `${file.name.replace(/\.[^.]+$/, '') || 'receipt'}.jpg`;
  return new File([blob], name, { type: 'image/jpeg' });
}

/** Shrinks and converts photos so the server can read them. PDFs are sent unchanged. */
export async function prepareReceiptFile(file) {
  if (isPdf(file)) return file;
  const img = await decode(file);
  if (!img) {
    // This browser cannot open it. The server still reads HEIC and the usual types.
    if (isHeic(file) || SENT_AS_IS.has(file.type)) return checkSize(file);
    throw new ApiError(400, 'VALIDATION', 'That photo could not be opened. Try a JPG, PNG or PDF.');
  }
  const isSmall =
    Math.max(img.naturalWidth, img.naturalHeight) <= MAX_DIMENSION &&
    file.size <= COMPRESS_ABOVE_BYTES;
  if (isSmall && SENT_AS_IS.has(file.type)) return file;
  const jpeg = await toJpeg(img, file);
  if (!jpeg || (SENT_AS_IS.has(file.type) && jpeg.size >= file.size)) return checkSize(file);
  return jpeg;
}

function checkSize(file) {
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  throw new ApiError(400, 'VALIDATION', 'The photo must be 10 MB or smaller.');
}
