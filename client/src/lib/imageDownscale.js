const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_DIMENSION = 1600;
const DOWNSCALE_THRESHOLD_BYTES = 1.5 * 1024 * 1024;

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateReceiptFile(file) {
  if (!file) return 'Please choose an image file.';
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Only JPG, PNG, and WebP images are supported.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Image must be 10 MB or smaller.';
  }
  return null;
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function downscaleReceiptImage(file) {
  try {
    const img = await loadImageElement(file);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) {
      return { file, downscaled: false };
    }

    const longest = Math.max(w, h);
    const needsResize = longest > MAX_DIMENSION;
    const needsCompress = file.size > DOWNSCALE_THRESHOLD_BYTES;

    if (!needsResize && !needsCompress) {
      return { file, downscaled: false };
    }

    const scale = needsResize ? MAX_DIMENSION / longest : 1;
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, downscaled: false };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outputType = file.type === 'image/png' && !needsCompress ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outputType, outputType === 'image/jpeg' ? 0.85 : undefined),
    );
    if (!blob || blob.size >= file.size) {
      return { file, downscaled: false };
    }

    const ext = outputType === 'image/png' ? '.png' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'receipt';
    const outFile = new File([blob], `${baseName}${ext}`, {
      type: outputType,
      lastModified: Date.now(),
    });
    return { file: outFile, downscaled: true };
  } catch {
    return { file, downscaled: false };
  }
}
