import React from 'react';
import { ImageDimensions } from '../types';

interface DownloadButtonProps {
  binaryUrl: string | null;
  hasArtwork: boolean;
  filename: string;
  dimensions: ImageDimensions | null;
  renderTimeMs: number | null;
  disabled?: boolean;
  onOpenArtwork: () => void;
  onDownload: () => void;
}

export const DownloadButton: React.FC<DownloadButtonProps> = ({
  binaryUrl,
  hasArtwork,
  filename,
  dimensions,
  renderTimeMs,
  disabled = false,
  onOpenArtwork,
  onDownload,
}) => {
  return (
    <section className="panel export-section" aria-label="Export Artwork">
      <div className="export-info">
        <h2 className="section-title">View &amp; Export Artwork</h2>
        <p className="section-subtitle">
          {binaryUrl && dimensions
            ? `Ready as ${filename} (${dimensions.width} × ${dimensions.height} PNG${renderTimeMs !== null ? ` • rendered in ${renderTimeMs} ms` : ''})`
            : 'Generate your binary portrait to open the interactive viewer or download PNG.'}
        </p>
      </div>
      <div className="export-actions">
        <button
          type="button"
          className="btn btn-secondary btn-export"
          onClick={onOpenArtwork}
          disabled={!hasArtwork || disabled}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
          Open Artwork
        </button>
        <button
          type="button"
          className="btn btn-primary btn-export"
          onClick={onDownload}
          disabled={!binaryUrl || disabled}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Download PNG
        </button>
      </div>
    </section>
  );
};
