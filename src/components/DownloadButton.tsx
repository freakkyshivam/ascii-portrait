import React from 'react';
import { ImageDimensions } from '../types';

interface DownloadButtonProps {
  binaryUrl: string | null;
  hasArtwork: boolean;
  filename: string;
  dimensions: ImageDimensions | null;
  renderTimeMs: number | null;
  gifProgress: number | null;
  disabled?: boolean;
  onOpenArtwork: () => void;
  onDownload: () => void;
  onDownloadGif: () => void;
}

export const DownloadButton: React.FC<DownloadButtonProps> = ({
  binaryUrl,
  hasArtwork,
  filename,
  dimensions,
  renderTimeMs,
  gifProgress,
  disabled = false,
  onOpenArtwork,
  onDownload,
  onDownloadGif,
}) => {
  const isExportingGif = gifProgress !== null;

  return (
    <section className="panel export-section" aria-label="Export Artwork">
      <div className="export-info">
        <h2 className="section-title">View &amp; Export Artwork</h2>
        <p className="section-subtitle">
          {isExportingGif
            ? `Encoding animated GIF loop (${gifProgress}%)...`
            : binaryUrl && dimensions
              ? `Ready as ${filename} (${dimensions.width} × ${dimensions.height} PNG${renderTimeMs !== null ? ` • rendered in ${renderTimeMs} ms` : ''})`
              : 'Generate your artwork to open the interactive viewer or download PNG / GIF.'}
        </p>
        {isExportingGif && (
          <div className="progress-track export-gif-track" aria-label="GIF export progress">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, Math.max(0, gifProgress))}%` }}
            />
          </div>
        )}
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
          className="btn btn-secondary btn-export"
          onClick={onDownloadGif}
          disabled={!hasArtwork || disabled || isExportingGif}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="2" y="4" width="20" height="16" rx="2" />
            <polygon points="10 9 16 12 10 15 10 9" />
          </svg>
          {isExportingGif ? `GIF ${gifProgress}%` : 'Download GIF'}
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
