import { describe, expect, it } from 'vitest';
import {
  buildExportFilename,
  computeTargetDimensions,
  formatFileSize,
  MAX_FILE_SIZE_BYTES,
  validateImageFile,
} from '../imageLoader';

function makeFakeFile(name: string, type: string, sizeBytes: number): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('validateImageFile', () => {
  it('accepts JPG, PNG, and WEBP files up to 15 MB', () => {
    expect(validateImageFile(makeFakeFile('photo.jpg', 'image/jpeg', 1024))).toEqual({
      valid: true,
    });
    expect(validateImageFile(makeFakeFile('avatar.png', 'image/png', 5 * 1024 * 1024))).toEqual({
      valid: true,
    });
    expect(validateImageFile(makeFakeFile('pic.webp', 'image/webp', MAX_FILE_SIZE_BYTES))).toEqual({
      valid: true,
    });
  });

  it('rejects unsupported file types', () => {
    const res = validateImageFile(makeFakeFile('anim.gif', 'image/gif', 1024));
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Unsupported file format');
  });

  it('rejects files larger than 15 MB', () => {
    const res = validateImageFile(
      makeFakeFile('huge.png', 'image/png', MAX_FILE_SIZE_BYTES + 1),
    );
    expect(res.valid).toBe(false);
    expect(res.error).toContain('15 MB');
  });
});

describe('computeTargetDimensions', () => {
  it('downscales images exceeding maxDimension while preserving aspect ratio', () => {
    const dims = computeTargetDimensions(4096, 2048, 2048, 0);
    expect(dims).toEqual({ width: 2048, height: 1024 });
  });

  it('upscales tiny images up to minLongEdge when specified', () => {
    const dims = computeTargetDimensions(300, 600, 2048, 1440);
    expect(dims).toEqual({ width: 720, height: 1440 });
  });
});

describe('formatFileSize & buildExportFilename', () => {
  it('formats sizes cleanly', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.00 MB');
  });

  it('creates clean export filenames for PNG and GIF', () => {
    expect(buildExportFilename()).toBe('binary-portrait.png');
    expect(buildExportFilename(undefined, 'gif')).toBe('binary-portrait.gif');
    expect(buildExportFilename('My Portrait 01.JPG')).toBe('my-portrait-01-binary-portrait.png');
    expect(buildExportFilename('My Portrait 01.JPG', 'gif')).toBe(
      'my-portrait-01-binary-portrait.gif',
    );
  });
});
