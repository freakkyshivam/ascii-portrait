import { AsciiRampPresetId, DEFAULT_ASCII_RAMP } from './engine/asciiRamp';

export interface RenderSettings {
  /** Character font size in pixels (controls character readability and detail) */
  characterSize: number;
  /** Consistent horizontal and vertical spacing multiplier (controls character separation) */
  characterSpacing: number;
  /** Brightness adjustment (-40 to +50) */
  brightness: number;
  /** Contrast adjustment (-40 to +50) */
  contrast: number;
  /** Gamma correction (0.55 to 1.45; values < 1 recover shadow and midtone detail) */
  gamma: number;
  /** Selected ASCII ramp preset */
  asciiPreset: AsciiRampPresetId;
  /** Active ASCII ramp string (low density -> high density) */
  asciiRamp: string;
}

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  characterSize: 14,
  characterSpacing: 1.06,
  brightness: 20,
  contrast: 15,
  gamma: 0.85,
  asciiPreset: 'full',
  asciiRamp: DEFAULT_ASCII_RAMP,
};

export type ProcessingStage =
  | 'idle'
  | 'validating'
  | 'removing-background'
  | 'analyzing-image'
  | 'rendering-binary'
  | 'ready'
  | 'error';

export interface ProcessingProgress {
  stage: ProcessingStage;
  message: string;
  /** Progress percentage from 0 to 100 when available */
  percent: number | null;
}

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export interface NormalizedEllipse {
  /** Center X in normalized [0..1] image coordinates */
  cx: number;
  /** Center Y in normalized [0..1] image coordinates */
  cy: number;
  /** Horizontal half-axis in normalized [0..1] image coordinates */
  rx: number;
  /** Vertical half-axis in normalized [0..1] image coordinates */
  ry: number;
}

export interface DetectedFace {
  /** Face oval bounding ellipse in normalized [0..1] coordinates */
  oval: NormalizedEllipse;
  /** Left and right eye bounding ellipses in normalized [0..1] coordinates */
  eyes: NormalizedEllipse[];
  /** Mouth outer contour ellipse in normalized [0..1] coordinates */
  mouth: NormalizedEllipse;
  /** Normalized Y of bottom of chin [0..1] */
  chinY: number;
  /** Estimated facial orientation in degrees */
  orientation: {
    yaw: number;
    pitch: number;
    roll: number;
  };
  /** True when face is sufficiently frontal for eye blinking & gaze tracking */
  isFrontal: boolean;
}

export interface FaceDetectionResult {
  detected: boolean;
  faces: DetectedFace[];
}

export type SubjectCategory =
  | 'human-portrait'
  | 'human-body'
  | 'subject'
  | 'scene';

export interface ImageAnalysisSummary {
  dimensions: ImageDimensions;
  aspectRatio: number;
  orientation: 'portrait' | 'landscape' | 'square';
  /** Fraction of cells belonging to non-transparent foreground [0..1] */
  foregroundRatio: number;
  /** True when image has transparent cutout background */
  hasTransparentBackground: boolean;
  meanLuminance: number;
  /** Normalized focal point [0..1] for camera & reveal origin */
  focalPoint: { x: number; y: number };
}

export interface EyeCellBinding {
  /** Character index in BinaryArtworkData */
  charIndex: number;
  /** Which eye (0 or 1) */
  eyeIndex: number;
  /** Normalized position inside eye ellipse [-1..1] */
  u: number;
  v: number;
  /** Grid column and row */
  col: number;
  row: number;
  /** Sampled eyelid colour string from skin above eye */
  lidColor: string;
  /** Lid ASCII character code */
  lidChar: number;
}

export interface SegmentationSummary {
  category: SubjectCategory;
  faceDetected: boolean;
  enableFaceAnimations: boolean;
  enableBreathing: boolean;
  enableHairMotion: boolean;
  /** Center X of body/torso in normalized [0..1] coordinates */
  bodyCenterX: number;
  /** Eye ellipse metadata in grid coordinates for gaze/blinking */
  eyeCenters: Array<{ cx: number; cy: number; rx: number; ry: number }>;
  /** Detected face summary for UI display & camera focus */
  primaryFace: DetectedFace | null;
}

export interface BinaryArtworkData {
  id: string;
  width: number;
  height: number;
  fontSize: number;
  stepX: number;
  stepY: number;
  cols: number;
  rows: number;
  count: number;
  /** Center X position of each character in artwork coordinates */
  xs: Float32Array;
  /** Center Y position of each character in artwork coordinates */
  ys: Float32Array;
  /** Grid column index of each character */
  charCols: Uint16Array;
  /** Grid row index of each character */
  charRows: Uint16Array;
  /** ASCII character code (33..126) for each character */
  chars: Uint8Array;
  /** Active ASCII ramp used to generate this artwork */
  asciiRamp: string;
  /** RGBA bytes (4 per character: r, g, b, alpha 0..255) */
  colors: Uint8ClampedArray;
  /** Normalized luminance [0..1] per character */
  luminances: Float32Array;
  /** Edge feather opacity [0..1] per character */
  fades: Float32Array;
  /** Reveal delay in seconds per character */
  delays: Float32Array;
  /** Deterministic animation seed [0..1] per character */
  seeds: Float32Array;
  /** Hair/strand sway weight [0..1] per character (0 if not hair/wisp) */
  hairWeights: Float32Array;
  /** Strand phase & speed & amplitude per character */
  strandPhases: Float32Array;
  strandSpeeds: Float32Array;
  strandAmps: Float32Array;
  /** Human torso/body breathing weight [0..1] (0 for non-human subjects) */
  bodyWeights: Float32Array;
  /** Maps (row * cols + col) -> character index, or -1 if transparent */
  gridLookup: Int32Array;
  /** Eye cell bindings (empty when no frontal face is detected) */
  eyeBindings: EyeCellBinding[];
  /** Analysis & segmentation metadata driving animations */
  analysis: ImageAnalysisSummary;
  segmentation: SegmentationSummary;
  sourceFilename?: string;
}

export interface MagnificationSettings {
  /** Circular radius in CSS/display pixels (default: 100) */
  radius: number;
  /** Maximum scale factor at cursor center (default: 2.0) */
  maxScale: number;
}

export const DEFAULT_MAGNIFICATION_SETTINGS: MagnificationSettings = {
  radius: 100,
  maxScale: 2.0,
};

export interface AnimationSettings {
  /** Whether continuous animations are active (play/pause) */
  enabled: boolean;
  /** Circular magnification radius in CSS px */
  magnificationRadius: number;
  /** Circular magnification strength */
  magnificationScale: number;
  /** Enable cursor spotlight & ripple wave */
  cursorEffects: boolean;
  /** Enable cinematic reveal on start */
  revealAnimation: boolean;
}

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  enabled: true,
  magnificationRadius: 100,
  magnificationScale: 2.0,
  cursorEffects: true,
  revealAnimation: true,
};
