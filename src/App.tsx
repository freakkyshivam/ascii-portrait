import { useMemo } from 'react';
import { ArtworkViewer } from './components/ArtworkViewer';
import { DownloadButton } from './components/DownloadButton';
import { ImagePreview } from './components/ImagePreview';
import { ImageUploader } from './components/ImageUploader';
import { ProcessingControls } from './components/ProcessingControls';
import { useImageProcessor } from './hooks/useImageProcessor';
import './App.css';

function Workspace() {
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
  } = useImageProcessor();

  const isRemovingBg = progress.stage === 'removing-background';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <h1 className="app-title">ASCII Portrait</h1>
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
          disabled={isRemovingBg}
          onOpenArtwork={openArtwork}
          onDownload={() => void downloadPng()}
        />
      </main>
    </div>
  );
}

export function App() {
  const viewerId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'artwork') {
      return params.get('id');
    }
    return null;
  }, []);

  if (viewerId) {
    return <ArtworkViewer artworkId={viewerId} />;
  }

  return <Workspace />;
}

export default App;
