import { BinaryArtworkData, DEFAULT_RENDER_SETTINGS } from '../types';
import { renderBinaryArtFromUrl } from './binaryRenderer';
import { detectFaceLandmarks } from './faceLandmarkDetector';
import { canvasToPngBlob, loadImageFromUrl } from './imageLoader';

const DEMO_SOURCE_PHOTO = '/GettyImages-619546914.jpg';
const DEMO_ARTWORK_MASK_SOURCE = '/images/ascii-portrait-demo.png';

let cachedDemoPromise: Promise<BinaryArtworkData> | null = null;

/**
 * Extracts a clean, gap-free foreground alpha mask from the existing demo artwork
 * (`public/images/ascii-portrait-demo.png`) and applies it to the original source
 * photograph (`public/GettyImages-619546914.jpg`) so the homepage demo runs through
 * the exact same `renderBinaryArtFromUrl` pipeline without requiring an external ONNX download.
 */
async function buildTransparentDemoSubjectUrl(): Promise<{
  transparentUrl: string;
  sourceImg: HTMLImageElement;
}> {
  const [sourceImg, maskSourceImg] = await Promise.all([
    loadImageFromUrl(DEMO_SOURCE_PHOTO),
    loadImageFromUrl(DEMO_ARTWORK_MASK_SOURCE),
  ]);

  const srcW = sourceImg.naturalWidth || sourceImg.width;
  const srcH = sourceImg.naturalHeight || sourceImg.height;
  const maskSrcW = maskSourceImg.naturalWidth || maskSourceImg.width;
  const maskSrcH = maskSourceImg.naturalHeight || maskSourceImg.height;

  // Match the centered portrait slice inside the 1920x786 demo artwork
  const cropW = Math.min(maskSrcW, Math.round(maskSrcH * (srcW / srcH)));
  const cropX = Math.max(0, Math.round((maskSrcW - cropW) * 0.5));

  // Sample on a coarse grid (~120 cols) and flood-fill exterior black to close glyph gaps
  const gridW = 120;
  const gridH = Math.max(1, Math.round(gridW * (srcH / srcW)));

  const coarseCanvas = document.createElement('canvas');
  coarseCanvas.width = gridW;
  coarseCanvas.height = gridH;
  const coarseCtx = coarseCanvas.getContext('2d', { willReadFrequently: true });
  if (!coarseCtx) {
    throw new Error('Could not create coarse mask context.');
  }
  coarseCtx.drawImage(
    maskSourceImg,
    cropX,
    0,
    cropW,
    maskSrcH,
    0,
    0,
    gridW,
    gridH,
  );
  const coarseData = coarseCtx.getImageData(0, 0, gridW, gridH).data;

  // 1 = ink/occupied cell, 0 = black/empty cell
  const occupied = new Uint8Array(gridW * gridH);
  for (let i = 0; i < gridW * gridH; i++) {
    const o = i * 4;
    if (coarseData[o] > 8 || coarseData[o + 1] > 8 || coarseData[o + 2] > 8) {
      occupied[i] = 1;
    }
  }

  // Dilate occupied by 1 cell so small gaps between adjacent ASCII glyphs seal cleanly
  const sealed = new Uint8Array(gridW * gridH);
  for (let y = 0; y < gridH; y++) {
    for (let x = 0; x < gridW; x++) {
      let hit = 0;
      for (let dy = -1; dy <= 1 && !hit; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= gridH) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= gridW) continue;
          if (occupied[ny * gridW + nx]) {
            hit = 1;
            break;
          }
        }
      }
      sealed[y * gridW + x] = hit;
    }
  }

  // Flood-fill background from outer image borders (top, left, right)
  const exterior = new Uint8Array(gridW * gridH);
  const queue = new Int32Array(gridW * gridH);
  let head = 0;
  let tail = 0;

  const enqueue = (idx: number) => {
    if (!sealed[idx] && !exterior[idx]) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < gridW; x++) {
    enqueue(x);
  }
  for (let y = 0; y < gridH; y++) {
    enqueue(y * gridW);
    enqueue(y * gridW + (gridW - 1));
  }

  while (head < tail) {
    const i = queue[head++];
    const x = i % gridW;
    const y = (i / gridW) | 0;
    if (x > 0) enqueue(i - 1);
    if (x < gridW - 1) enqueue(i + 1);
    if (y > 0) enqueue(i - gridW);
    if (y < gridH - 1) enqueue(i + gridW);
  }

  // Build soft alpha mask canvas and scale smoothly to source photo dimensions
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = gridW;
  alphaCanvas.height = gridH;
  const alphaCtx = alphaCanvas.getContext('2d');
  if (!alphaCtx) {
    throw new Error('Could not create alpha mask canvas.');
  }
  const alphaImg = alphaCtx.createImageData(gridW, gridH);
  for (let i = 0; i < gridW * gridH; i++) {
    const o = i * 4;
    const fg = exterior[i] ? 0 : 255;
    alphaImg.data[o] = 255;
    alphaImg.data[o + 1] = 255;
    alphaImg.data[o + 2] = 255;
    alphaImg.data[o + 3] = fg;
  }
  alphaCtx.putImageData(alphaImg, 0, 0);

  // Composite source photograph with smooth alpha silhouette
  const outCanvas = document.createElement('canvas');
  outCanvas.width = srcW;
  outCanvas.height = srcH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Could not create transparent demo composite.');
  }
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(alphaCanvas, 0, 0, srcW, srcH);
  outCtx.globalCompositeOperation = 'source-in';
  outCtx.drawImage(sourceImg, 0, 0, srcW, srcH);
  outCtx.globalCompositeOperation = 'source-over';

  const blob = await canvasToPngBlob(outCanvas);
  return {
    transparentUrl: URL.createObjectURL(blob),
    sourceImg,
  };
}

/**
 * Generates (and caches) the interactive `BinaryArtworkData` for the homepage demo
 * portrait using the exact same rendering, landmark detection, and segmentation
 * pipeline used for user-uploaded images.
 */
export function loadHomepageDemoArtwork(): Promise<BinaryArtworkData> {
  if (!cachedDemoPromise) {
    cachedDemoPromise = (async () => {
      const { transparentUrl, sourceImg } = await buildTransparentDemoSubjectUrl();
      try {
        const faceDetection = await detectFaceLandmarks(sourceImg);
        const result = await renderBinaryArtFromUrl(
          transparentUrl,
          DEFAULT_RENDER_SETTINGS,
          undefined,
          'ascii-portrait-demo.png',
          faceDetection,
        );
        return result.artwork;
      } finally {
        URL.revokeObjectURL(transparentUrl);
      }
    })().catch((err) => {
      cachedDemoPromise = null;
      throw err;
    });
  }
  return cachedDemoPromise;
}
