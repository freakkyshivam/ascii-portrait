import React, { useState } from 'react';
import {
  BinaryArtworkData,
  DEFAULT_MAGNIFICATION_SETTINGS,
  ImageDimensions,
  ProcessingProgress,
} from '../types';
import { InteractiveBinaryCanvas } from './InteractiveBinaryCanvas';

interface ImagePreviewProps {
  originalUrl: string | null;
  transparentUrl: string | null;
  usedFullImage: boolean;
  binaryArtwork: BinaryArtworkData | null;
  originalDimensions: ImageDimensions | null;
  binaryDimensions: ImageDimensions | null;
  characterCount: number | null;
  progress: ProcessingProgress;
}

function getDetectionBadge(artwork: BinaryArtworkData): string {
  const { segmentation } = artwork;
  if (segmentation.enableFaceAnimations) return 'Face + Eye + Hair';
  if (segmentation.faceDetected) return 'Portrait';
  if (segmentation.category === 'subject') return 'Subject';
  return 'Full Scene';
}

export const ImagePreview: React.FC<ImagePreviewProps> = ({
  originalUrl,
  transparentUrl,
  usedFullImage,
  binaryArtwork,
  originalDimensions,
  binaryDimensions,
  characterCount,
  progress,
}) => {
  const [inspectZoom, setInspectZoom] = useState(false);
  const [isAnimating, setIsAnimating] = useState(true);

  const isRemovingBg = progress.stage === 'removing-background';
  const isAnalyzingOrRendering =
    progress.stage === 'analyzing-image' || progress.stage === 'rendering-binary';

  return (
    <section className="preview-grid" aria-label="Image Previews">
      {/* 1. Original Image */}
      <article className="panel preview-card">
        <header className="preview-header">
          <div className="preview-title-group">
            <span className="step-index">01</span>
            <h2>Original Image</h2>
          </div>
          {originalDimensions && (
            <span className="preview-badge">
              {originalDimensions.width} × {originalDimensions.height}
            </span>
          )}
        </header>
        <div className="preview-stage">
          {originalUrl ? (
            <img
              src={originalUrl}
              alt="Original uploaded photograph"
              className="preview-image"
            />
          ) : (
            <div className="preview-empty">
              <span>No photograph uploaded</span>
            </div>
          )}
        </div>
      </article>

      {/* 2. Background Removed / Prepared Subject */}
      <article className="panel preview-card">
        <header className="preview-header">
          <div className="preview-title-group">
            <span className="step-index">02</span>
            <h2>{usedFullImage ? 'Prepared Scene' : 'Background Removed'}</h2>
          </div>
          {transparentUrl && (
            <span className="preview-badge">
              {usedFullImage ? 'Full Image' : 'Transparent PNG'}
            </span>
          )}
        </header>
        <div className="preview-stage preview-stage-checker">
          {isRemovingBg ? (
            <div className="preview-status" role="status" aria-live="polite">
              <div className="spinner" aria-hidden="true" />
              <p className="status-text">{progress.message}</p>
              {progress.percent !== null && (
                <div className="progress-track" aria-label="Background removal progress">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
                  />
                </div>
              )}
            </div>
          ) : transparentUrl ? (
            <img
              src={transparentUrl}
              alt={usedFullImage ? 'Full scene ready for conversion' : 'Subject with background removed'}
              className="preview-image"
            />
          ) : (
            <div className="preview-empty">
              <span>
                {originalUrl
                  ? 'Click "Remove Background" or "Generate Binary Art"'
                  : 'Waiting for uploaded image'}
              </span>
            </div>
          )}
        </div>
      </article>

      {/* 3. Generated Animated ASCII Artwork */}
      <article className="panel preview-card preview-card-featured">
        <header className="preview-header">
          <div className="preview-title-group">
            <span className="step-index">03</span>
            <h2>ASCII Artwork</h2>
          </div>
          <div className="preview-header-right">
            {binaryArtwork && (
              <span className="preview-badge">
                {getDetectionBadge(binaryArtwork)} • {characterCount?.toLocaleString()} chars
              </span>
            )}
            {binaryArtwork && (
              <button
                type="button"
                className="btn-inline"
                onClick={() => setIsAnimating((prev) => !prev)}
                title={isAnimating ? 'Pause live animation' : 'Play live animation'}
              >
                {isAnimating ? 'Pause' : 'Play'}
              </button>
            )}
            {binaryDimensions && binaryArtwork && (
              <button
                type="button"
                className="btn-inline"
                onClick={() => setInspectZoom((prev) => !prev)}
                title={inspectZoom ? 'Fit preview to frame' : 'Zoom in to inspect individual ASCII characters'}
              >
                {inspectZoom ? 'Fit' : '1:1 Zoom'}
              </button>
            )}
          </div>
        </header>
        <div
          className={`preview-stage preview-stage-black${inspectZoom && binaryArtwork ? ' preview-stage-zoom' : ''}`}
        >
          {isAnalyzingOrRendering ? (
            <div className="preview-status" role="status" aria-live="polite">
              <div className="spinner" aria-hidden="true" />
              <p className="status-text">{progress.message}</p>
            </div>
          ) : binaryArtwork ? (
            <InteractiveBinaryCanvas
              artwork={binaryArtwork}
              radius={DEFAULT_MAGNIFICATION_SETTINGS.radius}
              maxScale={DEFAULT_MAGNIFICATION_SETTINGS.maxScale}
              animated={isAnimating}
              cursorEffects
              revealAnimation
              nativeZoom={inspectZoom}
            />
          ) : (
            <div className="preview-empty">
              <span>
                {transparentUrl || originalUrl
                  ? 'Click "Generate Binary Art" to render artwork'
                  : 'Waiting for image upload'}
              </span>
            </div>
          )}
        </div>
      </article>
    </section>
  );
};
