import { useCallback, useEffect, useRef, useState } from 'react';
import { InteractiveBinaryCanvasHandle } from '../components/InteractiveBinaryCanvas';
import { exportArtworkGif, exportCanvasFramePng } from '../engine/exportService';
import {
  BinaryArtworkData,
  DEFAULT_MAGNIFICATION_SETTINGS,
  MagnificationSettings,
} from '../types';

export interface UseInteractiveArtworkViewerOptions {
  /** Element to request fullscreen on (defaults to document.documentElement) */
  fullscreenTargetRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Shared controller hook powering both the generated-artwork viewer and the
 * homepage interactive showcase so magnification, animation, reset, and fullscreen
 * behave identically across both views.
 */
export function useInteractiveArtworkViewer(
  artwork: BinaryArtworkData | null,
  options?: UseInteractiveArtworkViewerOptions,
) {
  const canvasHandleRef = useRef<InteractiveBinaryCanvasHandle>(null);
  const gifAbortRef = useRef<AbortController | null>(null);

  const [interactiveEnabled, setInteractiveEnabled] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [magSettings, setMagSettings] = useState<MagnificationSettings>(
    DEFAULT_MAGNIFICATION_SETTINGS,
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [gifExportProgress, setGifExportProgress] = useState<number | null>(null);

  const getFullscreenElement = useCallback((): HTMLElement => {
    return options?.fullscreenTargetRef?.current ?? document.documentElement;
  }, [options?.fullscreenTargetRef]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const target = options?.fullscreenTargetRef?.current;
      if (target) {
        setIsFullscreen(document.fullscreenElement === target);
      } else {
        setIsFullscreen(Boolean(document.fullscreenElement));
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [options?.fullscreenTargetRef]);

  useEffect(() => {
    return () => {
      gifAbortRef.current?.abort();
    };
  }, []);

  const toggleInteractive = useCallback(() => {
    setInteractiveEnabled((prev) => !prev);
  }, []);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const replayReveal = useCallback(() => {
    setIsPlaying(true);
    canvasHandleRef.current?.replayReveal();
  }, []);

  const resetView = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore if browser rejects exitFullscreen
      }
    }
    setInteractiveEnabled(true);
    setIsPlaying(true);
    setMagSettings(DEFAULT_MAGNIFICATION_SETTINGS);
    canvasHandleRef.current?.replayReveal();
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const target = getFullscreenElement();
    try {
      if (document.fullscreenElement !== target && !document.fullscreenElement) {
        await target.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser rejects fullscreen request
    }
  }, [getFullscreenElement]);

  const downloadFrame = useCallback(() => {
    const canvas = canvasHandleRef.current?.getCanvas();
    if (!canvas || !artwork) return;
    void exportCanvasFramePng(canvas, artwork.sourceFilename);
  }, [artwork]);

  const downloadGif = useCallback(async () => {
    if (!artwork || gifAbortRef.current) return;

    const controller = new AbortController();
    gifAbortRef.current = controller;
    setGifExportProgress(0);

    try {
      await exportArtworkGif(artwork, {
        signal: controller.signal,
        onProgress: (percent) => {
          if (!controller.signal.aborted) {
            setGifExportProgress(percent);
          }
        },
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        console.error(err);
      }
    } finally {
      if (gifAbortRef.current === controller) {
        gifAbortRef.current = null;
      }
      setGifExportProgress(null);
    }
  }, [artwork]);

  return {
    canvasHandleRef,
    interactiveEnabled,
    isPlaying,
    magSettings,
    isFullscreen,
    gifExportProgress,
    setMagSettings,
    toggleInteractive,
    togglePlay,
    replayReveal,
    resetView,
    toggleFullscreen,
    downloadFrame,
    downloadGif,
  };
}
