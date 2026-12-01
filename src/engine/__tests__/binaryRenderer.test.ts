import { describe, expect, it } from 'vitest';
import {
  applyLocalDetailBoost,
  applyToneCurve,
  computeGridMetrics,
  enhanceColor,
  pickBinaryChar,
  sampleCellColor,
} from '../binaryRenderer';

describe('pickBinaryChar', () => {
  it('returns only 0 or 1', () => {
    for (let r = 0; r < 20; r++) {
      for (let c = 0; c < 20; c++) {
        const ch = pickBinaryChar(c, r);
        expect(ch === '0' || ch === '1').toBe(true);
      }
    }
  });

  it('is deterministic for identical coordinates', () => {
    expect(pickBinaryChar(12, 34)).toBe(pickBinaryChar(12, 34));
    expect(pickBinaryChar(99, 7)).toBe(pickBinaryChar(99, 7));
  });

  it('produces a roughly balanced distribution of 0s and 1s', () => {
    let ones = 0;
    const total = 100 * 100;
    for (let r = 0; r < 100; r++) {
      for (let c = 0; c < 100; c++) {
        if (pickBinaryChar(c, r) === '1') ones++;
      }
    }
    expect(ones / total).toBeGreaterThan(0.45);
    expect(ones / total).toBeLessThan(0.55);
  });
});

describe('applyToneCurve & enhanceColor', () => {
  it('preserves neutral luminance when brightness=0, contrast=0, gamma=1', () => {
    expect(applyToneCurve(0.5, 0, 0, 1)).toBeCloseTo(0.5, 5);
    expect(applyToneCurve(0.25, 0, 0, 1)).toBeCloseTo(0.25, 5);
  });

  it('lifts dark shadows and midtones cleanly without clipping highlights', () => {
    const shadow = applyToneCurve(0.12, 20, 15, 0.85);
    const highlight = applyToneCurve(0.92, 20, 15, 0.85);

    expect(shadow).toBeGreaterThan(0.12);
    expect(highlight).toBeGreaterThan(0.92);
    expect(highlight).toBeLessThan(1.0);
  });

  it('preserves warm skin tone colour dominance without converting to grayscale', () => {
    const skin = enhanceColor(200, 145, 115, 20, 15, 0.85);
    expect(skin.r).toBeGreaterThan(skin.g);
    expect(skin.g).toBeGreaterThan(skin.b);
    expect(skin.r).toBeGreaterThan(200);
    expect(skin.r).toBeLessThanOrEqual(255);
  });

  it('keeps pure highlights differentiated rather than blowing out all bright values to 255', () => {
    const midBright = enhanceColor(215, 195, 180, 20, 15, 0.85);
    const topBright = enhanceColor(245, 232, 220, 20, 15, 0.85);
    expect(topBright.r).toBeGreaterThan(midBright.r);
  });
});

describe('computeGridMetrics', () => {
  it('guarantees horizontal and vertical spacing larger than character glyph dimensions', () => {
    const metrics = computeGridMetrics(1200, 1600, 14, 1.12);
    expect(metrics.fontSize).toBe(14);
    expect(metrics.stepX).toBeGreaterThan(metrics.fontSize * 0.62);
    expect(metrics.stepY).toBeGreaterThan(metrics.fontSize * 0.8);
  });

  it('adjusts grid counts cleanly when characterSize or characterSpacing changes', () => {
    const base = computeGridMetrics(1200, 1600, 14, 1.12);
    const wider = computeGridMetrics(1200, 1600, 14, 1.5);
    const larger = computeGridMetrics(1200, 1600, 20, 1.12);

    expect(wider.cols).toBeLessThan(base.cols);
    expect(wider.rows).toBeLessThan(base.rows);
    expect(larger.cols).toBeLessThan(base.cols);
    expect(larger.rows).toBeLessThan(base.rows);
  });
});

describe('applyLocalDetailBoost', () => {
  it('increases contrast of darker center feature relative to bright neighbors', () => {
    const r = new Float32Array(9).fill(200);
    const g = new Float32Array(9).fill(180);
    const b = new Float32Array(9).fill(160);
    const a = new Float32Array(9).fill(1);

    r[4] = 100;
    g[4] = 90;
    b[4] = 80;

    applyLocalDetailBoost(r, g, b, a, 3, 3, 0.45);
    expect(r[4]).toBeLessThan(100);
    expect(r[0]).toBeGreaterThan(200);
  });
});

describe('sampleCellColor', () => {
  it('returns zero alpha for fully transparent regions', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    const sampled = sampleCellColor(data, 4, 4, 0, 0, 4, 4);
    expect(sampled.alpha).toBe(0);
  });

  it('preserves original RGB colour without converting to grayscale', () => {
    const data = new Uint8ClampedArray([
      215, 160, 130, 255,
      215, 160, 130, 255,
      215, 160, 130, 255,
      215, 160, 130, 255,
    ]);
    const sampled = sampleCellColor(data, 2, 2, 0, 0, 2, 2);
    expect(sampled.r).toBe(215);
    expect(sampled.g).toBe(160);
    expect(sampled.b).toBe(130);
    expect(sampled.alpha).toBeCloseTo(1, 5);
  });

  it('weights RGB by alpha so transparent pixels do not cause black/white edge halos', () => {
    const data = new Uint8ClampedArray([
      240, 100, 80, 255,
      0, 0, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ]);
    const sampled = sampleCellColor(data, 2, 2, 0, 0, 2, 2);
    expect(sampled.r).toBe(240);
    expect(sampled.g).toBe(100);
    expect(sampled.b).toBe(80);
    expect(sampled.alpha).toBeCloseTo(0.25, 4);
  });
});
