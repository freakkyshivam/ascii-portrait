/**
 * Zero-dependency GIF89a encoder with Median-Cut 256-colour quantization
 * and LZW compression for client-side animated Canvas export.
 */

export interface GifPalette {
  /** Flat RGB bytes (256 * 3 = 768 bytes) */
  rgbTable: Uint8Array;
  /** 32x32x32 (5-bit/channel) lookup table mapping quantized RGB -> palette index */
  lookup: Uint8Array;
}

interface ColorBox {
  colors: number[]; // packed 0xRRGGBB ints
  counts: number[];
}

function packRgb555(r: number, g: number, b: number): number {
  return ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
}

/**
 * Builds a 256-colour Global Color Table using Median-Cut over non-black pixels,
 * reserving palette index 0 strictly for #000000 black background.
 */
export function buildMedianCutPalette(rgba: Uint8ClampedArray): GifPalette {
  // Histogram at 5-bit per channel (32,768 buckets) for fast, high-fidelity quantization
  const hist = new Uint32Array(32768);
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    if (r === 0 && g === 0 && b === 0) continue;
    hist[packRgb555(r, g, b)]++;
  }

  const allColors: number[] = [];
  const allCounts: number[] = [];
  for (let key = 0; key < 32768; key++) {
    const count = hist[key];
    if (count > 0) {
      allColors.push(key);
      allCounts.push(count);
    }
  }

  const rgbTable = new Uint8Array(256 * 3); // index 0 stays (0, 0, 0)
  const boxes: ColorBox[] = [];

  if (allColors.length > 0) {
    boxes.push({ colors: allColors, counts: allCounts });
  }

  const getBounds = (box: ColorBox) => {
    let minR = 31;
    let maxR = 0;
    let minG = 31;
    let maxG = 0;
    let minB = 31;
    let maxB = 0;
    for (let i = 0; i < box.colors.length; i++) {
      const k = box.colors[i];
      const r = (k >> 10) & 31;
      const g = (k >> 5) & 31;
      const b = k & 31;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
      if (b < minB) minB = b;
      if (b > maxB) maxB = b;
    }
    return {
      rSpan: maxR - minR,
      gSpan: maxG - minG,
      bSpan: maxB - minB,
    };
  };

  while (boxes.length > 0 && boxes.length < 255) {
    // Pick splittable box with largest channel span
    let bestIdx = -1;
    let bestSpan = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].colors.length < 2) continue;
      const { rSpan, gSpan, bSpan } = getBounds(boxes[i]);
      const maxSpan = Math.max(rSpan, gSpan, bSpan);
      if (maxSpan > bestSpan) {
        bestSpan = maxSpan;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const target = boxes[bestIdx];
    const { rSpan, gSpan, bSpan } = getBounds(target);
    const channel = rSpan >= gSpan && rSpan >= bSpan ? 0 : gSpan >= bSpan ? 1 : 2;

    const paired = target.colors.map((c, i) => ({
      c,
      count: target.counts[i],
      val: channel === 0 ? (c >> 10) & 31 : channel === 1 ? (c >> 5) & 31 : c & 31,
    }));
    paired.sort((a, b) => a.val - b.val);

    let totalWeight = 0;
    for (let i = 0; i < paired.length; i++) totalWeight += paired[i].count;

    let acc = 0;
    let split = 1;
    for (let i = 0; i < paired.length - 1; i++) {
      acc += paired[i].count;
      if (acc >= totalWeight * 0.5) {
        split = i + 1;
        break;
      }
    }

    const left: ColorBox = { colors: [], counts: [] };
    const right: ColorBox = { colors: [], counts: [] };
    for (let i = 0; i < paired.length; i++) {
      if (i < split) {
        left.colors.push(paired[i].c);
        left.counts.push(paired[i].count);
      } else {
        right.colors.push(paired[i].c);
        right.counts.push(paired[i].count);
      }
    }

    boxes.splice(bestIdx, 1, left, right);
  }

  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weight = 0;
    for (let j = 0; j < box.colors.length; j++) {
      const k = box.colors[j];
      const w = box.counts[j];
      rSum += (((k >> 10) & 31) << 3) * w;
      gSum += (((k >> 5) & 31) << 3) * w;
      bSum += ((k & 31) << 3) * w;
      weight += w;
    }
    const paletteIdx = i + 1;
    const o = paletteIdx * 3;
    rgbTable[o] = weight > 0 ? Math.min(255, Math.round(rSum / weight) + 4) : 0;
    rgbTable[o + 1] = weight > 0 ? Math.min(255, Math.round(gSum / weight) + 4) : 0;
    rgbTable[o + 2] = weight > 0 ? Math.min(255, Math.round(bSum / weight) + 4) : 0;
  }

  // Build 32k lookup cache for O(1) pixel-to-index mapping across all frames
  const lookup = new Uint8Array(32768);
  const usedPaletteCount = boxes.length + 1;
  for (let key = 0; key < 32768; key++) {
    if (key === 0) {
      lookup[key] = 0;
      continue;
    }
    const r = ((key >> 10) & 31) << 3;
    const g = ((key >> 5) & 31) << 3;
    const b = (key & 31) << 3;

    let bestIdx = 0;
    let bestDist = r * r + g * g + b * b;
    for (let p = 1; p < usedPaletteCount; p++) {
      const o = p * 3;
      const dr = r - rgbTable[o];
      const dg = g - rgbTable[o + 1];
      const db = b - rgbTable[o + 2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = p;
      }
    }
    lookup[key] = bestIdx;
  }

  return { rgbTable, lookup };
}

/**
 * Maps an RGBA pixel buffer to 8-bit palette indices using a precomputed palette.
 */
export function quantizeFramePixels(
  rgba: Uint8ClampedArray,
  palette: GifPalette,
  outIndices?: Uint8Array,
): Uint8Array {
  const pixelCount = rgba.length >> 2;
  const indices =
    outIndices && outIndices.length === pixelCount
      ? outIndices
      : new Uint8Array(pixelCount);

  const lookup = palette.lookup;
  for (let i = 0; i < pixelCount; i++) {
    const o = i << 2;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    if (r < 4 && g < 4 && b < 4) {
      indices[i] = 0;
    } else {
      indices[i] = lookup[packRgb555(r, g, b)];
    }
  }
  return indices;
}

class ByteBuffer {
  private buf: Uint8Array;
  public length: number = 0;

  constructor(initialCapacity: number = 65536) {
    this.buf = new Uint8Array(initialCapacity);
  }

  private ensure(extra: number): void {
    if (this.length + extra <= this.buf.length) return;
    let nextCap = this.buf.length * 2;
    while (nextCap < this.length + extra) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.length));
    this.buf = next;
  }

  public writeByte(b: number): void {
    this.ensure(1);
    this.buf[this.length++] = b & 0xff;
  }

  public writeShort(val: number): void {
    this.ensure(2);
    this.buf[this.length++] = val & 0xff;
    this.buf[this.length++] = (val >> 8) & 0xff;
  }

  public writeAscii(text: string): void {
    this.ensure(text.length);
    for (let i = 0; i < text.length; i++) {
      this.buf[this.length++] = text.charCodeAt(i) & 0xff;
    }
  }

  public writeBytes(bytes: Uint8Array, count: number = bytes.length): void {
    this.ensure(count);
    this.buf.set(bytes.subarray(0, count), this.length);
    this.length += count;
  }

  public toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.length);
  }
}

const HASH_SIZE = 16384; // power-of-2 open-addressed LZW hash table

/**
 * Encodes 8-bit palette indices into GIF LZW sub-blocks (minCodeSize = 8).
 */
function writeLzwImageData(out: ByteBuffer, indices: Uint8Array): void {
  const minCodeSize = 8;
  const clearCode = 256;
  const endCode = 257;

  out.writeByte(minCodeSize);

  const hashKeys = new Int32Array(HASH_SIZE);
  const hashVals = new Int16Array(HASH_SIZE);
  hashKeys.fill(-1);

  const block = new Uint8Array(255);
  let blockLen = 0;
  let bitAcc = 0;
  let bitCount = 0;

  let nextCode = endCode + 1;
  let codeSize = minCodeSize + 1; // starts at 9 bits
  let maxCode = (1 << codeSize) - 1;

  const flushBlock = () => {
    if (blockLen > 0) {
      out.writeByte(blockLen);
      out.writeBytes(block, blockLen);
      blockLen = 0;
    }
  };

  const emitCode = (code: number) => {
    bitAcc |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      block[blockLen++] = bitAcc & 0xff;
      if (blockLen === 255) {
        flushBlock();
      }
      bitAcc >>= 8;
      bitCount -= 8;
    }
  };

  const resetTable = () => {
    hashKeys.fill(-1);
    nextCode = endCode + 1;
    codeSize = minCodeSize + 1;
    maxCode = (1 << codeSize) - 1;
  };

  emitCode(clearCode);

  if (indices.length > 0) {
    let prefix = indices[0];

    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      let slot = ((prefix << 5) ^ k ^ (prefix >> 3)) & (HASH_SIZE - 1);

      let found = -1;
      while (true) {
        const existing = hashKeys[slot];
        if (existing === -1) break;
        if (existing === key) {
          found = hashVals[slot];
          break;
        }
        slot = (slot + 1) & (HASH_SIZE - 1);
      }

      if (found !== -1) {
        prefix = found;
      } else {
        emitCode(prefix);
        if (nextCode < 4096) {
          hashKeys[slot] = key;
          hashVals[slot] = nextCode++;
          if (nextCode - 1 > maxCode && codeSize < 12) {
            codeSize++;
            maxCode = (1 << codeSize) - 1;
          }
        } else {
          emitCode(clearCode);
          resetTable();
        }
        prefix = k;
      }
    }

    emitCode(prefix);
  }

  emitCode(endCode);

  if (bitCount > 0) {
    block[blockLen++] = bitAcc & 0xff;
  }
  flushBlock();
  out.writeByte(0); // block terminator
}

/**
 * Streaming GIF89a builder with infinite loop support (NETSCAPE2.0).
 */
export class AnimatedGifEncoder {
  private out = new ByteBuffer(262144);
  private width: number;
  private height: number;
  private palette: GifPalette;

  constructor(width: number, height: number, palette: GifPalette) {
    this.width = width;
    this.height = height;
    this.palette = palette;

    // Header
    this.out.writeAscii('GIF89a');

    // Logical Screen Descriptor (256-colour Global Color Table)
    this.out.writeShort(width);
    this.out.writeShort(height);
    // GCT flag=1, color resolution=7 (8-bit), sort=0, size=7 (2^(7+1)=256)
    this.out.writeByte(0xf7);
    this.out.writeByte(0); // background color index (#000000)
    this.out.writeByte(0); // pixel aspect ratio

    // Global Color Table (768 bytes)
    this.out.writeBytes(this.palette.rgbTable, 768);

    // NETSCAPE2.0 Application Extension for infinite looping (repeat = 0)
    this.out.writeByte(0x21);
    this.out.writeByte(0xff);
    this.out.writeByte(11);
    this.out.writeAscii('NETSCAPE2.0');
    this.out.writeByte(3);
    this.out.writeByte(1);
    this.out.writeShort(0); // 0 = loop forever
    this.out.writeByte(0);
  }

  public addFrame(indices: Uint8Array, delayMs: number): void {
    const delayCentiseconds = Math.max(2, Math.round(delayMs / 10));

    // Graphic Control Extension
    this.out.writeByte(0x21);
    this.out.writeByte(0xf9);
    this.out.writeByte(4);
    this.out.writeByte(0x04); // disposal = 1 (do not dispose), no transparency
    this.out.writeShort(delayCentiseconds);
    this.out.writeByte(0);
    this.out.writeByte(0);

    // Image Descriptor
    this.out.writeByte(0x2c);
    this.out.writeShort(0);
    this.out.writeShort(0);
    this.out.writeShort(this.width);
    this.out.writeShort(this.height);
    this.out.writeByte(0); // no local color table

    writeLzwImageData(this.out, indices);
  }

  public finish(): Uint8Array {
    this.out.writeByte(0x3b); // GIF Trailer
    return this.out.toUint8Array();
  }
}
