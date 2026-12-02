import { useCallback, useEffect, useState } from 'react';
import { ArtworkViewer } from './components/ArtworkViewer';
import { DownloadButton } from './components/DownloadButton';
import { ImagePreview } from './components/ImagePreview';
import { ImageUploader } from './components/ImageUploader';
import { LandingPage } from './components/LandingPage';
import { ProcessingControls } from './components/ProcessingControls';
import { useImageProcessor } from './hooks/useImageProcessor';
import './App.css';

type AppRoute =
  | { kind: 'landing' }
  | { kind: 'workspace' }
  | { kind: 'viewer'; artworkId: string };

function resolveRoute(): AppRoute {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  const id = params.get('id');

  if (view === 'artwork' && id) {
    return { kind: 'viewer', artworkId: id };
  }

  if (view === 'app' || window.location.pathname === '/app') {
    return { kind: 'workspace' };
  }

  return { kind: 'landing' };
}

interface WorkspaceProps {
  onNavigateHome: () => void;
}

function Workspace({ onNavigateHome }: WorkspaceProps) {
  const {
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
    exportFilename,
    selectFile,
    removeImage,
    setSettings,
    runBackgroundRemoval,
    useFullImageSubject,
    generateBinaryArt,
    openArtwork,
    downloadPng,
    downloadGif,
  } = useImageProcessor();

  const isRemovingBg = progress.stage === 'removing-background';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <div className="workspace-title-group">
            <button
              type="button"
              className="btn-inline"
              onClick={onNavigateHome}
              title="Back to ASCII Portrait home"
            >
              ← Home
            </button>
            <h1 className="app-title">ASCII Portrait</h1>
          </div>
          <span className="privacy-pill">Client-side only • No uploads</span>
        </div>
        <p className="app-description">
          Transform portraits, animals, objects, and scenes into animated colourful ASCII typography on a pure black background.
        </p>
      </header>

      <main className="app-main">
        <ImageUploader
          file={file}
          dimensions={originalDimensions}
          disabled={isRemovingBg}
          error={error}
          onFileSelect={selectFile}
          onRemove={removeImage}
        />

        <ImagePreview
          originalUrl={originalUrl}
          transparentUrl={transparentUrl}
          usedFullImage={usedFullImage}
          binaryArtwork={binaryArtwork}
          originalDimensions={originalDimensions}
          binaryDimensions={binaryDimensions}
          characterCount={characterCount}
          progress={progress}
        />

        <ProcessingControls
          settings={settings}
          hasOriginal={Boolean(originalUrl)}
          hasTransparent={Boolean(transparentUrl)}
          usedFullImage={usedFullImage}
          stage={progress.stage}
          onSettingsChange={setSettings}
          onRemoveBackground={runBackgroundRemoval}
          onUseFullImage={useFullImageSubject}
          onGenerateBinary={generateBinaryArt}
        />

        <DownloadButton
          binaryUrl={binaryUrl}
          hasArtwork={Boolean(binaryArtwork)}
          filename={exportFilename}
          dimensions={binaryDimensions}
          renderTimeMs={renderTimeMs}
          gifProgress={gifExportProgress}
          disabled={isRemovingBg}
          onOpenArtwork={openArtwork}
          onDownload={() => void downloadPng()}
          onDownloadGif={() => void downloadGif()}
        />
      </main>
    </div>
  );
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute());

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((target: 'landing' | 'workspace') => {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    if (target === 'workspace') {
      url.pathname = '/';
      url.searchParams.set('view', 'app');
    } else {
      url.pathname = '/';
    }
    window.history.pushState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'auto' });
    setRoute(resolveRoute());
  }, []);

  if (route.kind === 'viewer') {
    return <ArtworkViewer artworkId={route.artworkId} />;
  }

  if (route.kind === 'workspace') {
    return <Workspace onNavigateHome={() => navigateTo('landing')} />;
  }

  return <LandingPage onLaunchApp={() => navigateTo('workspace')} />;
}

export default App;
