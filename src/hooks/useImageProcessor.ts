import { useCallback, useEffect, useRef, useState } from 'react';
import { removeImageBackground } from '../engine/backgroundRemoval';
import { renderBinaryArtFromUrl } from '../engine/binaryRenderer';
import { exportArtworkGif, exportCanvasFramePng, downloadBlobAsPng } from '../engine/exportService';
import { detectFaceLandmarks } from '../engine/faceLandmarkDetector';
import {
  buildExportFilename,
  canvasToPngBlob,
  loadImageFromUrl,
  validateImageFile,
} from '../engine/imageLoader';
import {
  buildArtworkViewerUrl,
  registerArtworkBroadcaster,
  saveArtworkForViewer,
} from '../lib/artworkTransfer';
import {
  BinaryArtworkData,
  DEFAULT_RENDER_SETTINGS,
  FaceDetectionResult,
  ImageDimensions,
  ProcessingProgress,
  RenderSettings,
} from '../types';

const INITIAL_PROGRESS: ProcessingProgress = {
  stage: 'idle',
  message: '',
  percent: null,
};

export function useImageProcessor() {
  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [originalDimensions, setOriginalDimensions] = useState<ImageDimensions | null>(null);

  const [transparentUrl, setTransparentUrl] = useState<string | null>(null);
  const [usedFullImage, setUsedFullImage] = useState(false);
  const [binaryUrl, setBinaryUrl] = useState<string | null>(null);
  const [binaryBlob, setBinaryBlob] = useState<Blob | null>(null);
  const [binaryArtwork, setBinaryArtwork] = useState<BinaryArtworkData | null>(null);
  const [binaryDimensions, setBinaryDimensions] = useState<ImageDimensions | null>(null);
  const [characterCount, setCharacterCount] = useState<number | null>(null);
  const [renderTimeMs, setRenderTimeMs] = useState<number | null>(null);

  const [settings, setSettings] = useState<RenderSettings>(DEFAULT_RENDER_SETTINGS);
  const [progress, setProgress] = useState<ProcessingProgress>(INITIAL_PROGRESS);
  const [gifExportProgress, setGifExportProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const originalUrlRef = useRef<string | null>(null);
  const transparentUrlRef = useRef<string | null>(null);
  const binaryUrlRef = useRef<string | null>(null);
  const binaryArtworkRef = useRef<BinaryArtworkData | null>(null);
  const faceDetectionRef = useRef<FaceDetectionResult | null>(null);
  const sessionTokenRef = useRef(0);
  const renderAbortRef = useRef<AbortController | null>(null);
  const gifAbortRef = useRef<AbortController | null>(null);
  const hasGeneratedRef = useRef(false);

  binaryArtworkRef.current = binaryArtwork;

  useEffect(() => {
    return registerArtworkBroadcaster(() => binaryArtworkRef.current);
  }, []);

  const revokeUrl = (ref: React.MutableRefObject<string | null>) => {
    if (ref.current) {
      URL.revokeObjectURL(ref.current);
      ref.current = null;
    }
  };

  const clearOutputs = useCallback(() => {
    renderAbortRef.current?.abort();
    renderAbortRef.current = null;
    gifAbortRef.current?.abort();
    gifAbortRef.current = null;
    hasGeneratedRef.current = false;

    revokeUrl(transparentUrlRef);
    revokeUrl(binaryUrlRef);

    setTransparentUrl(null);
    setUsedFullImage(false);
    setBinaryUrl(null);
    setBinaryBlob(null);
    setBinaryArtwork(null);
    setBinaryDimensions(null);
    setCharacterCount(null);
    setRenderTimeMs(null);
    setGifExportProgress(null);
  }, []);

  useEffect(() => {
    return () => {
      renderAbortRef.current?.abort();
      gifAbortRef.current?.abort();
      revokeUrl(originalUrlRef);
      revokeUrl(transparentUrlRef);
      revokeUrl(binaryUrlRef);
    };
  }, []);

  const ensureFaceDetection = useCallback(
    async (imgUrl: string, token: number): Promise<FaceDetectionResult | null> => {
      if (faceDetectionRef.current) {
        return faceDetectionRef.current;
      }
      try {
        const img = await loadImageFromUrl(imgUrl);
        if (sessionTokenRef.current !== token) return null;
        const detected = await detectFaceLandmarks(img);
        if (sessionTokenRef.current !== token) return null;
        faceDetectionRef.current = detected;
        return detected;
      } catch {
        return null;
      }
    },
    [],
  );

  const selectFile = useCallback(
    async (nextFile: File) => {
      setError(null);
      setProgress({ stage: 'validating', message: 'Validating image...', percent: null });

      const validation = validateImageFile(nextFile);
      if (!validation.valid) {
        setError(validation.error ?? 'Invalid image file.');
        setProgress(INITIAL_PROGRESS);
        return;
      }

      const token = ++sessionTokenRef.current;
      faceDetectionRef.current = null;
      clearOutputs();
      revokeUrl(originalUrlRef);

      const nextUrl = URL.createObjectURL(nextFile);
      originalUrlRef.current = nextUrl;

      try {
        const img = await loadImageFromUrl(nextUrl);
        if (sessionTokenRef.current !== token) {
          URL.revokeObjectURL(nextUrl);
          return;
        }

        setFile(nextFile);
        setOriginalUrl(nextUrl);
        setOriginalDimensions({
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
        });
        setProgress(INITIAL_PROGRESS);
      } catch (err) {
        URL.revokeObjectURL(nextUrl);
        if (originalUrlRef.current === nextUrl) {
          originalUrlRef.current = null;
        }
        setFile(null);
        setOriginalUrl(null);
        setOriginalDimensions(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load the selected image file.',
        );
        setProgress({ stage: 'error', message: 'Failed to load image', percent: null });
      }
    },
    [clearOutputs],
  );

  const removeImage = useCallback(() => {
    sessionTokenRef.current += 1;
    faceDetectionRef.current = null;
    clearOutputs();
    revokeUrl(originalUrlRef);
    setFile(null);
    setOriginalUrl(null);
    setOriginalDimensions(null);
    setError(null);
    setProgress(INITIAL_PROGRESS);
  }, [clearOutputs]);

  const executeBinaryRender = useCallback(
    async (
      subjectUrl: string,
      activeSettings: RenderSettings,
      token: number,
      sourceFilename?: string,
    ) => {
      renderAbortRef.current?.abort();
      const controller = new AbortController();
      renderAbortRef.current = controller;

      setError(null);

      // Run automatic face landmark analysis once per uploaded photo
      let faceResult = faceDetectionRef.current;
      if (!faceResult && originalUrlRef.current) {
        setProgress({
          stage: 'analyzing-image',
          message: 'Analyzing image composition & landmarks...',
          percent: null,
        });
        faceResult = await ensureFaceDetection(originalUrlRef.current, token);
        if (controller.signal.aborted || sessionTokenRef.current !== token) {
          return;
        }
      }

      setProgress({
        stage: 'rendering-binary',
        message: 'Rendering animated colourful binary portrait...',
        percent: null,
      });

      try {
        const result = await renderBinaryArtFromUrl(
          subjectUrl,
          activeSettings,
          controller.signal,
          sourceFilename,
          faceResult,
        );
        if (controller.signal.aborted || sessionTokenRef.current !== token) {
          return;
        }

        const pngBlob = await canvasToPngBlob(result.canvas);
        if (controller.signal.aborted || sessionTokenRef.current !== token) {
          return;
        }

        const nextBinaryUrl = URL.createObjectURL(pngBlob);
        revokeUrl(binaryUrlRef);
        binaryUrlRef.current = nextBinaryUrl;

        hasGeneratedRef.current = true;
        setBinaryUrl(nextBinaryUrl);
        setBinaryBlob(pngBlob);
        setBinaryArtwork(result.artwork);
        setBinaryDimensions(result.dimensions);
        setCharacterCount(result.characterCount);
        setRenderTimeMs(result.renderTimeMs);
        setProgress({ stage: 'ready', message: 'Binary portrait ready', percent: 100 });

        void saveArtworkForViewer(result.artwork);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (sessionTokenRef.current !== token) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to generate binary artwork.',
        );
        setProgress({ stage: 'error', message: 'Render failed', percent: null });
      }
    },
    [ensureFaceDetection],
  );

  const runBackgroundRemoval = useCallback(async () => {
    if (!file || !originalUrl) return;

    const token = sessionTokenRef.current;
    renderAbortRef.current?.abort();
    hasGeneratedRef.current = false;
    revokeUrl(transparentUrlRef);
    revokeUrl(binaryUrlRef);
    setTransparentUrl(null);
    setUsedFullImage(false);
    setBinaryUrl(null);
    setBinaryBlob(null);
    setBinaryArtwork(null);
    setBinaryDimensions(null);
    setCharacterCount(null);
    setRenderTimeMs(null);
    setError(null);

    setProgress({
      stage: 'removing-background',
      message: 'Initializing background-removal model...',
      percent: 0,
    });

    try {
      const { blob: transparentBlob, foregroundRatio } = await removeImageBackground(
        file,
        {
          onProgress: (message, percent) => {
            if (sessionTokenRef.current === token) {
              setProgress({
                stage: 'removing-background',
                message,
                percent,
              });
            }
          },
        },
      );

      if (sessionTokenRef.current !== token) {
        return;
      }

      // If background removal stripped almost the entire scene (e.g. landscape), fall back to full image
      if (foregroundRatio < 0.04) {
        setUsedFullImage(true);
        setTransparentUrl(originalUrl);
        setProgress({
          stage: 'ready',
          message:
            'No isolated foreground object found — keeping full scene for binary conversion.',
          percent: 100,
        });
        return;
      }

      const nextTransparentUrl = URL.createObjectURL(transparentBlob);
      transparentUrlRef.current = nextTransparentUrl;
      setTransparentUrl(nextTransparentUrl);
      setProgress({
        stage: 'ready',
        message: 'Background removed. Ready to generate binary portrait.',
        percent: 100,
      });
    } catch (err) {
      if (sessionTokenRef.current !== token) {
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Background removal failed. Please try again.',
      );
      setProgress({ stage: 'error', message: 'Background removal failed', percent: null });
    }
  }, [file, originalUrl]);

  const useFullImageSubject = useCallback(() => {
    if (!originalUrl) return;
    renderAbortRef.current?.abort();
    hasGeneratedRef.current = false;
    revokeUrl(transparentUrlRef);
    revokeUrl(binaryUrlRef);
    setBinaryUrl(null);
    setBinaryBlob(null);
    setBinaryArtwork(null);
    setBinaryDimensions(null);
    setCharacterCount(null);
    setRenderTimeMs(null);
    setError(null);

    setUsedFullImage(true);
    setTransparentUrl(originalUrl);
    setProgress({
      stage: 'ready',
      message: 'Using full image. Ready to generate binary art.',
      percent: 100,
    });
  }, [originalUrl]);

  const generateBinaryArt = useCallback(async () => {
    const targetUrl = transparentUrl ?? originalUrl;
    if (!targetUrl) return;
    if (!transparentUrl && originalUrl) {
      setUsedFullImage(true);
      setTransparentUrl(originalUrl);
    }
    await executeBinaryRender(
      targetUrl,
      settings,
      sessionTokenRef.current,
      file?.name,
    );
  }, [transparentUrl, originalUrl, settings, file?.name, executeBinaryRender]);

  // Live-update binary preview when controls change after initial generation
  useEffect(() => {
    if (!transparentUrl || !hasGeneratedRef.current) {
      return;
    }

    const token = sessionTokenRef.current;
    const timer = window.setTimeout(() => {
      void executeBinaryRender(transparentUrl, settings, token, file?.name);
    }, 120);

    return () => {
      window.clearTimeout(timer);
    };
  }, [settings, transparentUrl, file?.name, executeBinaryRender]);

  const openArtwork = useCallback(() => {
    const artwork = binaryArtworkRef.current;
    if (!artwork) return;

    void saveArtworkForViewer(artwork);
    const viewerUrl = buildArtworkViewerUrl(artwork.id);
    window.open(viewerUrl, '_blank');
  }, []);

  const downloadPng = useCallback(
    async (liveCanvas?: HTMLCanvasElement | null) => {
      if (liveCanvas) {
        await exportCanvasFramePng(liveCanvas, file?.name);
        return;
      }
      if (binaryBlob) {
        downloadBlobAsPng(binaryBlob, buildExportFilename(file?.name));
      }
    },
    [binaryBlob, file?.name],
  );

  const downloadGif = useCallback(async () => {
    const artwork = binaryArtworkRef.current;
    if (!artwork || gifAbortRef.current) return;

    const controller = new AbortController();
    gifAbortRef.current = controller;
    setError(null);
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
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to generate animated GIF.',
        );
      }
    } finally {
      if (gifAbortRef.current === controller) {
        gifAbortRef.current = null;
      }
      setGifExportProgress(null);
    }
  }, []);

  return {
    file,
    originalUrl,
    originalDimensions,
    transparentUrl,
    usedFullImage,
    binaryUrl,
    binaryArtwork,
    binaryDimensions,
    characterCount,
    renderTimeMs,
    settings,
    progress,
    gifExportProgress,
    error,
    exportFilename: buildExportFilename(file?.name),
    selectFile,
    removeImage,
    setSettings,
    runBackgroundRemoval,
    useFullImageSubject,
    generateBinaryArt,
    openArtwork,
    downloadPng,
    downloadGif,
  };
}
