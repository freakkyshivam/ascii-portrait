import {
  BinaryArtworkData,
  EyeCellBinding,
  FaceDetectionResult,
  ImageDimensions,
  RenderSettings,
} from '../types';
import {
  DEFAULT_ASCII_RAMP,
  sanitizeAsciiRamp,
  selectAsciiCharCode,
} from './asciiRamp';
import { analyzeImageGrid } from './imageAnalyzer';
import {
  MIN_OUTPUT_LONG_EDGE,
  MAX_PROCESSING_DIMENSION,
  computeTargetDimensions,
  loadImageFromUrl,
} from './imageLoader';
import { segmentSubjectRegions } from './subjectSegmentation';

export interface BinaryGridMetrics {
  fontSize: number;
  stepX: number;
  stepY: number;
  cols: number;
  rows: number;
}

export interface SampledCell {
  r: number;
  g: number;
  b: number;
  /** Normalized alpha from 0 to 1 */
  alpha: number;
}

export interface BinaryRenderResult {
  canvas: HTMLCanvasElement;
  artwork: BinaryArtworkData;
  dimensions: ImageDimensions;
  characterCount: number;
  renderTimeMs: number;
}

const ALPHA_CUTOFF = 0.04;
export const BINARY_FONT_FAMILY =
  '"JetBrains Mono", "Fira Code", "Cascadia Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace';

/**
 * Deterministic 2D spatial hash selecting '0' or '1' (kept as helper/test utility).
 */
export function pickBinaryChar(col: number, row: number): '0' | '1' {
  let h =
    Math.imul(col ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(row ^ 0xc2b2ae35, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h & 1) === 0 ? '0' : '1';
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function computeLuminance(rn: number, gn: number, bn: number): number {
  return 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
}

/**
 * Applies gamma correction, soft-knee brightness lift, and S-curve contrast
 * to a normalized luminance value [0..1].
 */
export function applyToneCurve(
  luma: number,
  brightness: number,
  contrast: number,
  gamma: number,
): number {
  const clampedL = clamp01(luma);
  if (clampedL <= 0) return 0;

  const safeGamma = Math.max(0.35, Math.min(2.0, gamma));
  let v = Math.pow(clampedL, safeGamma);

  const bNorm = Math.max(-0.8, Math.min(0.8, brightness / 100));
  if (bNorm > 0) {
    v = 1 - Math.pow(1 - v, 1 + bNorm * 1.05);
  } else if (bNorm < 0) {
    v = Math.pow(v, 1 + Math.abs(bNorm) * 1.05);
  }

  const cNorm = Math.max(-0.9, Math.min(0.9, contrast / 50));
  const k = 1 + cNorm * 0.65;
  if (v <= 0.5) {
    v = 0.5 * Math.pow(2 * v, k);
  } else {
    v = 1 - 0.5 * Math.pow(2 * (1 - v), k);
  }

  return clamp01(v);
}

/**
 * Enhances an RGB colour using luminance-preserving tone mapping, soft highlight
 * gamut compression (preserving skin tones), and subtle vibrance retention.
 */
export function enhanceColor(
  r: number,
  g: number,
  b: number,
  brightness: number,
  contrast: number,
  gamma: number,
): { r: number; g: number; b: number } {
  const rn = clamp01(r / 255);
  const gn = clamp01(g / 255);
  const bn = clamp01(b / 255);

  const srcLuma = computeLuminance(rn, gn, bn);

  if (srcLuma <= 0.0005) {
    const floorLift = brightness > 0 ? Math.min(0.08, (brightness / 50) * 0.03) : 0;
    const byte = Math.round(floorLift * 255);
    return { r: byte, g: byte, b: byte };
  }

  const targetLuma = applyToneCurve(srcLuma, brightness, contrast, gamma);
  const ratio = targetLuma / srcLuma;

  let rScaled = rn * ratio;
  let gScaled = gn * ratio;
  let bScaled = bn * ratio;

  const vibrance = 1.1;
  rScaled = targetLuma + (rScaled - targetLuma) * vibrance;
  gScaled = targetLuma + (gScaled - targetLuma) * vibrance;
  bScaled = targetLuma + (bScaled - targetLuma) * vibrance;

  const maxCh = Math.max(rScaled, gScaled, bScaled);
  if (maxCh > 1 && maxCh > targetLuma) {
    const compress = (1 - targetLuma) / (maxCh - targetLuma);
    rScaled = targetLuma + (rScaled - targetLuma) * compress;
    gScaled = targetLuma + (gScaled - targetLuma) * compress;
    bScaled = targetLuma + (bScaled - targetLuma) * compress;
  }

  return {
    r: Math.round(clamp01(rScaled) * 255),
    g: Math.round(clamp01(gScaled) * 255),
    b: Math.round(clamp01(bScaled) * 255),
  };
}

/**
 * Computes typography and grid spacing metrics so monospace ASCII characters
 * stay tightly packed without excessive gaps or overlapping.
 */
export function computeGridMetrics(
  outputWidth: number,
  outputHeight: number,
  characterSize: number,
  characterSpacing: number,
): BinaryGridMetrics {
  const fontSize = Math.max(8, Math.min(32, Math.round(characterSize)));
  const spacing = Math.max(0.85, Math.min(1.8, characterSpacing));

  const stepX = Math.max(4, fontSize * 0.68 * spacing);
  const stepY = Math.max(5, fontSize * 0.86 * spacing);

  const cols = Math.max(1, Math.floor(outputWidth / stepX));
  const rows = Math.max(1, Math.floor(outputHeight / stepY));

  return { fontSize, stepX, stepY, cols, rows };
}

/**
 * Area-samples RGB and alpha from RGBA image data over a cell rectangle
 * using alpha-weighted averaging to eliminate edge halos.
 */
export function sampleCellColor(
  data: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): SampledCell {
  const startX = Math.max(0, Math.min(imgWidth - 1, Math.floor(x0)));
  const startY = Math.max(0, Math.min(imgHeight - 1, Math.floor(y0)));
  const endX = Math.max(startX + 1, Math.min(imgWidth, Math.ceil(x1)));
  const endY = Math.max(startY + 1, Math.min(imgHeight, Math.ceil(y1)));

  let rWeighted = 0;
  let gWeighted = 0;
  let bWeighted = 0;
  let alphaSum = 0;
  let count = 0;

  for (let y = startY; y < endY; y++) {
    const rowOffset = y * imgWidth;
    for (let x = startX; x < endX; x++) {
      const idx = (rowOffset + x) * 4;
      const a = data[idx + 3];
      if (a > 0) {
        rWeighted += data[idx] * a;
        gWeighted += data[idx + 1] * a;
        bWeighted += data[idx + 2] * a;
        alphaSum += a;
      }
      count++;
    }
  }

  if (count === 0 || alphaSum === 0) {
    return { r: 0, g: 0, b: 0, alpha: 0 };
  }

  return {
    r: Math.round(rWeighted / alphaSum),
    g: Math.round(gWeighted / alphaSum),
    b: Math.round(bWeighted / alphaSum),
    alpha: alphaSum / (count * 255),
  };
}

/**
 * Adaptive 3x3 local contrast boost over cell luminances to sharpen eyes,
 * eyebrows, nose, lips, hair boundaries, and clothing folds, returning
 * signed local contrast deltas for ASCII glyph selection.
 */
export function applyLocalDetailBoost(
  rBuf: Float32Array,
  gBuf: Float32Array,
  bBuf: Float32Array,
  aBuf: Float32Array,
  cols: number,
  rows: number,
  strength: number = 0.45,
): Float32Array {
  const total = cols * rows;
  const lumas = new Float32Array(total);
  const localDeltas = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    if (aBuf[i] >= ALPHA_CUTOFF) {
      lumas[i] = computeLuminance(rBuf[i] / 255, gBuf[i] / 255, bBuf[i] / 255);
    }
  }

  for (let row = 0; row < rows; row++) {
    const rowBase = row * cols;
    for (let col = 0; col < cols; col++) {
      const idx = rowBase + col;
      if (aBuf[idx] < ALPHA_CUTOFF) continue;

      let neighborSum = 0;
      let neighborCount = 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = row + dy;
        if (ny < 0 || ny >= rows) continue;
        const nRowBase = ny * cols;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = col + dx;
          if (nx < 0 || nx >= cols) continue;
          const nIdx = nRowBase + nx;
          if (aBuf[nIdx] >= ALPHA_CUTOFF) {
            neighborSum += lumas[nIdx];
            neighborCount++;
          }
        }
      }

      if (neighborCount === 0) continue;

      const centerL = lumas[idx];
      const avgL = neighborSum / neighborCount;
      const rawDiff = centerL - avgL;
      localDeltas[idx] = Math.max(-0.35, Math.min(0.35, rawDiff));

      const delta = Math.max(-0.18, Math.min(0.18, rawDiff * strength));
      if (Math.abs(delta) < 0.002 || centerL <= 0.001) continue;

      const targetL = clamp01(centerL + delta);
      const scale = targetL / centerL;

      rBuf[idx] = Math.min(255, rBuf[idx] * scale);
      gBuf[idx] = Math.min(255, gBuf[idx] * scale);
      bBuf[idx] = Math.min(255, bBuf[idx] * scale);
    }
  }

  return localDeltas;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function createArtworkId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `artwork-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatCharFillStyle(
  r: number,
  g: number,
  b: number,
  alphaByte: number,
): string {
  if (alphaByte >= 252) {
    return `rgb(${r},${g},${b})`;
  }
  return `rgba(${r},${g},${b},${(alphaByte / 255).toFixed(2)})`;
}

/**
 * Draws the full unscaled BinaryArtworkData onto a 2D canvas with a solid black background.
 */
export function drawBinaryArtworkToCanvas(
  artwork: BinaryArtworkData,
  canvas: HTMLCanvasElement,
): void {
  canvas.width = artwork.width;
  canvas.height = artwork.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Unable to initialize canvas context.');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, artwork.width, artwork.height);
  ctx.font = `700 ${artwork.fontSize}px ${BINARY_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const { count, xs, ys, chars, colors } = artwork;
  for (let i = 0; i < count; i++) {
    const colorOffset = i * 4;
    ctx.fillStyle = formatCharFillStyle(
      colors[colorOffset],
      colors[colorOffset + 1],
      colors[colorOffset + 2],
      colors[colorOffset + 3],
    );
    ctx.fillText(String.fromCharCode(chars[i]), xs[i], ys[i]);
  }
}

/**
 * Renders a subject image into structured colourful ASCII character data
 * enriched with automatic image analysis, face landmarks (if present), and region masks.
 */
export async function renderBinaryArtFromUrl(
  subjectImageUrl: string,
  settings: RenderSettings,
  signal?: AbortSignal,
  sourceFilename?: string,
  faceDetection?: FaceDetectionResult | null,
): Promise<BinaryRenderResult> {
  const startTime = performance.now();
  const img = await loadImageFromUrl(subjectImageUrl);

  if (signal?.aborted) {
    throw new DOMException('Render aborted', 'AbortError');
  }

  const safeRamp = sanitizeAsciiRamp(settings.asciiRamp || DEFAULT_ASCII_RAMP);

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const outputDims = computeTargetDimensions(
    srcW,
    srcH,
    MAX_PROCESSING_DIMENSION,
    MIN_OUTPUT_LONG_EDGE,
  );

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = srcW;
  sampleCanvas.height = srcH;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) {
    throw new Error('Unable to initialize sampling canvas context.');
  }
  sampleCtx.drawImage(img, 0, 0, srcW, srcH);
  const { data } = sampleCtx.getImageData(0, 0, srcW, srcH);

  const metrics = computeGridMetrics(
    outputDims.width,
    outputDims.height,
    settings.characterSize,
    settings.characterSpacing,
  );

  const totalCells = metrics.cols * metrics.rows;
  const rawR = new Float32Array(totalCells);
  const rawG = new Float32Array(totalCells);
  const rawB = new Float32Array(totalCells);
  const rawA = new Float32Array(totalCells);

  const gridWidth = metrics.cols * metrics.stepX;
  const gridHeight = metrics.rows * metrics.stepY;
  const offsetX = (outputDims.width - gridWidth) * 0.5;
  const offsetY = (outputDims.height - gridHeight) * 0.5;

  const scaleX = srcW / outputDims.width;
  const scaleY = srcH / outputDims.height;
  let lastYield = performance.now();

  for (let row = 0; row < metrics.rows; row++) {
    if (signal?.aborted) {
      throw new DOMException('Render aborted', 'AbortError');
    }

    const outY = offsetY + row * metrics.stepY;
    const srcY0 = outY * scaleY;
    const srcY1 = (outY + metrics.stepY) * scaleY;
    const rowBase = row * metrics.cols;

    for (let col = 0; col < metrics.cols; col++) {
      const outX = offsetX + col * metrics.stepX;
      const srcX0 = outX * scaleX;
      const srcX1 = (outX + metrics.stepX) * scaleX;

      const sampled = sampleCellColor(data, srcW, srcH, srcX0, srcY0, srcX1, srcY1);
      const cellIdx = rowBase + col;
      rawR[cellIdx] = sampled.r;
      rawG[cellIdx] = sampled.g;
      rawB[cellIdx] = sampled.b;
      rawA[cellIdx] = sampled.alpha;
    }

    if (row % 25 === 24 && performance.now() - lastYield > 16) {
      await yieldToMain();
      lastYield = performance.now();
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Render aborted', 'AbortError');
  }

  const primaryFace = faceDetection?.detected ? faceDetection.faces[0] : null;
  const gridAnalysis = analyzeImageGrid(
    rawR,
    rawG,
    rawB,
    rawA,
    metrics.cols,
    metrics.rows,
    outputDims,
    primaryFace,
  );

  // Enhance local contrast and capture signed edge deltas for ASCII density selection
  const localDeltas = applyLocalDetailBoost(
    rawR,
    rawG,
    rawB,
    rawA,
    metrics.cols,
    metrics.rows,
    0.45,
  );

  const segmentation = segmentSubjectRegions(
    rawR,
    rawG,
    rawB,
    rawA,
    gridAnalysis.rawLum,
    gridAnalysis.edgeEnergy,
    metrics.cols,
    metrics.rows,
    gridAnalysis.summary,
    primaryFace,
    (col, row) => {
      const idx = row * metrics.cols + col;
      return selectAsciiCharCode(
        gridAnalysis.rawLum[idx] || 0.35,
        localDeltas[idx] || 0,
        safeRamp,
        col,
        row,
      );
    },
  );

  // Tone-map eyelid sample colours & ASCII char so blinking matches surrounding skin
  const toneMappedLidByEye = new Map<number, { color: string; charCode: number }>();
  if (segmentation.eyeBindingByCell.size > 0) {
    for (const binding of segmentation.eyeBindingByCell.values()) {
      if (toneMappedLidByEye.has(binding.eyeIndex)) continue;
      const eyeMeta = segmentation.summary.eyeCenters[binding.eyeIndex];
      if (!eyeMeta) continue;
      const lidRow = Math.max(
        0,
        Math.min(metrics.rows - 1, Math.round(eyeMeta.cy - eyeMeta.ry - 1.5)),
      );
      const lidCol = Math.max(0, Math.min(metrics.cols - 1, Math.round(eyeMeta.cx)));
      const lidCellIdx = lidRow * metrics.cols + lidCol;
      if (rawA[lidCellIdx] >= ALPHA_CUTOFF) {
        const enhLid = enhanceColor(
          rawR[lidCellIdx],
          rawG[lidCellIdx],
          rawB[lidCellIdx],
          settings.brightness,
          settings.contrast,
          settings.gamma,
        );
        const lidLuma = computeLuminance(
          enhLid.r / 255,
          enhLid.g / 255,
          enhLid.b / 255,
        );
        toneMappedLidByEye.set(binding.eyeIndex, {
          color: `rgb(${enhLid.r},${enhLid.g},${enhLid.b})`,
          charCode: selectAsciiCharCode(
            lidLuma,
            localDeltas[lidCellIdx] || 0,
            safeRamp,
            lidCol,
            lidRow,
          ),
        });
      }
    }
  }

  const xsBuf = new Float32Array(totalCells);
  const ysBuf = new Float32Array(totalCells);
  const charColsBuf = new Uint16Array(totalCells);
  const charRowsBuf = new Uint16Array(totalCells);
  const charsBuf = new Uint8Array(totalCells);
  const colorsBuf = new Uint8ClampedArray(totalCells * 4);
  const luminancesBuf = new Float32Array(totalCells);
  const fadesBuf = new Float32Array(totalCells);
  const delaysBuf = new Float32Array(totalCells);
  const seedsBuf = new Float32Array(totalCells);
  const hairWeightsBuf = new Float32Array(totalCells);
  const strandPhasesBuf = new Float32Array(totalCells);
  const strandSpeedsBuf = new Float32Array(totalCells);
  const strandAmpsBuf = new Float32Array(totalCells);
  const bodyWeightsBuf = new Float32Array(totalCells);
  const gridLookup = new Int32Array(totalCells);
  gridLookup.fill(-1);

  const eyeBindings: EyeCellBinding[] = [];
  let characterCount = 0;

  for (let row = 0; row < metrics.rows; row++) {
    const centerY = offsetY + (row + 0.5) * metrics.stepY;
    const rowBase = row * metrics.cols;

    for (let col = 0; col < metrics.cols; col++) {
      const cellIdx = rowBase + col;
      const alpha = rawA[cellIdx];
      if (alpha < ALPHA_CUTOFF) {
        continue;
      }

      const enhanced = enhanceColor(
        rawR[cellIdx],
        rawG[cellIdx],
        rawB[cellIdx],
        settings.brightness,
        settings.contrast,
        settings.gamma,
      );
      const enhancedLuma = computeLuminance(
        enhanced.r / 255,
        enhanced.g / 255,
        enhanced.b / 255,
      );
      const alphaByte = Math.max(0, Math.min(255, Math.round(alpha * 255)));

      const idx = characterCount++;
      xsBuf[idx] = offsetX + (col + 0.5) * metrics.stepX;
      ysBuf[idx] = centerY;
      charColsBuf[idx] = col;
      charRowsBuf[idx] = row;
      charsBuf[idx] = selectAsciiCharCode(
        enhancedLuma,
        localDeltas[cellIdx],
        safeRamp,
        col,
        row,
      );

      const colorOffset = idx * 4;
      colorsBuf[colorOffset] = enhanced.r;
      colorsBuf[colorOffset + 1] = enhanced.g;
      colorsBuf[colorOffset + 2] = enhanced.b;
      colorsBuf[colorOffset + 3] = alphaByte;

      luminancesBuf[idx] = enhancedLuma;
      fadesBuf[idx] = segmentation.fades[cellIdx];
      delaysBuf[idx] = segmentation.delays[cellIdx];
      seedsBuf[idx] = segmentation.seeds[cellIdx];
      hairWeightsBuf[idx] = segmentation.hairWeights[cellIdx];
      strandPhasesBuf[idx] = segmentation.strandPhases[cellIdx];
      strandSpeedsBuf[idx] = segmentation.strandSpeeds[cellIdx];
      strandAmpsBuf[idx] = segmentation.strandAmps[cellIdx];
      bodyWeightsBuf[idx] = segmentation.bodyWeights[cellIdx];

      gridLookup[cellIdx] = idx;

      const eyeBinding = segmentation.eyeBindingByCell.get(cellIdx);
      if (eyeBinding) {
        const lidOverride = toneMappedLidByEye.get(eyeBinding.eyeIndex);
        eyeBindings.push({
          ...eyeBinding,
          charIndex: idx,
          lidColor: lidOverride?.color ?? eyeBinding.lidColor,
          lidChar: lidOverride?.charCode ?? eyeBinding.lidChar,
        });
      }
    }
  }

  const artwork: BinaryArtworkData = {
    id: createArtworkId(),
    width: outputDims.width,
    height: outputDims.height,
    fontSize: metrics.fontSize,
    stepX: metrics.stepX,
    stepY: metrics.stepY,
    cols: metrics.cols,
    rows: metrics.rows,
    count: characterCount,
    xs: xsBuf.slice(0, characterCount),
    ys: ysBuf.slice(0, characterCount),
    charCols: charColsBuf.slice(0, characterCount),
    charRows: charRowsBuf.slice(0, characterCount),
    chars: charsBuf.slice(0, characterCount),
    asciiRamp: safeRamp,
    colors: colorsBuf.slice(0, characterCount * 4),
    luminances: luminancesBuf.slice(0, characterCount),
    fades: fadesBuf.slice(0, characterCount),
    delays: delaysBuf.slice(0, characterCount),
    seeds: seedsBuf.slice(0, characterCount),
    hairWeights: hairWeightsBuf.slice(0, characterCount),
    strandPhases: strandPhasesBuf.slice(0, characterCount),
    strandSpeeds: strandSpeedsBuf.slice(0, characterCount),
    strandAmps: strandAmpsBuf.slice(0, characterCount),
    bodyWeights: bodyWeightsBuf.slice(0, characterCount),
    gridLookup,
    eyeBindings,
    analysis: gridAnalysis.summary,
    segmentation: segmentation.summary,
    sourceFilename,
  };

  const outCanvas = document.createElement('canvas');
  drawBinaryArtworkToCanvas(artwork, outCanvas);

  return {
    canvas: outCanvas,
    artwork,
    dimensions: outputDims,
    characterCount,
    renderTimeMs: Math.round(performance.now() - startTime),
  };
}
