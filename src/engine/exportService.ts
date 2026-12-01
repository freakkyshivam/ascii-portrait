import { buildExportFilename, canvasToPngBlob } from './imageLoader';

/**
 * Triggers a PNG download for a Blob.
 */
export function downloadBlobAsPng(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports the current live frame of a canvas element as a high-resolution PNG.
 */
export async function exportCanvasFramePng(
  canvas: HTMLCanvasElement,
  originalFilename?: string,
): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  downloadBlobAsPng(blob, buildExportFilename(originalFilename));
}
