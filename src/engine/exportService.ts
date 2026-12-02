import { BinaryArtworkData } from '../types';
import { AnimatedBinaryCanvasRenderer } from './canvasRenderer';
import {
  AnimatedGifEncoder,
  buildMedianCutPalette,
  quantizeFramePixels,
} from './gifEncoder';
import {
  buildExportFilename,
  canvasToPngBlob,
  computeTargetDimensions,
} from './imageLoader';

const MAX_GIF_LONG_EDGE = 720;
const GIF_FRAME_DELAY_MS = 80; // 12.5 fps for smooth motion & balanced file size
const GIF_REVEAL_HOLD_SECONDS = 4.64; // captures intro zoom, reveal scramble, blink, breathing & sway
const GIF_LOOP_FADE_FRAMES = 6; // smooth dissolve back to #000000 for seamless looping

export interface GifExportOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

/**
 * Triggers a file download for a Blob.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Triggers a PNG download for a Blob.
 */
export function downloadBlobAsPng(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}

/**
 * Exports the current live frame of a canvas element as a high-resolution PNG.
 */
export async function exportCanvasFramePng(
  canvas: HTMLCanvasElement,
  originalFilename?: string,
): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  downloadBlob(blob, buildExportFilename(originalFilename, 'png'));
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Generates a smoothly looping animated GIF using the exact `AnimatedBinaryCanvasRenderer`
 * opening reveal, camera pull-back, blinking, hair sway, breathing, and shimmer effects,
 * then triggers download.
 */
export async function exportArtworkGif(
  artwork: BinaryArtworkData,
  options?: GifExportOptions,
): Promise<Blob> {
  const { onProgress, signal } = options ?? {};

  const dims = computeTargetDimensions(
    artwork.width,
    artwork.height,
    MAX_GIF_LONG_EDGE,
    0,
  );
  // Ensure even dimensions for clean GIF encoding
  const width = Math.max(2, dims.width - (dims.width % 2));
  const height = Math.max(2, dims.height - (dims.height % 2));

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;

  const ctx = offscreen.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to initialize canvas context for GIF export.');
  }

  const renderer = new AnimatedBinaryCanvasRenderer(
    offscreen,
    artwork,
    {
      animated: true,
      cursorEffects: false,
      revealAnimation: true,
      magnificationRadius: 0,
      magnificationMaxScale: 1,
      prefersReducedMotion: false,
      fitMode: 'viewport',
      autoStart: false,
      fixedDpr: 1,
    },
    { width, height },
  );

  try {
    onProgress?.(2);
    await yieldToBrowser();
    if (signal?.aborted) {
      throw new DOMException('GIF export cancelled', 'AbortError');
    }

    // Build Global Color Table from fully revealed frame so all face/hair/clothing tones are preserved
    renderer.renderAtTime(3.4, GIF_FRAME_DELAY_MS / 1000, 1, true);
    const refData = ctx.getImageData(0, 0, width, height).data;
    const palette = buildMedianCutPalette(refData);

    const encoder = new AnimatedGifEncoder(width, height, palette);
    const dt = GIF_FRAME_DELAY_MS / 1000;
    const mainFrameCount = Math.round(GIF_REVEAL_HOLD_SECONDS / dt);
    const totalFrames = mainFrameCount + GIF_LOOP_FADE_FRAMES;
    const indicesBuffer = new Uint8Array(width * height);

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new DOMException('GIF export cancelled', 'AbortError');
      }

      const t = f * dt;
      renderer.renderAtTime(t, dt, 1, true);

      // Seamless loop tail: gently fade final frames to #000000 so loop back to t=0 is smooth
      if (f >= mainFrameCount) {
        const fadeStep = (f - mainFrameCount + 1) / GIF_LOOP_FADE_FRAMES;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `rgba(0, 0, 0, ${(fadeStep * 0.92).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      const rgba = ctx.getImageData(0, 0, width, height).data;
      quantizeFramePixels(rgba, palette, indicesBuffer);
      encoder.addFrame(indicesBuffer, GIF_FRAME_DELAY_MS);

      const percent = Math.min(98, Math.max(4, Math.round(((f + 1) / totalFrames) * 95) + 3));
      onProgress?.(percent);

      await yieldToBrowser();
    }

    const gifBytes = encoder.finish();
    const gifBuffer = gifBytes.buffer.slice(
      gifBytes.byteOffset,
      gifBytes.byteOffset + gifBytes.byteLength,
    ) as ArrayBuffer;
    const gifBlob = new Blob([gifBuffer], { type: 'image/gif' });
    onProgress?.(100);
    downloadBlob(gifBlob, buildExportFilename(artwork.sourceFilename, 'gif'));
    return gifBlob;
  } finally {
    renderer.destroy();
  }
}
