export type AsciiRampPresetId =
  | 'full'
  | 'alphanumeric'
  | 'portrait'
  | 'minimal'
  | 'custom';

export interface AsciiRampPreset {
  id: Exclude<AsciiRampPresetId, 'custom'>;
  label: string;
  ramp: string;
}

/**
 * Curated ASCII character ramps ordered from sparse (low ink density)
 * to dense (high ink density) for crisp tonal reconstruction over black.
 */
export const ASCII_RAMP_PRESETS: AsciiRampPreset[] = [
  {
    id: 'full',
    label: 'Full ASCII (Balanced)',
    ramp: ".'`^,:;-~=+*!?il|/()1[]{}7rcvunxzjft2354690aekoswybdpqghmuLCJUYXZOKQSAHPDERTFVGNB8&#%@$MW",
  },
  {
    id: 'alphanumeric',
    label: 'Alphanumeric + Symbols',
    ramp: '.:-=+*1il7rcvxzn0234569abdeghkopqsuwyACDEFGHIJKLNOPQRSTUVWXYZ#%@8&M',
  },
  {
    id: 'portrait',
    label: 'Classic Portrait Ramp',
    ramp: '.:-~=+*?!7%8@0',
  },
  {
    id: 'minimal',
    label: 'Minimal Punctuation',
    ramp: '.:-=+*#%@',
  },
];

export const DEFAULT_ASCII_RAMP = ASCII_RAMP_PRESETS[0].ramp;

const SCRAMBLE_CHARS = "!<>-_\\/[]{}=+*^?#%@$&01ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Filters a user or preset ramp to printable non-empty ASCII glyphs
 * (falling back to DEFAULT_ASCII_RAMP if invalid/empty).
 */
export function sanitizeAsciiRamp(ramp: string): string {
  const cleaned: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < ramp.length; i++) {
    const ch = ramp[i];
    const code = ch.charCodeAt(0);
    // Keep printable ASCII 33..126 (exclude leading/control whitespace so foreground stays visible)
    if (code >= 33 && code <= 126 && !seen.has(ch)) {
      seen.add(ch);
      cleaned.push(ch);
    }
  }

  return cleaned.length > 0 ? cleaned.join('') : DEFAULT_ASCII_RAMP;
}

/**
 * Selects an ASCII character from `ramp` (low -> high density) using
 * brightness/luminance, local contrast detail, and subtle spatial dithering
 * to prevent harsh contour banding on smooth gradients.
 */
export function selectAsciiCharCode(
  luminance: number,
  localDetail: number,
  ramp: string,
  col: number,
  row: number,
): number {
  const safeRamp = ramp.length > 0 ? ramp : DEFAULT_ASCII_RAMP;
  if (safeRamp.length === 1) {
    return safeRamp.charCodeAt(0);
  }

  // Combine luminance with subtle local contrast boost and micro-dither
  let h =
    Math.imul(col ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(row ^ 0xc2b2ae35, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  const dither = ((h & 0xff) / 255 - 0.5) * (1.1 / safeRamp.length);

  const score = Math.max(
    0,
    Math.min(1, luminance + localDetail * 0.45 + dither),
  );
  const index = Math.min(
    safeRamp.length - 1,
    Math.max(0, Math.round(score * (safeRamp.length - 1))),
  );
  return safeRamp.charCodeAt(index);
}

/**
 * Selects a scrambling ASCII character during the reveal transition.
 */
export function selectScrambleChar(
  t: number,
  seed: number,
  customChars?: string,
): string {
  const pool = customChars && customChars.length > 1 ? customChars : SCRAMBLE_CHARS;
  const idx = Math.floor(t * 24 + seed * 100) % pool.length;
  return pool[idx < 0 ? idx + pool.length : idx];
}
