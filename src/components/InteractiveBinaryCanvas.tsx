import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AnimatedBinaryCanvasRenderer } from '../engine/canvasRenderer';
import { BinaryArtworkData } from '../types';

export interface InteractiveBinaryCanvasHandle {
  getCanvas: () => HTMLCanvasElement | null;
  replayReveal: () => void;
}

interface InteractiveBinaryCanvasProps {
  artwork: BinaryArtworkData;
  /** Circular magnification radius in CSS display pixels */
  radius: number;
  /** Maximum scale factor at cursor center (e.g., 2.0 for 2x) */
  maxScale: number;
  /** Whether continuous animation loop is running (play/pause) */
  animated?: boolean;
  /** Enable cursor spotlight and click ripples */
  cursorEffects?: boolean;
  /** Enable cinematic reveal animation on mount */
  revealAnimation?: boolean;
  /** Layout mode: 'contain' fits box to artwork, 'viewport' fills 100% of container with contain scaling */
  fitMode?: 'contain' | 'viewport';
  /** When true, displays at 1:1 native pixel scale inside scrollable containers */
  nativeZoom?: boolean;
  className?: string;
}

export const InteractiveBinaryCanvas = React.forwardRef<
  InteractiveBinaryCanvasHandle,
  InteractiveBinaryCanvasProps
>(
  (
    {
      artwork,
      radius,
      maxScale,
      animated = true,
      cursorEffects = true,
      revealAnimation = true,
      fitMode = 'contain',
      nativeZoom = false,
      className = '',
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rendererRef = useRef<AnimatedBinaryCanvasRenderer | null>(null);
    const [fitSize, setFitSize] = useState<{ width: number; height: number } | null>(null);
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
    );

    useImperativeHandle(ref, () => ({
      getCanvas: () => canvasRef.current,
      replayReveal: () => rendererRef.current?.replayReveal(),
    }));

    // Track prefers-reduced-motion live
    useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return;
      }
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => setPrefersReducedMotion(mq.matches);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }, []);

    // Initialize AnimatedBinaryCanvasRenderer when artwork changes
    useEffect(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas) return;

      const initialViewport =
        container && container.clientWidth > 0 && container.clientHeight > 0
          ? { width: container.clientWidth, height: container.clientHeight }
          : undefined;

      const renderer = new AnimatedBinaryCanvasRenderer(
        canvas,
        artwork,
        {
          animated,
          cursorEffects,
          revealAnimation,
          magnificationRadius: radius,
          magnificationMaxScale: maxScale,
          prefersReducedMotion,
          fitMode: nativeZoom ? 'contain' : fitMode,
        },
        initialViewport,
      );
      rendererRef.current = renderer;

      const onResize = () => renderer.syncBackingSize();
      window.addEventListener('resize', onResize);

      return () => {
        window.removeEventListener('resize', onResize);
        renderer.destroy();
        if (rendererRef.current === renderer) {
          rendererRef.current = null;
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [artwork]);

    // Sync options without recreating the renderer or restarting the reveal
    useEffect(() => {
      rendererRef.current?.updateOptions({
        animated,
        cursorEffects,
        revealAnimation,
        magnificationRadius: radius,
        magnificationMaxScale: maxScale,
        prefersReducedMotion,
        fitMode: nativeZoom ? 'contain' : fitMode,
      });
    }, [
      animated,
      cursorEffects,
      revealAnimation,
      radius,
      maxScale,
      prefersReducedMotion,
      fitMode,
      nativeZoom,
    ]);

    // Track container dimensions with ResizeObserver for both contain & cover modes
    useEffect(() => {
      if (nativeZoom) {
        setFitSize(null);
        return;
      }

      const container = containerRef.current;
      if (!container) return;

      const updateSize = () => {
        const boxW = container.clientWidth;
        const boxH = container.clientHeight;
        if (boxW <= 0 || boxH <= 0) return;

        if (fitMode === 'viewport') {
          setFitSize(null);
          rendererRef.current?.setViewportSize(boxW, boxH);
        } else {
          const scale = Math.min(boxW / artwork.width, boxH / artwork.height);
          setFitSize({
            width: Math.max(1, Math.floor(artwork.width * scale)),
            height: Math.max(1, Math.floor(artwork.height * scale)),
          });
          rendererRef.current?.syncBackingSize();
        }
      };

      updateSize();
      if (typeof ResizeObserver === 'undefined') {
        window.addEventListener('resize', updateSize);
        return () => window.removeEventListener('resize', updateSize);
      }

      const observer = new ResizeObserver(updateSize);
      observer.observe(container);
      return () => observer.disconnect();
    }, [artwork.width, artwork.height, fitMode, nativeZoom]);

    const canvasStyle: React.CSSProperties = nativeZoom
      ? {
          width: `${artwork.width}px`,
          height: `${artwork.height}px`,
          display: 'block',
          touchAction: 'none',
        }
      : fitMode === 'viewport'
        ? {
            width: '100%',
            height: '100%',
            display: 'block',
            touchAction: 'none',
          }
        : fitSize
          ? {
              width: `${fitSize.width}px`,
              height: `${fitSize.height}px`,
              display: 'block',
              touchAction: 'none',
            }
          : {
              maxWidth: '100%',
              maxHeight: '100%',
              display: 'block',
              touchAction: 'none',
            };

    return (
      <div
        ref={containerRef}
        style={
          nativeZoom
            ? { display: 'inline-block' }
            : {
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }
        }
      >
        <canvas
          ref={canvasRef}
          className={className}
          aria-label="Interactive animated colourful binary portrait made of 0 and 1 characters"
          style={canvasStyle}
          onPointerEnter={(e) =>
            rendererRef.current?.handlePointerMove(e.clientX, e.clientY)
          }
          onPointerMove={(e) =>
            rendererRef.current?.handlePointerMove(e.clientX, e.clientY)
          }
          onPointerDown={(e) =>
            rendererRef.current?.handlePointerDown(e.clientX, e.clientY)
          }
          onPointerUp={(e) => {
            if (e.pointerType === 'touch') {
              rendererRef.current?.handlePointerLeave();
            }
          }}
          onPointerLeave={() => rendererRef.current?.handlePointerLeave()}
          onPointerCancel={() => rendererRef.current?.handlePointerLeave()}
        />
      </div>
    );
  },
);

InteractiveBinaryCanvas.displayName = 'InteractiveBinaryCanvas';
