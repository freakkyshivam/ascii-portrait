import { removeBackground, Config } from '@imgly/background-removal';
import { loadImageFromUrl, normalizeImageBlobForProcessing } from './imageLoader';

export interface BackgroundRemovalCallbacks {
  onProgress?: (message: string, percent: number | null) => void;
}

export interface BackgroundRemovalResult {
  blob: Blob;
  /** Ratio [0..1] of non-transparent pixels remaining after segmentation */
  foregroundRatio: number;
}

function formatProgressLabel(key: string): string {
  if (key.startsWith('fetch:')) {
    return 'Downloading background-removal model...';
  }
  if (key.startsWith('compute:inference')) {
    return 'Isolating foreground subject...';
  }
  if (key.startsWith('compute:')) {
    return 'Preparing transparent mask...';
  }
  return 'Removing background...';
}

/**
 * Measures the ratio of non-transparent pixels in a PNG blob using a small thumbnail canvas.
 */
export async function measureForegroundCoverage(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImageFromUrl(url);
    const sampleSize = 128;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 1;

    ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
    const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);
    let opaque = 0;
    const total = sampleSize * sampleSize;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 12) opaque++;
    }
    return opaque / total;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Removes the background from a user-uploaded photograph completely client-side
 * using @imgly/background-removal and returns a transparent PNG Blob plus coverage ratio.
 */
export async function removeImageBackground(
  file: File,
  callbacks?: BackgroundRemovalCallbacks,
): Promise<BackgroundRemovalResult> {
  callbacks?.onProgress?.('Preparing image...', 5);

  const { blob: normalizedInput } = await normalizeImageBlobForProcessing(file);

  const config: Config = {
    model: 'isnet_fp16',
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      const percent =
        total > 0 ? Math.min(99, Math.max(5, Math.round((current / total) * 100))) : null;
      callbacks?.onProgress?.(formatProgressLabel(key), percent);
    },
  };

  try {
    const resultBlob = await removeBackground(normalizedInput, config);
    if (!resultBlob || resultBlob.size === 0) {
      throw new Error('Background removal produced an empty image.');
    }
    const foregroundRatio = await measureForegroundCoverage(resultBlob);
    return { blob: resultBlob, foregroundRatio };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unknown error';
    throw new Error(
      `Background removal failed (${detail}). You can also use "Keep Full Image" for landscapes or scenes.`,
    );
  }
}
