import { describe, expect, it } from 'vitest';
import {
  ASCII_RAMP_PRESETS,
  DEFAULT_ASCII_RAMP,
  sanitizeAsciiRamp,
  selectAsciiCharCode,
  selectScrambleChar,
} from '../asciiRamp';

describe('sanitizeAsciiRamp', () => {
  it('filters control characters, spaces, and duplicates while preserving order', () => {
    expect(sanitizeAsciiRamp('  ..::--@@  ')).toBe('.:-@');
  });

  it('falls back to DEFAULT_ASCII_RAMP when input has no printable glyphs', () => {
    expect(sanitizeAsciiRamp('   \n\t  ')).toBe(DEFAULT_ASCII_RAMP);
  });
});

describe('selectAsciiCharCode', () => {
  it('selects sparse characters for dark luminance and dense characters for bright luminance', () => {
    const ramp = '.:-=+*#%@';
    const darkCode = selectAsciiCharCode(0.02, 0, ramp, 5, 5);
    const midCode = selectAsciiCharCode(0.5, 0, ramp, 5, 5);
    const brightCode = selectAsciiCharCode(0.98, 0, ramp, 5, 5);

    const darkIdx = ramp.indexOf(String.fromCharCode(darkCode));
    const midIdx = ramp.indexOf(String.fromCharCode(midCode));
    const brightIdx = ramp.indexOf(String.fromCharCode(brightCode));

    expect(darkIdx).toBeLessThan(midIdx);
    expect(midIdx).toBeLessThan(brightIdx);
  });

  it('incorporates positive local contrast detail to select denser highlight glyphs', () => {
    const ramp = '.:-=+*#%@';
    const flatCode = selectAsciiCharCode(0.5, 0, ramp, 10, 10);
    const edgeCode = selectAsciiCharCode(0.5, 0.35, ramp, 10, 10);

    expect(ramp.indexOf(String.fromCharCode(edgeCode))).toBeGreaterThan(
      ramp.indexOf(String.fromCharCode(flatCode)),
    );
  });

  it('produces rich variety across full ASCII preset rather than only 0 and 1', () => {
    const fullRamp = ASCII_RAMP_PRESETS[0].ramp;
    const seen = new Set<string>();
    for (let i = 0; i <= 20; i++) {
      const lum = i / 20;
      const code = selectAsciiCharCode(lum, 0, fullRamp, i, i * 3);
      seen.add(String.fromCharCode(code));
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('selectScrambleChar', () => {
  it('returns printable ASCII scramble characters from active ramp', () => {
    const ch = selectScrambleChar(1.2, 0.42, '.:-=+*#%@');
    expect('.:-=+*#%@'.includes(ch)).toBe(true);
  });
});
