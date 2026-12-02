import React, { useCallback, useEffect, useState } from 'react';
import { useInteractiveArtworkViewer } from '../hooks/useInteractiveArtworkViewer';
import { loadArtworkForViewer } from '../lib/artworkTransfer';
import { BinaryArtworkData } from '../types';
import { InteractiveArtworkStage } from './InteractiveArtworkStage';

interface ArtworkViewerProps {
  artworkId: string;
}

function describeSegmentation(artwork: BinaryArtworkData): string {
  const { segmentation } = artwork;
  if (segmentation.enableFaceAnimations) {
    return 'Portrait • Face & Eye Tracking + Hair + Breathing';
  }
  if (segmentation.faceDetected) {
    return 'Portrait • Hair & Breathing Motion';
  }
  if (segmentation.category === 'subject') {
    return 'Subject • Interactive + Edge Sway';
  }
  return 'Scene • Interactive Motion';
}

export const ArtworkViewer: React.FC<ArtworkViewerProps> = ({ artworkId }) => {
  const [artwork, setArtwork] = useState<BinaryArtworkData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const {
    canvasHandleRef,
    interactiveEnabled,
    isPlaying,
    magSettings,
    isFullscreen,
    gifExportProgress,
    setMagSettings,
    toggleInteractive,
    togglePlay,
    resetView,
    toggleFullscreen,
    downloadFrame,
    downloadGif,
  } = useInteractiveArtworkViewer(artwork);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    void loadArtworkForViewer(artworkId).then((loaded) => {
      if (cancelled) return;
      if (loaded) {
        setArtwork(loaded);
      } else {
        setNotFound(true);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [artworkId]);

  const handleCloseOrBack = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
    }

    window.close();

    window.setTimeout(() => {
      if (!window.closed) {
        const baseUrl = new URL(window.location.href);
        baseUrl.search = '';
        baseUrl.hash = '';
        window.location.assign(baseUrl.toString());
      }
    }, 150);
  }, []);

  return (
    <div className="viewer-shell">
      <header className="viewer-toolbar">
        <div className="viewer-left">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleCloseOrBack}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Close
          </button>
          <span className="viewer-title">ASCII Portrait</span>
          {artwork && (
            <span className="viewer-meta">
              {describeSegmentation(artwork)} • {artwork.count.toLocaleString()} chars
            </span>
          )}
        </div>

        <div className="viewer-controls">
          <button
            type="button"
            className={`btn btn-secondary${interactiveEnabled ? ' btn-toggle-active' : ''}`}
            onClick={toggleInteractive}
            disabled={!artwork}
            aria-pressed={interactiveEnabled}
          >
            Interactive Preview
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={togglePlay}
            disabled={!artwork}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void resetView()}
            disabled={!artwork}
            title="Reset magnification and replay reveal"
          >
            Reset View
          </button>

          <label className="viewer-slider">
            <span className="viewer-slider-label">
              Radius <strong>{magSettings.radius}px</strong>
            </span>
            <input
              type="range"
              min={40}
              max={240}
              step={5}
              value={magSettings.radius}
              disabled={!interactiveEnabled}
              onChange={(e) =>
                setMagSettings((prev) => ({
                  ...prev,
                  radius: Number(e.target.value),
                }))
              }
            />
          </label>

          <label className="viewer-slider">
            <span className="viewer-slider-label">
              Strength <strong>{magSettings.maxScale.toFixed(1)}x</strong>
            </span>
            <input
              type="range"
              min={1.2}
              max={3.5}
              step={0.1}
              value={magSettings.maxScale}
              disabled={!interactiveEnabled}
              onChange={(e) =>
                setMagSettings((prev) => ({
                  ...prev,
                  maxScale: Number(e.target.value),
                }))
              }
            />
          </label>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void downloadGif()}
            disabled={!artwork || gifExportProgress !== null}
          >
            {gifExportProgress !== null ? `GIF ${gifExportProgress}%` : 'Download GIF'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={downloadFrame}
            disabled={!artwork}
          >
            Download PNG
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </header>

      <main className="viewer-stage">
        {loading ? (
          <div className="preview-status" role="status">
            <div className="spinner" aria-hidden="true" />
            <p className="status-text">Loading interactive ASCII artwork...</p>
          </div>
        ) : notFound || !artwork ? (
          <div className="viewer-empty">
            <p className="status-text">
              This interactive artwork session is no longer available.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCloseOrBack}
            >
              Return to ASCII Portrait
            </button>
          </div>
        ) : (
          <InteractiveArtworkStage
            artwork={artwork}
            canvasHandleRef={canvasHandleRef}
            interactiveEnabled={interactiveEnabled}
            isPlaying={isPlaying}
            magSettings={magSettings}
          />
        )}
      </main>
    </div>
  );
};
