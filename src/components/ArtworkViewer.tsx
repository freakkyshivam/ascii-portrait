import React, { useCallback, useEffect, useRef, useState } from 'react';
import { exportCanvasFramePng } from '../engine/exportService';
import { loadArtworkForViewer } from '../lib/artworkTransfer';
import {
  BinaryArtworkData,
  DEFAULT_MAGNIFICATION_SETTINGS,
  MagnificationSettings,
} from '../types';
import {
  InteractiveBinaryCanvas,
  InteractiveBinaryCanvasHandle,
} from './InteractiveBinaryCanvas';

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
  const canvasHandleRef = useRef<InteractiveBinaryCanvasHandle>(null);

  const [artwork, setArtwork] = useState<BinaryArtworkData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [magSettings, setMagSettings] = useState<MagnificationSettings>(
    DEFAULT_MAGNIFICATION_SETTINGS,
  );
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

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

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser rejects fullscreen request
    }
  }, []);

  const handleDownloadFrame = useCallback(() => {
    const canvas = canvasHandleRef.current?.getCanvas();
    if (!canvas || !artwork) return;
    void exportCanvasFramePng(canvas, artwork.sourceFilename);
  }, [artwork]);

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
          <span className="viewer-title">Binary Portrait</span>
          {artwork && (
            <span className="viewer-meta">
              {describeSegmentation(artwork)} • {artwork.count.toLocaleString()} chars
            </span>
          )}
        </div>

        <div className="viewer-controls">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setIsPlaying((prev) => !prev)}
            disabled={!artwork}
          >
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setIsPlaying(true);
              canvasHandleRef.current?.replayReveal();
            }}
            disabled={!artwork}
            title="Replay cinematic character reveal"
          >
            Replay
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
            onClick={handleDownloadFrame}
            disabled={!artwork}
          >
            Download Frame
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleToggleFullscreen}
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </header>

      <main className="viewer-stage">
        {loading ? (
          <div className="preview-status" role="status">
            <div className="spinner" aria-hidden="true" />
            <p className="status-text">Loading interactive binary artwork...</p>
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
              Return to Binary Portrait
            </button>
          </div>
        ) : (
          <InteractiveBinaryCanvas
            ref={canvasHandleRef}
            artwork={artwork}
            radius={magSettings.radius}
            maxScale={magSettings.maxScale}
            animated={isPlaying}
            cursorEffects
            revealAnimation
            fitMode="viewport"
          />
        )}
      </main>
    </div>
  );
};
