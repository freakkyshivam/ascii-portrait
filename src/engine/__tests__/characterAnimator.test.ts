import { describe, expect, it } from 'vitest';
import {
  computeBlinkAmount,
  computeCameraTransform,
  computeRevealScrambleDigit,
  computeTargetCharScale,
  smoothStepTowards,
} from '../characterAnimator';

describe('computeTargetCharScale', () => {
  it('returns maxScale at the cursor center', () => {
    expect(computeTargetCharScale(0, 100, 2.0)).toBe(2.0);
    expect(computeTargetCharScale(0, 140, 3.0)).toBe(3.0);
  });

  it('returns 1.0 outside or on the radius boundary', () => {
    expect(computeTargetCharScale(100, 100, 2.0)).toBe(1);
    expect(computeTargetCharScale(150, 100, 2.0)).toBe(1);
  });

  it('decreases monotonically with gradual smooth falloff inside the radius', () => {
    const inner = computeTargetCharScale(20, 100, 2.0);
    const mid = computeTargetCharScale(50, 100, 2.0);
    const outer = computeTargetCharScale(80, 100, 2.0);

    expect(inner).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(outer);
    expect(mid).toBeCloseTo(1.5, 4);
    expect(outer).toBeGreaterThan(1);
  });
});

describe('smoothStepTowards', () => {
  it('moves smoothly from current toward target without overshooting', () => {
    const next = smoothStepTowards(1.0, 2.0, 1 / 60, 18);
    expect(next).toBeGreaterThan(1.0);
    expect(next).toBeLessThan(2.0);
  });

  it('snaps cleanly when within epsilon', () => {
    expect(smoothStepTowards(1.0005, 1.0, 1 / 60, 12)).toBe(1.0);
  });
});

describe('computeBlinkAmount & computeRevealScrambleDigit & computeCameraTransform', () => {
  it('returns blink values bounded in [0, 1]', () => {
    for (let t = 0; t < 20; t += 0.05) {
      const b = computeBlinkAmount(t);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
    }
  });

  it('scrambles strictly between 0 and 1 binary digits', () => {
    for (let t = 0; t < 3; t += 0.07) {
      const d = computeRevealScrambleDigit(t, 0.37);
      expect(d === '0' || d === '1').toBe(true);
    }
  });

  it('stays stationary when motionScale is 0 (paused or static)', () => {
    const cam = computeCameraTransform(0.5, 1000, 1200, 0.5, 0.4, 0, true);
    expect(cam).toEqual({
      focalX: 500,
      focalY: 480,
      zoom: 1,
      driftX: 0,
      driftY: 0,
    });
  });
});
