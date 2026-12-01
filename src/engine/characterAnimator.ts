/**
 * Character Animator
 *
 * Pure animation functions for binary character reveal scramble, camera motion,
 * natural blinking, human breathing, hair strand gusts, cursor magnification,
 * and ripple shimmer.
 *
 * Animation concepts (reveal timing, blink waveform, hair strand gusts, and camera
 * drift) are adapted from Animated ASCII Portrait (MIT License,
 * Copyright (c) 2026 Animated ASCII Portrait contributors).
 */

import { selectScrambleChar } from './asciiRamp';

export interface CameraTransform {
  focalX: number;
  focalY: number;
  zoom: number;
  driftX: number;
  driftY: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(x: number): number {
  return 1 - Math.pow(1 - clamp(x, 0, 1), 3);
}

function smoothstep(a: number, b: number, x: number): number {
  if (b === a) return x >= b ? 1 : 0;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function fastHash(a: number, b: number, c: number = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Computes periodic natural blink amount in [0..1] (0 = open, 1 = closed),
 * with occasional double-blinks.
 */
export function computeBlinkAmount(t: number): number {
  const period = 4.2;
  const n = Math.floor(t / period);
  const local = t - n * period - fastHash(n, 3) * 1.5;
  const singleBlink = (x: number) =>
    x > 0 && x < 0.22 ? Math.sin((x / 0.22) * Math.PI) : 0;
  return Math.max(
    singleBlink(local),
    fastHash(n, 9) > 0.7 ? singleBlink(local - 0.3) : 0,
  );
}

/**
 * Computes smooth camera pull-back reveal and subtle idle drift around focal point.
 */
export function computeCameraTransform(
  t: number,
  artworkWidth: number,
  artworkHeight: number,
  focalNormX: number,
  focalNormY: number,
  motionScale: number,
  enableReveal: boolean,
): CameraTransform {
  const focalX = focalNormX * artworkWidth;
  const focalY = focalNormY * artworkHeight;

  if (motionScale <= 0) {
    return { focalX, focalY, zoom: 1, driftX: 0, driftY: 0 };
  }

  const revealSeconds = 3.0;
  const intro = enableReveal ? easeOutCubic(t / revealSeconds) : 1;
  const introZoom = 1 + (1 - intro) * 0.32 * motionScale;
  const breatheZoom =
    1 +
    motionScale *
      0.025 *
      smoothstep(revealSeconds * 0.8, revealSeconds + 3, t) *
      (0.5 - 0.5 * Math.cos(t * 0.16));

  const zoom = introZoom * breatheZoom;
  const driftX = Math.sin(t * 0.21) * 6 * motionScale;
  const driftY = Math.cos(t * 0.17) * 4 * motionScale;

  return { focalX, focalY, zoom, driftX, driftY };
}

/**
 * Returns a scrambling ASCII character during character reveal.
 */
export function computeRevealScrambleChar(
  t: number,
  seed: number,
  ramp?: string,
): string {
  return selectScrambleChar(t, seed, ramp);
}

/**
 * Legacy binary scramble helper kept for compatibility.
 */
export function computeRevealScrambleDigit(t: number, seed: number): '0' | '1' {
  const step = Math.floor(t * 24 + seed * 100);
  return (step & 1) === 0 ? '1' : '0';
}

/**
 * Computes subtle deterministic shimmer intensity [0..0.55] for occasional characters.
 */
export function computeShimmerIntensity(
  col: number,
  row: number,
  t: number,
): number {
  return fastHash(col, row, Math.floor(t * 4)) > 0.996 ? 0.5 : 0;
}

/**
 * Computes circular magnification target scale with smooth cosine falloff.
 */
export function computeTargetCharScale(
  dist: number,
  radius: number,
  maxScale: number,
): number {
  if (radius <= 0 || maxScale <= 1 || dist >= radius) {
    return 1;
  }
  if (dist <= 0) {
    return maxScale;
  }
  const normalized = dist / radius;
  const falloff = 0.5 * (1 + Math.cos(Math.PI * normalized));
  return 1 + (maxScale - 1) * falloff;
}

/**
 * Exponential frame-rate-independent damping toward a target scalar.
 */
export function smoothStepTowards(
  current: number,
  target: number,
  dtSeconds: number,
  speed: number,
): number {
  if (Math.abs(target - current) < 0.001) {
    return target;
  }
  const factor = 1 - Math.exp(-Math.max(0, dtSeconds) * speed);
  return current + (target - current) * factor;
}
