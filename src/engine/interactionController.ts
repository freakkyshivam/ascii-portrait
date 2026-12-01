import { CameraTransform, smoothStepTowards } from './characterAnimator';

export interface ClickRipple {
  /** World/artwork X position */
  x: number;
  /** World/artwork Y position */
  y: number;
  /** Timestamp in animation seconds */
  createdAt: number;
}

export interface ViewportTransform {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface InteractionState {
  pointerActive: boolean;
  /** Latest raw pointer in artwork/world space */
  targetX: number;
  targetY: number;
  /** Smoothed pointer in artwork/world space */
  smoothX: number;
  smoothY: number;
  /** Smoothed pointer presence [0..1] */
  presence: number;
  /** Smoothed eye gaze normalized [-1..1] */
  gazeX: number;
  gazeY: number;
  /** Active click ripples */
  ripples: ClickRipple[];
}

export function createInteractionState(): InteractionState {
  return {
    pointerActive: false,
    targetX: 0,
    targetY: 0,
    smoothX: 0,
    smoothY: 0,
    presence: 0,
    gazeX: 0,
    gazeY: 0,
    ripples: [],
  };
}

/**
 * Computes contain-mode viewport transform (`object-fit: contain` equivalent):
 * scales proportionally as large as possible without cropping while keeping artwork centered.
 */
export function computeContainTransform(
  viewportWidth: number,
  viewportHeight: number,
  artworkWidth: number,
  artworkHeight: number,
): ViewportTransform {
  const vw = Math.max(1, viewportWidth);
  const vh = Math.max(1, viewportHeight);
  const scale = Math.min(vw / Math.max(1, artworkWidth), vh / Math.max(1, artworkHeight));
  const offsetX = (vw - artworkWidth * scale) * 0.5;
  const offsetY = (vh - artworkHeight * scale) * 0.5;
  return {
    width: vw,
    height: vh,
    scale,
    offsetX,
    offsetY,
  };
}

/**
 * Converts client pointer coordinates to artwork/world coordinates accounting for
 * canvas bounding rect, cover viewport transform, and active camera zoom/drift.
 */
export function clientToArtworkCoords(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  viewport: ViewportTransform,
  camera: CameraTransform,
): { x: number; y: number } {
  if (canvasRect.width <= 0 || canvasRect.height <= 0) {
    return { x: camera.focalX, y: camera.focalY };
  }

  const viewX = ((clientX - canvasRect.left) / canvasRect.width) * viewport.width;
  const viewY = ((clientY - canvasRect.top) / canvasRect.height) * viewport.height;

  const canvasX = (viewX - viewport.offsetX) / Math.max(0.0001, viewport.scale);
  const canvasY = (viewY - viewport.offsetY) / Math.max(0.0001, viewport.scale);

  const worldX =
    (canvasX - camera.focalX - camera.driftX) / camera.zoom + camera.focalX;
  const worldY =
    (canvasY - camera.focalY - camera.driftY) / camera.zoom + camera.focalY;

  return { x: worldX, y: worldY };
}

export function updatePointerTarget(
  state: InteractionState,
  worldX: number,
  worldY: number,
): void {
  if (!state.pointerActive && state.presence < 0.05) {
    state.smoothX = worldX;
    state.smoothY = worldY;
  }
  state.targetX = worldX;
  state.targetY = worldY;
  state.pointerActive = true;
}

export function addClickRipple(
  state: InteractionState,
  worldX: number,
  worldY: number,
  timeSeconds: number,
): void {
  state.ripples.push({
    x: worldX,
    y: worldY,
    createdAt: timeSeconds,
  });
  if (state.ripples.length > 8) {
    state.ripples.shift();
  }
}

export function stepInteractionState(
  state: InteractionState,
  dt: number,
  timeSeconds: number,
  eyeMidX: number,
  eyeMidY: number,
  artworkWidth: number,
): void {
  if (state.pointerActive) {
    state.smoothX = smoothStepTowards(state.smoothX, state.targetX, dt, 16);
    state.smoothY = smoothStepTowards(state.smoothY, state.targetY, dt, 16);
  }

  state.presence = smoothStepTowards(
    state.presence,
    state.pointerActive ? 1 : 0,
    dt,
    state.pointerActive ? 10 : 6,
  );

  // Gaze tracks cursor when present, gently wanders when idle
  const wanderX = Math.sin(timeSeconds * 0.4) * 0.35;
  const wanderY = Math.sin(timeSeconds * 0.3) * 0.18;
  const gazeSpan = Math.max(150, artworkWidth * 0.32);
  const rawGazeX = Math.max(-1, Math.min(1, (state.smoothX - eyeMidX) / gazeSpan));
  const rawGazeY = Math.max(-1, Math.min(1, (state.smoothY - eyeMidY) / gazeSpan));
  const targetGazeX = wanderX + (rawGazeX - wanderX) * state.presence;
  const targetGazeY = wanderY + (rawGazeY - wanderY) * state.presence;

  state.gazeX = smoothStepTowards(state.gazeX, targetGazeX, dt, 8);
  state.gazeY = smoothStepTowards(state.gazeY, targetGazeY, dt, 8);

  // Prune expired ripples
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    if (timeSeconds - state.ripples[i].createdAt > 2.4) {
      state.ripples.splice(i, 1);
    }
  }
}
