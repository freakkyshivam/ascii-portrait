import {
  DetectedFace,
  EyeCellBinding,
  ImageAnalysisSummary,
  SegmentationSummary,
  SubjectCategory,
} from '../types';

const ALPHA_CUTOFF = 0.04;

export interface SegmentationResult {
  summary: SegmentationSummary;
  fades: Float32Array;
  delays: Float32Array;
  seeds: Float32Array;
  hairWeights: Float32Array;
  strandPhases: Float32Array;
  strandSpeeds: Float32Array;
  strandAmps: Float32Array;
  bodyWeights: Float32Array;
  /** Maps grid cell (row * cols + col) -> eye binding metadata if inside an eye */
  eyeBindingByCell: Map<number, Omit<EyeCellBinding, 'charIndex'>>;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function detHash(a: number, b: number, c: number = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Computes BFS distance from transparent/background pixels across the grid,
 * returning normalized edge fade [0..1] per cell.
 */
function computeEdgeFades(
  rawA: Float32Array,
  cols: number,
  rows: number,
  hasTransparentBackground: boolean,
  featherCells: number,
): { fades: Float32Array; distToBg: Float32Array } {
  const total = cols * rows;
  const fades = new Float32Array(total).fill(1);
  const distToBg = new Float32Array(total).fill(featherCells);

  if (!hasTransparentBackground) {
    return { fades, distToBg };
  }

  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let r = 0; r < rows; r++) {
    const rowBase = r * cols;
    for (let c = 0; c < cols; c++) {
      const i = rowBase + c;
      if (rawA[i] < ALPHA_CUTOFF) {
        distToBg[i] = 0;
        queue[tail++] = i;
      } else {
        const borderDist = Math.min(c + 1, cols - c, r + 1, rows - r);
        if (borderDist < featherCells) {
          distToBg[i] = borderDist;
          queue[tail++] = i;
        }
      }
    }
  }

  while (head < tail) {
    const i = queue[head++];
    const c = i % cols;
    const r = (i / cols) | 0;
    const nextDist = distToBg[i] + 1;
    if (nextDist >= featherCells) continue;

    if (c > 0 && distToBg[i - 1] > nextDist) {
      distToBg[i - 1] = nextDist;
      queue[tail++] = i - 1;
    }
    if (c < cols - 1 && distToBg[i + 1] > nextDist) {
      distToBg[i + 1] = nextDist;
      queue[tail++] = i + 1;
    }
    if (r > 0 && distToBg[i - cols] > nextDist) {
      distToBg[i - cols] = nextDist;
      queue[tail++] = i - cols;
    }
    if (r < rows - 1 && distToBg[i + cols] > nextDist) {
      distToBg[i + cols] = nextDist;
      queue[tail++] = i + cols;
    }
  }

  for (let i = 0; i < total; i++) {
    fades[i] = smoothstep(0, featherCells, distToBg[i]);
  }

  return { fades, distToBg };
}

/**
 * Classifies subject & computes per-cell semantic animation weights (reveal delays,
 * hair/wisp strands, human breathing body region, and eye blink/gaze bindings)
 * automatically from detected landmarks and foreground segmentation.
 *
 * Concepts such as BFS edge feathering and strand-grouped wind sway are adapted
 * from Animated ASCII Portrait (MIT License).
 */
export function segmentSubjectRegions(
  rawR: Float32Array,
  rawG: Float32Array,
  rawB: Float32Array,
  rawA: Float32Array,
  rawLum: Float32Array,
  edgeEnergy: Float32Array,
  cols: number,
  rows: number,
  analysis: ImageAnalysisSummary,
  primaryFace: DetectedFace | null,
  pickCharCode: (col: number, row: number) => number,
): SegmentationResult {
  const total = cols * rows;
  const featherCells = Math.max(2, Math.min(5, Math.round(Math.min(cols, rows) * 0.03)));
  const { fades, distToBg } = computeEdgeFades(
    rawA,
    cols,
    rows,
    analysis.hasTransparentBackground,
    featherCells,
  );

  let category: SubjectCategory = 'scene';
  if (primaryFace) {
    const faceHeight = primaryFace.oval.ry * 2;
    category = faceHeight >= 0.2 ? 'human-portrait' : 'human-body';
  } else if (analysis.hasTransparentBackground && analysis.foregroundRatio < 0.9) {
    category = 'subject';
  }

  const faceDetected = Boolean(primaryFace);
  const enableFaceAnimations = Boolean(
    primaryFace && primaryFace.isFrontal && primaryFace.eyes.length === 2,
  );
  const enableBreathing = Boolean(primaryFace && primaryFace.chinY < 0.92);
  const enableHairMotion = faceDetected || category === 'subject';

  const delays = new Float32Array(total);
  const seeds = new Float32Array(total);
  const hairWeights = new Float32Array(total);
  const strandPhases = new Float32Array(total);
  const strandSpeeds = new Float32Array(total);
  const strandAmps = new Float32Array(total);
  const bodyWeights = new Float32Array(total);

  const focalX = analysis.focalPoint.x;
  const focalY = analysis.focalPoint.y;
  const revealDuration = 2.4;

  // Estimate mean face skin luminance for separating hair from bright clothing/collars
  let faceMeanLum = 0.45;
  if (primaryFace) {
    let fSum = 0;
    let fCount = 0;
    for (let r = 0; r < rows; r++) {
      const yNorm = (r + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (rawA[idx] < ALPHA_CUTOFF) continue;
        const xNorm = (c + 0.5) / cols;
        const fd = Math.hypot(
          (xNorm - primaryFace.oval.cx) / Math.max(0.02, primaryFace.oval.rx),
          (yNorm - primaryFace.oval.cy) / Math.max(0.02, primaryFace.oval.ry),
        );
        if (fd <= 0.75) {
          fSum += rawLum[idx];
          fCount++;
        }
      }
    }
    if (fCount > 0) faceMeanLum = fSum / fCount;
  }

  for (let r = 0; r < rows; r++) {
    const yNorm = (r + 0.5) / rows;
    const rowBase = r * cols;

    for (let c = 0; c < cols; c++) {
      const idx = rowBase + c;
      if (rawA[idx] < ALPHA_CUTOFF) continue;

      const xNorm = (c + 0.5) / cols;
      const distFocal = Math.hypot(xNorm - focalX, yNorm - focalY);
      delays[idx] =
        0.15 +
        clamp(distFocal / 0.85, 0, 1) * (revealDuration - 0.85) +
        detHash(c, r, 3) * 0.45;
      seeds[idx] = detHash(r, c, 7);

      if (primaryFace) {
        const oval = primaryFace.oval;
        const fd = Math.hypot(
          (xNorm - oval.cx) / Math.max(0.02, oval.rx),
          (yNorm - oval.cy) / Math.max(0.02, oval.ry),
        );

        // Breathing region: torso & shoulders below chin
        if (enableBreathing) {
          const torsoStart = primaryFace.chinY;
          const torsoSpan = Math.max(0.15, oval.ry * 1.4);
          bodyWeights[idx] = smoothstep(torsoStart, Math.min(1, torsoStart + torsoSpan), yNorm);
        }

        // Hair region: pixels outside the face oval, above mid-torso, not bright white clothing
        const hairBottomLimit = Math.min(0.82, primaryFace.chinY + oval.ry * 1.25);
        const lum = rawLum[idx];
        const isDarkOrTextured =
          lum < Math.max(0.36, faceMeanLum * 0.85) ||
          (edgeEnergy[idx] > 0.11 && yNorm < oval.cy + oval.ry * 0.7);
        const isNotBrightShirt = !(yNorm > primaryFace.chinY && lum > 0.65);

        if (fd > 0.96 && yNorm <= hairBottomLimit && isDarkOrTextured && isNotBrightShirt) {
          const outerStrength = clamp((fd - 0.96) * 1.35, 0, 1);
          const verticalTaper = 1 - smoothstep(primaryFace.chinY, hairBottomLimit, yNorm) * 0.6;
          const weight = outerStrength * verticalTaper;

          if (weight > 0.04) {
            hairWeights[idx] = weight;
            const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
            strandPhases[idx] = detHash(strand, 1) * Math.PI * 2;
            strandSpeeds[idx] = 0.6 + detHash(strand, 2) * 0.8;

            const isLooseEdge = fades[idx] < 0.92;
            const isActiveStrand =
              detHash(strand, 4) > 0.72 || (isLooseEdge && detHash(strand, 5) > 0.35);
            const sideGain = 0.35 + 0.65 * smoothstep(oval.cx - 0.15, oval.cx + 0.25, xNorm);
            strandAmps[idx] = isActiveStrand
              ? (0.55 + detHash(strand, 3) * 0.85) * sideGain
              : 0.08;
            // Suppress breathing on hair strands
            bodyWeights[idx] *= 1 - weight * 0.75;
          }
        }
      } else if (category === 'subject') {
        // Non-human subject (animal or object): gentle edge filament sway ONLY on outer high-texture edges
        const isOuterWisp = distToBg[idx] <= 3.5 && edgeEnergy[idx] > 0.14;
        if (isOuterWisp) {
          hairWeights[idx] = 0.35 * (1 - distToBg[idx] / 4);
          const strand = Math.floor((c + Math.sin(r * 0.1) * 2) / 2);
          strandPhases[idx] = detHash(strand, 1) * Math.PI * 2;
          strandSpeeds[idx] = 0.5 + detHash(strand, 2) * 0.6;
          strandAmps[idx] = 0.35;
        }
      }
    }
  }

  // Eye bindings when frontal face with two eyes is reliably detected
  const eyeCenters: SegmentationSummary['eyeCenters'] = [];
  const eyeBindingByCell = new Map<number, Omit<EyeCellBinding, 'charIndex'>>();

  if (enableFaceAnimations && primaryFace) {
    primaryFace.eyes.forEach((eye, eyeIndex) => {
      const cx = eye.cx * cols;
      const cy = eye.cy * rows;
      const rx = Math.max(1.8, eye.rx * cols);
      const ry = Math.max(1.3, eye.ry * rows);
      eyeCenters.push({ cx, cy, rx, ry });

      // Sample skin colour immediately above the upper eyelid
      const lidRow = clamp(Math.round(cy - ry - 1.5), 0, rows - 1);
      const lidCol = clamp(Math.round(cx), 0, cols - 1);
      const lidCellIdx = lidRow * cols + lidCol;
      const hasLidSample = rawA[lidCellIdx] >= ALPHA_CUTOFF;
      const lidColor = hasLidSample
        ? `rgb(${Math.round(rawR[lidCellIdx])},${Math.round(rawG[lidCellIdx])},${Math.round(rawB[lidCellIdx])})`
        : 'rgb(160,120,100)';
      const lidChar = pickCharCode(lidCol, lidRow);

      const minR = Math.max(0, Math.floor(cy - ry));
      const maxR = Math.min(rows - 1, Math.ceil(cy + ry));
      const minC = Math.max(0, Math.floor(cx - rx));
      const maxC = Math.min(cols - 1, Math.ceil(cx + rx));

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const cellIdx = r * cols + c;
          if (rawA[cellIdx] < ALPHA_CUTOFF) continue;
          const u = (c - cx) / rx;
          const v = (r - cy) / ry;
          if (u * u + v * v <= 1.0) {
            eyeBindingByCell.set(cellIdx, {
              eyeIndex,
              u,
              v,
              col: c,
              row: r,
              lidColor,
              lidChar,
            });
          }
        }
      }
    });
  }

  return {
    summary: {
      category,
      faceDetected,
      enableFaceAnimations,
      enableBreathing,
      enableHairMotion,
      bodyCenterX: primaryFace ? primaryFace.oval.cx : analysis.focalPoint.x,
      eyeCenters,
      primaryFace,
    },
    fades,
    delays,
    seeds,
    hairWeights,
    strandPhases,
    strandSpeeds,
    strandAmps,
    bodyWeights,
    eyeBindingByCell,
  };
}
