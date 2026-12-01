import { DetectedFace, ImageAnalysisSummary, ImageDimensions } from '../types';

const ALPHA_CUTOFF = 0.04;

export interface GridAnalysisData {
  summary: ImageAnalysisSummary;
  rawLum: Float32Array;
  edgeEnergy: Float32Array;
}

/**
 * Analyzes sampled grid cells (RGB, alpha, dimensions) to extract composition,
 * transparency profile, local edge energy, luminance statistics, and focal centroid.
 */
export function analyzeImageGrid(
  rawR: Float32Array,
  rawG: Float32Array,
  rawB: Float32Array,
  rawA: Float32Array,
  cols: number,
  rows: number,
  dimensions: ImageDimensions,
  primaryFace: DetectedFace | null,
): GridAnalysisData {
  const totalCells = cols * rows;
  const rawLum = new Float32Array(totalCells);
  const edgeEnergy = new Float32Array(totalCells);

  let opaqueCount = 0;
  let lumSum = 0;
  let borderTotal = 0;
  let borderTransparent = 0;

  for (let row = 0; row < rows; row++) {
    const rowBase = row * cols;
    const isBorderRow = row === 0 || row === rows - 1;
    for (let col = 0; col < cols; col++) {
      const idx = rowBase + col;
      const a = rawA[idx];
      const isBorder = isBorderRow || col === 0 || col === cols - 1;
      if (isBorder) {
        borderTotal++;
        if (a < ALPHA_CUTOFF) borderTransparent++;
      }

      if (a >= ALPHA_CUTOFF) {
        const lum =
          (0.2126 * rawR[idx] + 0.7152 * rawG[idx] + 0.0722 * rawB[idx]) / 255;
        rawLum[idx] = lum;
        opaqueCount++;
        lumSum += lum;
      }
    }
  }

  // Compute local edge/texture energy + saliency-weighted focal centroid
  let weightSum = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (let row = 0; row < rows; row++) {
    const rowBase = row * cols;
    const yNorm = (row + 0.5) / rows;
    for (let col = 0; col < cols; col++) {
      const idx = rowBase + col;
      if (rawA[idx] < ALPHA_CUTOFF) continue;

      const cLum = rawLum[idx];
      const left = col > 0 && rawA[idx - 1] >= ALPHA_CUTOFF ? rawLum[idx - 1] : cLum;
      const right = col < cols - 1 && rawA[idx + 1] >= ALPHA_CUTOFF ? rawLum[idx + 1] : cLum;
      const up = row > 0 && rawA[idx - cols] >= ALPHA_CUTOFF ? rawLum[idx - cols] : cLum;
      const down = row < rows - 1 && rawA[idx + cols] >= ALPHA_CUTOFF ? rawLum[idx + cols] : cLum;

      const gx = Math.abs(right - left);
      const gy = Math.abs(down - up);
      const energy = Math.min(1, Math.hypot(gx, gy));
      edgeEnergy[idx] = energy;

      const w = rawA[idx] * (0.4 + energy * 1.4);
      weightSum += w;
      weightedX += ((col + 0.5) / cols) * w;
      weightedY += yNorm * w;
    }
  }

  const foregroundRatio = totalCells > 0 ? opaqueCount / totalCells : 0;
  const hasTransparentBackground =
    borderTotal > 0 && borderTransparent / borderTotal > 0.2;
  const meanLuminance = opaqueCount > 0 ? lumSum / opaqueCount : 0;

  let focalPoint = { x: 0.5, y: 0.45 };
  if (primaryFace) {
    if (primaryFace.eyes.length >= 2) {
      focalPoint = {
        x: (primaryFace.eyes[0].cx + primaryFace.eyes[1].cx) * 0.5,
        y: (primaryFace.eyes[0].cy + primaryFace.eyes[1].cy) * 0.5,
      };
    } else {
      focalPoint = { x: primaryFace.oval.cx, y: primaryFace.oval.cy };
    }
  } else if (weightSum > 0) {
    focalPoint = {
      x: weightedX / weightSum,
      y: weightedY / weightSum,
    };
  }

  const aspectRatio = dimensions.width / dimensions.height;
  const orientation: ImageAnalysisSummary['orientation'] =
    Math.abs(aspectRatio - 1) < 0.08
      ? 'square'
      : aspectRatio > 1
        ? 'landscape'
        : 'portrait';

  return {
    summary: {
      dimensions,
      aspectRatio,
      orientation,
      foregroundRatio,
      hasTransparentBackground,
      meanLuminance,
      focalPoint,
    },
    rawLum,
    edgeEnergy,
  };
}
