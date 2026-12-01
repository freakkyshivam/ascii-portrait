import { describe, expect, it } from 'vitest';
import { DetectedFace } from '../../types';
import { analyzeImageGrid } from '../imageAnalyzer';
import { segmentSubjectRegions } from '../subjectSegmentation';

function makeGrid(cols: number, rows: number, transparentBorder: boolean) {
  const total = cols * rows;
  const r = new Float32Array(total).fill(180);
  const g = new Float32Array(total).fill(140);
  const b = new Float32Array(total).fill(115);
  const a = new Float32Array(total).fill(1);

  if (transparentBorder) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x < 3 || x >= cols - 3 || y < 2 || y >= rows - 2) {
          a[y * cols + x] = 0;
          r[y * cols + x] = 0;
          g[y * cols + x] = 0;
          b[y * cols + x] = 0;
        }
      }
    }
  }

  return { r, g, b, a };
}

describe('analyzeImageGrid & segmentSubjectRegions', () => {
  it('enables facial animations and human breathing when a frontal face is detected', () => {
    const cols = 40;
    const rows = 50;
    const { r, g, b, a } = makeGrid(cols, rows, true);

    const mockFace: DetectedFace = {
      oval: { cx: 0.5, cy: 0.38, rx: 0.16, ry: 0.22 },
      eyes: [
        { cx: 0.42, cy: 0.34, rx: 0.05, ry: 0.03 },
        { cx: 0.58, cy: 0.34, rx: 0.05, ry: 0.03 },
      ],
      mouth: { cx: 0.5, cy: 0.48, rx: 0.07, ry: 0.03 },
      chinY: 0.6,
      orientation: { yaw: 2, pitch: -3, roll: 0 },
      isFrontal: true,
    };

    const analysis = analyzeImageGrid(r, g, b, a, cols, rows, { width: 800, height: 1000 }, mockFace);
    const seg = segmentSubjectRegions(
      r,
      g,
      b,
      a,
      analysis.rawLum,
      analysis.edgeEnergy,
      cols,
      rows,
      analysis.summary,
      mockFace,
      (c, row) => ((c + row) % 2 === 0 ? 1 : 0),
    );

    expect(seg.summary.category).toBe('human-portrait');
    expect(seg.summary.faceDetected).toBe(true);
    expect(seg.summary.enableFaceAnimations).toBe(true);
    expect(seg.summary.enableBreathing).toBe(true);
    expect(seg.eyeBindingByCell.size).toBeGreaterThan(0);

    // Torso below chin should receive non-zero breathing weights
    const torsoIdx = Math.floor(rows * 0.82) * cols + Math.floor(cols * 0.5);
    expect(seg.bodyWeights[torsoIdx]).toBeGreaterThan(0.5);
  });

  it('never enables breathing or fabricates eyes for non-human subjects or landscapes', () => {
    const cols = 40;
    const rows = 30;
    const { r, g, b, a } = makeGrid(cols, rows, false);

    const analysis = analyzeImageGrid(r, g, b, a, cols, rows, { width: 1200, height: 900 }, null);
    const seg = segmentSubjectRegions(
      r,
      g,
      b,
      a,
      analysis.rawLum,
      analysis.edgeEnergy,
      cols,
      rows,
      analysis.summary,
      null,
      (c, row) => ((c + row) % 2 === 0 ? 1 : 0),
    );

    expect(seg.summary.category).toBe('scene');
    expect(seg.summary.faceDetected).toBe(false);
    expect(seg.summary.enableFaceAnimations).toBe(false);
    expect(seg.summary.enableBreathing).toBe(false);
    expect(seg.eyeBindingByCell.size).toBe(0);

    for (let i = 0; i < seg.bodyWeights.length; i++) {
      expect(seg.bodyWeights[i]).toBe(0);
    }
  });
});
