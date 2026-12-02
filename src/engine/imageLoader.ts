import { ImageDimensions, ValidationResult } from '../types';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/** Maximum dimension (width or height) used for internal processing and high-res export */
export const MAX_PROCESSING_DIMENSION = 2048;
/** Minimum long-edge dimension so small uploaded images still render crisp binary glyphs */
export const MIN_OUTPUT_LONG_EDGE = 1440;

/**
 * Validates an uploaded image file against supported formats (JPG/PNG/WEBP, <= 15 MB).
 */
export function validateImageFile(file: File): ValidationResult {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  const lowerName = file.name.toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

  const hasValidMime = ALLOWED_MIME_TYPES.has(file.type);
  const hasValidExt = ALLOWED_EXTENSIONS.has(ext);

  if (!hasValidMime && !(file.type === '' && hasValidExt)) {
    return {
      valid: false,
      error: `Unsupported file format${file.type ? ` (${file.type})` : ''}. Please upload a JPG, PNG, or WEBP image.`,
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The selected file is empty.' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${sizeMb} MB) exceeds the 15 MB limit. Please choose a smaller image.`,
    };
  }

  return { valid: true };
}

/**
 * Computes scaled dimensions preserving aspect ratio within [minLongEdge, maxDimension].
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_PROCESSING_DIMENSION,
  minLongEdge: number = 0,
): ImageDimensions {
  if (width <= 0 || height <= 0) {
    throw new Error('Image dimensions must be positive.');
  }

  const longEdge = Math.max(width, height);
  let scale = 1;

  if (longEdge > maxDimension) {
    scale = maxDimension / longEdge;
  } else if (minLongEdge > 0 && longEdge < minLongEdge) {
    scale = minLongEdge / longEdge;
  }

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Loads an image Blob/File or object URL into an HTMLImageElement.
 */
export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image. The file may be corrupted.'));
    img.src = url;
  });
}

/**
 * Downscales oversized images before processing to keep browser memory bounded.
 */
export async function normalizeImageBlobForProcessing(
  file: Blob,
  maxDimension: number = MAX_PROCESSING_DIMENSION,
): Promise<{ blob: Blob; dimensions: ImageDimensions }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageFromUrl(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const target = computeTargetDimensions(srcW, srcH, maxDimension, 0);

    if (target.width === srcW && target.height === srcH) {
      return { blob: file, dimensions: { width: srcW, height: srcH } };
    }

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context.');
    }
    ctx.drawImage(img, 0, 0, target.width, target.height);

    const resizedBlob = await canvasToPngBlob(canvas);
    return { blob: resizedBlob, dimensions: target };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts a canvas element to a PNG Blob.
 */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to export canvas to PNG.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

/**
 * Formats byte count to a readable string (e.g., "2.4 MB").
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Builds a clean PNG or GIF filename from an original uploaded file name.
 */
export function buildExportFilename(
  originalName?: string,
  extension: 'png' | 'gif' = 'png',
): string {
  const defaultName = `binary-portrait.${extension}`;
  if (!originalName) return defaultName;
  const base = originalName
    .replace(/\.[^/.]+$/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base ? `${base}-binary-portrait.${extension}` : defaultName;
}
