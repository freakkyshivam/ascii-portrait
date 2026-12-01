import React from 'react';
import {
  ASCII_RAMP_PRESETS,
  AsciiRampPresetId,
} from '../engine/asciiRamp';
import { DEFAULT_RENDER_SETTINGS, ProcessingStage, RenderSettings } from '../types';

interface ProcessingControlsProps {
  settings: RenderSettings;
  hasOriginal: boolean;
  hasTransparent: boolean;
  usedFullImage: boolean;
  stage: ProcessingStage;
  onSettingsChange: (next: RenderSettings) => void;
  onRemoveBackground: () => void;
  onUseFullImage: () => void;
  onGenerateBinary: () => void;
}

export const ProcessingControls: React.FC<ProcessingControlsProps> = ({
  settings,
  hasOriginal,
  hasTransparent,
  usedFullImage,
  stage,
  onSettingsChange,
  onRemoveBackground,
  onUseFullImage,
  onGenerateBinary,
}) => {
  const isBusy =
    stage === 'removing-background' ||
    stage === 'validating' ||
    stage === 'analyzing-image';
  const isRendering = stage === 'rendering-binary';

  const updateField = <K extends keyof RenderSettings>(
    key: K,
    value: RenderSettings[K],
  ) => {
    onSettingsChange({
      ...settings,
      [key]: value,
    });
  };

  const handlePresetChange = (presetId: AsciiRampPresetId) => {
    if (presetId === 'custom') {
      onSettingsChange({
        ...settings,
        asciiPreset: 'custom',
      });
      return;
    }

    const found = ASCII_RAMP_PRESETS.find((p) => p.id === presetId);
    onSettingsChange({
      ...settings,
      asciiPreset: presetId,
      asciiRamp: found ? found.ramp : settings.asciiRamp,
    });
  };

  const isDefault =
    settings.characterSize === DEFAULT_RENDER_SETTINGS.characterSize &&
    settings.characterSpacing === DEFAULT_RENDER_SETTINGS.characterSpacing &&
    settings.brightness === DEFAULT_RENDER_SETTINGS.brightness &&
    settings.contrast === DEFAULT_RENDER_SETTINGS.contrast &&
    settings.gamma === DEFAULT_RENDER_SETTINGS.gamma &&
    settings.asciiPreset === DEFAULT_RENDER_SETTINGS.asciiPreset &&
    settings.asciiRamp === DEFAULT_RENDER_SETTINGS.asciiRamp;

  return (
    <section className="panel controls-section" aria-label="Processing and Rendering Controls">
      <div className="controls-header">
        <div>
          <h2 className="section-title">Rendering Controls</h2>
          <p className="section-subtitle">
            Remove background for portraits/objects, or keep full image for landscapes and scenes.
          </p>
        </div>
        <div className="action-buttons">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRemoveBackground}
            disabled={!hasOriginal || isBusy}
          >
            {stage === 'removing-background'
              ? 'Removing Background...'
              : hasTransparent && !usedFullImage
                ? 'Re-run Background Removal'
                : 'Remove Background'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onUseFullImage}
            disabled={!hasOriginal || isBusy || (hasTransparent && usedFullImage)}
            title="Skip background removal for landscapes, illustrations, or full-frame scenes"
          >
            Keep Full Image
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onGenerateBinary}
            disabled={!hasOriginal || isBusy || isRendering}
          >
            {isRendering ? 'Generating...' : 'Generate Artwork'}
          </button>
        </div>
      </div>

      <div className="sliders-grid">
        <label className="control-item">
          <div className="control-label-row">
            <span className="control-name">Character Size</span>
            <span className="control-value">{settings.characterSize} px</span>
          </div>
          <input
            type="range"
            min={8}
            max={28}
            step={1}
            value={settings.characterSize}
            disabled={isBusy}
            onChange={(e) => updateField('characterSize', Number(e.target.value))}
          />
          <span className="control-hint">Controls glyph legibility vs fine detail</span>
        </label>

        <label className="control-item">
          <div className="control-label-row">
            <span className="control-name">Character Spacing</span>
            <span className="control-value">{settings.characterSpacing.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.9}
            max={1.7}
            step={0.02}
            value={settings.characterSpacing}
            disabled={isBusy}
            onChange={(e) => updateField('characterSpacing', Number(e.target.value))}
          />
          <span className="control-hint">Balances horizontal and vertical separation</span>
        </label>

        <label className="control-item">
          <div className="control-label-row">
            <span className="control-name">Brightness</span>
            <span className="control-value">
              {settings.brightness > 0 ? `+${settings.brightness}%` : `${settings.brightness}%`}
            </span>
          </div>
          <input
            type="range"
            min={-40}
            max={50}
            step={1}
            value={settings.brightness}
            disabled={isBusy}
            onChange={(e) => updateField('brightness', Number(e.target.value))}
          />
          <span className="control-hint">Lifts darker tones without clipping highlights</span>
        </label>

        <label className="control-item">
          <div className="control-label-row">
            <span className="control-name">Contrast</span>
            <span className="control-value">
              {settings.contrast > 0 ? `+${settings.contrast}%` : `${settings.contrast}%`}
            </span>
          </div>
          <input
            type="range"
            min={-40}
            max={50}
            step={1}
            value={settings.contrast}
            disabled={isBusy}
            onChange={(e) => updateField('contrast', Number(e.target.value))}
          />
          <span className="control-hint">Sharpens tonal separation on facial features</span>
        </label>

        <label className="control-item">
          <div className="control-label-row">
            <span className="control-name">Gamma</span>
            <span className="control-value">{settings.gamma.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.55}
            max={1.45}
            step={0.05}
            value={settings.gamma}
            disabled={isBusy}
            onChange={(e) => updateField('gamma', Number(e.target.value))}
          />
          <span className="control-hint">Lower values recover shadow &amp; skin midtones</span>
        </label>
      </div>

      <div className="ramp-bar">
        <label className="ramp-select-wrap">
          <span className="control-name">ASCII Ramp</span>
          <select
            className="dark-select"
            value={settings.asciiPreset}
            disabled={isBusy}
            onChange={(e) => handlePresetChange(e.target.value as AsciiRampPresetId)}
          >
            {ASCII_RAMP_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
            <option value="custom">Custom Ramp</option>
          </select>
        </label>

        <label className="ramp-input-wrap">
          <span className="control-hint">Light → Dense characters</span>
          <input
            type="text"
            className="dark-input"
            value={settings.asciiRamp}
            disabled={isBusy}
            spellCheck={false}
            aria-label="ASCII character ramp from sparse to dense"
            onChange={(e) =>
              onSettingsChange({
                ...settings,
                asciiPreset: 'custom',
                asciiRamp: e.target.value,
              })
            }
          />
        </label>

        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onSettingsChange(DEFAULT_RENDER_SETTINGS)}
          disabled={isDefault || isBusy}
        >
          Reset Defaults
        </button>
      </div>
    </section>
  );
};
