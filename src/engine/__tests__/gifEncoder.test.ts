import { describe, expect, it } from 'vitest';
import {
  AnimatedGifEncoder,
  buildMedianCutPalette,
  quantizeFramePixels,
} from '../gifEncoder';

describe('buildMedianCutPalette & quantizeFramePixels', () => {
  it('reserves index 0 for pure black background and preserves colourful subject RGB tones', () => {
    const w = 8;
    const h = 8;
    const rgba = new Uint8ClampedArray(w * h * 4);

    // Top half black background, bottom half warm coral & teal pixels
    for (let y = 4; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (x < 4) {
          rgba[o] = 224;
          rgba[o + 1] = 144;
          rgba[o + 2] = 112;
          rgba[o + 3] = 255;
        } else {
          rgba[o] = 48;
          rgba[o + 1] = 184;
          rgba[o + 2] = 192;
          rgba[o + 3] = 255;
        }
      }
    }

    const palette = buildMedianCutPalette(rgba);
    // Index 0 must stay (0, 0, 0)
    expect(palette.rgbTable[0]).toBe(0);
    expect(palette.rgbTable[1]).toBe(0);
    expect(palette.rgbTable[2]).toBe(0);

    const indices = quantizeFramePixels(rgba, palette);
    expect(indices[0]).toBe(0); // black pixel maps to 0

    const coralIdx = indices[4 * w + 1];
    expect(coralIdx).toBeGreaterThan(0);
    expect(palette.rgbTable[coralIdx * 3]).toBeGreaterThan(200);
  });
});

describe('AnimatedGifEncoder', () => {
  it('emits a valid looping GIF89a binary with NETSCAPE2.0 extension and 0x3B trailer', () => {
    const w = 16;
    const h = 16;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      rgba[o] = (i * 11) % 255;
      rgba[o + 1] = (i * 5) % 255;
      rgba[o + 2] = (i * 3) % 255;
      rgba[o + 3] = 255;
    }

    const palette = buildMedianCutPalette(rgba);
    const frame0 = quantizeFramePixels(rgba, palette);
    const frame1 = new Uint8Array(frame0.length).fill(1);

    const encoder = new AnimatedGifEncoder(w, h, palette);
    encoder.addFrame(frame0, 80);
    encoder.addFrame(frame1, 80);
    const bytes = encoder.finish();

    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');

    // Logical screen width & height (little-endian)
    expect(bytes[6] | (bytes[7] << 8)).toBe(w);
    expect(bytes[8] | (bytes[9] << 8)).toBe(h);

    // Check NETSCAPE2.0 string presence in header area
    const asciiSegment = String.fromCharCode(...bytes.slice(774, 795));
    expect(asciiSegment).toContain('NETSCAPE2.0');

    // GIF trailer byte
    expect(bytes[bytes.length - 1]).toBe(0x3b);
  });
});
