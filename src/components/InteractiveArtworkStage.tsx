import React from 'react';
import { BinaryArtworkData, MagnificationSettings } from '../types';
import {
  InteractiveBinaryCanvas,
  InteractiveBinaryCanvasHandle,
} from './InteractiveBinaryCanvas';

interface InteractiveArtworkStageProps {
  artwork: BinaryArtworkData;
  canvasHandleRef: React.RefObject<InteractiveBinaryCanvasHandle | null>;
  interactiveEnabled: boolean;
  isPlaying: boolean;
  magSettings: MagnificationSettings;
}

/**
 * Shared interactive canvas stage used identically by the generated-artwork
 * viewer and the homepage demo showcase.
 */
export const InteractiveArtworkStage: React.FC<InteractiveArtworkStageProps> = ({
  artwork,
  canvasHandleRef,
  interactiveEnabled,
  isPlaying,
  magSettings,
}) => {
  return (
    <InteractiveBinaryCanvas
      ref={canvasHandleRef}
      artwork={artwork}
      radius={interactiveEnabled ? magSettings.radius : 0}
      maxScale={interactiveEnabled ? magSettings.maxScale : 1}
      animated={isPlaying}
      cursorEffects={interactiveEnabled}
      revealAnimation
      fitMode="viewport"
    />
  );
};
