import React, { useRef, useState } from 'react';
import { formatFileSize } from '../engine/imageLoader';
import { ImageDimensions } from '../types';

interface ImageUploaderProps {
  file: File | null;
  dimensions: ImageDimensions | null;
  disabled?: boolean;
  error: string | null;
  onFileSelect: (file: File) => void;
  onRemove: () => void;
}

export const ImageUploader: React.FC<ImageUploaderProps> = ({
  file,
  dimensions,
  disabled = false,
  error,
  onFileSelect,
  onRemove,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleOpenPicker = () => {
    if (!disabled) {
      inputRef.current?.click();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      onFileSelect(selected);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onFileSelect(dropped);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      handleOpenPicker();
    }
  };

  return (
    <section className="panel uploader-section" aria-label="Image Upload">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="sr-only"
        onChange={handleInputChange}
        disabled={disabled}
        aria-label="Choose an image file"
      />

      {!file ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          className={`dropzone${isDragging ? ' dropzone-active' : ''}${disabled ? ' dropzone-disabled' : ''}`}
          onClick={handleOpenPicker}
          onKeyDown={handleKeyDown}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="dropzone-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          <div className="dropzone-copy">
            <p className="dropzone-title">
              Drop a photograph here, or <span className="dropzone-link">browse files</span>
            </p>
            <p className="dropzone-subtitle">
              Supports JPG, PNG, and WEBP up to 15 MB. Processed locally in your browser.
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`file-bar${isDragging ? ' file-bar-dragging' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="file-meta">
            <span className="file-name" title={file.name}>
              {file.name}
            </span>
            <span className="file-details">
              {formatFileSize(file.size)}
              {dimensions ? ` • ${dimensions.width} × ${dimensions.height} px` : ''}
            </span>
          </div>
          <div className="file-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleOpenPicker}
              disabled={disabled}
            >
              Replace
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onRemove}
              disabled={disabled}
            >
              Remove
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}
    </section>
  );
};
