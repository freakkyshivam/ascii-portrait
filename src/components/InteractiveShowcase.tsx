import React, { useEffect, useRef, useState } from 'react';
import { loadHomepageDemoArtwork } from '../engine/demoArtwork';
import { useInteractiveArtworkViewer } from '../hooks/useInteractiveArtworkViewer';
import { BinaryArtworkData } from '../types';
import { InteractiveArtworkStage } from './InteractiveArtworkStage';

interface InteractiveShowcaseProps {
  src: string;
  alt: string;
  onLaunchApp: () => void;
}

export const InteractiveShowcase: React.FC<InteractiveShowcaseProps> = ({
  src,
  alt,
  onLaunchApp,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [artwork, setArtwork] = useState<BinaryArtworkData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const {
    canvasHandleRef,
    interactiveEnabled,
    isPlaying,
    magSettings,
    isFullscreen,
    toggleInteractive,
    resetView,
    toggleFullscreen,
  } = useInteractiveArtworkViewer(artwork, {
    fullscreenTargetRef: frameRef,
  });

  useEffect(() => {
    let cancelled = false;

    void loadHomepageDemoArtwork()
      .then((generated) => {
        if (!cancelled) {
          setArtwork(generated);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      ref={frameRef}
      className={`showcase-frame hero-showcase-frame${isFullscreen ? ' is-fullscreen' : ''}`}
    >
      <div className="showcase-topbar">
        <span className="showcase-badge">
          <span className="showcase-dot" aria-hidden="true" />
          Made with ASCII Portrait
        </span>
        <div className="showcase-actions">
          <button
            type="button"
            className={`btn-inline${interactiveEnabled ? ' is-active' : ''}`}
            onClick={toggleInteractive}
            disabled={!artwork}
            aria-pressed={interactiveEnabled}
          >
            Interactive Preview
          </button>
          <button
            type="button"
            className="btn-inline"
            onClick={() => void resetView()}
            disabled={!artwork}
          >
            Reset View
          </button>
          <button
            type="button"
            className="btn-inline"
            onClick={() => void toggleFullscreen()}
            disabled={!artwork}
          >
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </div>

      {!loadFailed ? (
        <div className="hero-artwork-stage">
          {artwork ? (
            <InteractiveArtworkStage
              artwork={artwork}
              canvasHandleRef={canvasHandleRef}
              interactiveEnabled={interactiveEnabled}
              isPlaying={isPlaying}
              magSettings={magSettings}
            />
          ) : (
            <img
              src={src}
              alt={alt}
              className="hero-artwork-img"
              loading="eager"
              decoding="async"
              draggable={false}
              onError={() => setLoadFailed(true)}
            />
          )}

          {interactiveEnabled && artwork && (
            <div className="hero-cursor-hint is-visible" aria-hidden="true">
              <span className="cursor-hint-dot" />
              Hover to magnify • Click to ripple
            </div>
          )}
        </div>
      ) : (
        <div className="showcase-fallback" role="status">
          <p className="showcase-fallback-title">
            Demo preview image not found at <code>{src}</code>
          </p>
          <p className="showcase-fallback-desc">
            Place your artwork at <code>public/images/ascii-portrait-demo.png</code> or
            open the workspace to generate a portrait.
          </p>
          <button type="button" className="btn btn-secondary" onClick={onLaunchApp}>
            Launch Workspace
          </button>
        </div>
      )}
    </div>
  );
};
