import { BinaryArtworkData, EyeCellBinding } from '../types';
import { BINARY_FONT_FAMILY, formatCharFillStyle } from './binaryRenderer';
import {
  CameraTransform,
  computeBlinkAmount,
  computeCameraTransform,
  computeRevealScrambleChar,
  computeShimmerIntensity,
  computeTargetCharScale,
  smoothStepTowards,
} from './characterAnimator';
import {
  InteractionState,
  ViewportTransform,
  addClickRipple,
  clientToArtworkCoords,
  computeContainTransform,
  createInteractionState,
  stepInteractionState,
  updatePointerTarget,
} from './interactionController';

const ASCII_CHAR_TABLE: string[] = Array.from({ length: 128 }, (_, i) =>
  i >= 32 && i <= 126 ? String.fromCharCode(i) : ' ',
);

function charFromCode(code: number): string {
  return code >= 32 && code < 128 ? ASCII_CHAR_TABLE[code] : String.fromCharCode(code);
}

export interface CanvasRendererOptions {
  animated: boolean;
  cursorEffects: boolean;
  revealAnimation: boolean;
  magnificationRadius: number;
  magnificationMaxScale: number;
  prefersReducedMotion: boolean;
  fitMode?: 'contain' | 'viewport';
  /** Set false for headless deterministic frame-by-frame rendering (e.g., GIF export) */
  autoStart?: boolean;
  /** Optional explicit backing DPR override (defaults to min(devicePixelRatio, 2)) */
  fixedDpr?: number;
}

export class AnimatedBinaryCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private artwork: BinaryArtworkData;
  private options: CanvasRendererOptions;

  private colorStrings: string[];
  private eyeBindingByChar: Map<number, EyeCellBinding>;
  private charScales: Float32Array;
  private interaction: InteractionState;

  private startTimeMs: number;
  private pausedTimeSec: number = 0;
  private lastFrameMs: number = 0;
  private rafId: number | null = null;
  private destroyed: boolean = false;
  private dpr: number = 1;
  private viewportWidth: number;
  private viewportHeight: number;
  private lastCamera: CameraTransform;

  constructor(
    canvas: HTMLCanvasElement,
    artwork: BinaryArtworkData,
    options: CanvasRendererOptions,
    initialViewport?: { width: number; height: number },
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Unable to initialize 2D canvas context.');
    }

    this.canvas = canvas;
    this.ctx = ctx;
    this.artwork = artwork;
    this.options = { ...options };
    this.viewportWidth = initialViewport?.width ?? artwork.width;
    this.viewportHeight = initialViewport?.height ?? artwork.height;

    // Precompute CSS colour strings once to eliminate per-frame string allocation GC
    this.colorStrings = new Array<string>(artwork.count);
    for (let i = 0; i < artwork.count; i++) {
      const o = i * 4;
      this.colorStrings[i] = formatCharFillStyle(
        artwork.colors[o],
        artwork.colors[o + 1],
        artwork.colors[o + 2],
        artwork.colors[o + 3],
      );
    }

    this.eyeBindingByChar = new Map<number, EyeCellBinding>();
    for (const binding of artwork.eyeBindings) {
      this.eyeBindingByChar.set(binding.charIndex, binding);
    }

    this.charScales = new Float32Array(artwork.count).fill(1);
    this.interaction = createInteractionState();
    this.startTimeMs = performance.now();
    this.lastCamera = {
      focalX: artwork.analysis.focalPoint.x * artwork.width,
      focalY: artwork.analysis.focalPoint.y * artwork.height,
      zoom: 1,
      driftX: 0,
      driftY: 0,
    };

    this.syncBackingSize();
    if (this.options.autoStart !== false) {
      this.startLoop();
    }
  }

  private getViewportTransform(): ViewportTransform {
    if (this.options.fitMode === 'viewport') {
      return computeContainTransform(
        this.viewportWidth,
        this.viewportHeight,
        this.artwork.width,
        this.artwork.height,
      );
    }
    return {
      width: this.artwork.width,
      height: this.artwork.height,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
  }

  public setViewportSize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.syncBackingSize();
    this.ensureLoop();
  }

  public syncBackingSize(): void {
    const deviceDpr =
      this.options.fixedDpr ??
      (typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1);

    const logicalW =
      this.options.fitMode === 'viewport' ? this.viewportWidth : this.artwork.width;
    const logicalH =
      this.options.fitMode === 'viewport' ? this.viewportHeight : this.artwork.height;

    const targetW = Math.max(1, Math.round(logicalW * deviceDpr));
    const targetH = Math.max(1, Math.round(logicalH * deviceDpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.dpr = deviceDpr;
  }

  public updateOptions(next: CanvasRendererOptions): void {
    const wasAnimated = this.options.animated;
    const fitModeChanged = this.options.fitMode !== next.fitMode;
    this.options = { ...next };

    if (fitModeChanged) {
      this.syncBackingSize();
    }

    if (!wasAnimated && next.animated) {
      this.startTimeMs = performance.now() - this.pausedTimeSec * 1000;
    } else if (wasAnimated && !next.animated) {
      this.pausedTimeSec = (performance.now() - this.startTimeMs) / 1000;
    }
    this.ensureLoop();
  }

  public replayReveal(): void {
    this.startTimeMs = performance.now();
    this.pausedTimeSec = 0;
    this.ensureLoop();
  }

  public handlePointerMove(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const world = clientToArtworkCoords(
      clientX,
      clientY,
      rect,
      this.getViewportTransform(),
      this.lastCamera,
    );
    updatePointerTarget(this.interaction, world.x, world.y);
    this.ensureLoop();
  }

  public handlePointerDown(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const world = clientToArtworkCoords(
      clientX,
      clientY,
      rect,
      this.getViewportTransform(),
      this.lastCamera,
    );
    updatePointerTarget(this.interaction, world.x, world.y);
    if (this.options.cursorEffects && this.options.animated) {
      const t = this.getAnimationTimeSec(performance.now());
      addClickRipple(this.interaction, world.x, world.y, t);
    }
    this.ensureLoop();
  }

  public handlePointerLeave(): void {
    this.interaction.pointerActive = false;
    this.ensureLoop();
  }

  private getAnimationTimeSec(now: number): number {
    if (!this.options.animated) {
      return this.options.revealAnimation ? Math.max(4, this.pausedTimeSec) : 10;
    }
    return (now - this.startTimeMs) / 1000;
  }

  private startLoop(): void {
    if (this.rafId === null && !this.destroyed) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private ensureLoop(): void {
    if (this.rafId === null && !this.destroyed) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    if (this.destroyed) {
      this.rafId = null;
      return;
    }

    const dt =
      this.lastFrameMs > 0 ? Math.min(0.05, (now - this.lastFrameMs) / 1000) : 1 / 60;
    this.lastFrameMs = now;

    const { animated, prefersReducedMotion, revealAnimation } = this.options;
    const motionScale = !animated ? 0 : prefersReducedMotion ? 0.18 : 1;
    const t = animated
      ? (now - this.startTimeMs) / 1000
      : Math.max(4, this.pausedTimeSec);

    const anyCharScaled = this.renderFrame(t, dt, motionScale, animated && revealAnimation);

    const shouldContinue =
      animated ||
      this.interaction.pointerActive ||
      this.interaction.presence > 0.005 ||
      anyCharScaled;

    if (shouldContinue) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.rafId = null;
    }
  };

  private renderFrame(
    t: number,
    dt: number,
    motionScale: number,
    useReveal: boolean,
  ): boolean {
    const { ctx, artwork, interaction, options } = this;
    const { width, height, count } = artwork;
    const viewport = this.getViewportTransform();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, viewport.width, viewport.height);

    if (count === 0) return false;

    const camera = computeCameraTransform(
      t,
      width,
      height,
      artwork.analysis.focalPoint.x,
      artwork.analysis.focalPoint.y,
      motionScale,
      useReveal,
    );
    this.lastCamera = camera;

    const eyeCenters = artwork.segmentation.eyeCenters;
    const eyeMidX =
      eyeCenters.length > 0
        ? (eyeCenters.reduce((s, e) => s + e.cx, 0) / eyeCenters.length) * artwork.stepX
        : width * 0.5;
    const eyeMidY =
      eyeCenters.length > 0 ? eyeCenters[0].cy * artwork.stepY : height * 0.4;

    stepInteractionState(interaction, dt, t, eyeMidX, eyeMidY, width);

    ctx.save();
    // Apply cover viewport centering & scaling before camera transform
    ctx.translate(viewport.offsetX, viewport.offsetY);
    ctx.scale(viewport.scale, viewport.scale);

    // Apply camera reveal zoom & gentle drift around focal point
    ctx.translate(camera.focalX + camera.driftX, camera.focalY + camera.driftY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.focalX, -camera.focalY);

    const rect = this.canvas.getBoundingClientRect();
    const cssToLogical =
      rect.width > 0 ? rect.width / viewport.width : 1;
    const displayScale = cssToLogical * viewport.scale * camera.zoom;
    const artworkRadius =
      options.magnificationRadius / Math.max(0.05, displayScale);
    const rippleRadius = Math.max(artworkRadius * 1.4, Math.min(width, height) * 0.18);
    const presence = interaction.presence;
    const mx = interaction.smoothX;
    const my = interaction.smoothY;

    // Visible world bounds culling so cropped off-screen characters in cover mode cost zero fillText calls
    const invScale = 1 / Math.max(0.001, viewport.scale * camera.zoom);
    const cullPad = artwork.fontSize * options.magnificationMaxScale + 40;
    const visMinX =
      (0 - viewport.offsetX) / (viewport.scale * camera.zoom) -
      (camera.driftX / camera.zoom) +
      camera.focalX * (1 - 1 / camera.zoom) -
      cullPad;
    const visMinY =
      (0 - viewport.offsetY) / (viewport.scale * camera.zoom) -
      (camera.driftY / camera.zoom) +
      camera.focalY * (1 - 1 / camera.zoom) -
      cullPad;
    const visMaxX = visMinX + viewport.width * invScale + cullPad * 2;
    const visMaxY = visMinY + viewport.height * invScale + cullPad * 2;

    // Soft radial cursor spotlight
    if (options.cursorEffects && presence > 0.01) {
      const spotR = Math.max(artworkRadius * 1.35, 160);
      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, spotR);
      spot.addColorStop(0, `rgba(255,255,255,${(0.09 * presence).toFixed(3)})`);
      spot.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spot;
      ctx.fillRect(mx - spotR, my - spotR, spotR * 2, spotR * 2);
    }

    const blink =
      artwork.segmentation.enableFaceAnimations && motionScale > 0
        ? computeBlinkAmount(t) * Math.min(1, motionScale * 1.5)
        : 0;
    const breathe =
      artwork.segmentation.enableBreathing && motionScale > 0
        ? Math.sin(t * 1.25) * motionScale
        : 0;
    const chestCenterX = artwork.segmentation.bodyCenterX * width;

    const baseFont = `700 ${artwork.fontSize}px ${BINARY_FONT_FAMILY}`;
    ctx.font = baseFont;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let lastStyle = '';
    let lastAlpha = -1;
    let lastFont = baseFont;

    const shimmerList: Array<{ ch: string; x: number; y: number; alpha: number; font: string }> = [];
    const magnifiedBatch: Array<{
      idx: number;
      ch: string;
      color: string;
      alpha: number;
      x: number;
      y: number;
      scale: number;
    }> = [];

    const magRadiusSq = artworkRadius * artworkRadius;
    const rippleRadiusSq = rippleRadius * rippleRadius;
    const ripples = interaction.ripples;
    const hasRipples = options.cursorEffects && motionScale > 0 && ripples.length > 0;
    let anyScaled = false;

    const {
      xs,
      ys,
      charCols,
      charRows,
      chars,
      fades,
      delays,
      seeds,
      hairWeights,
      strandPhases,
      strandSpeeds,
      strandAmps,
      bodyWeights,
      gridLookup,
      cols,
      rows,
    } = artwork;

    for (let i = 0; i < count; i++) {
      const baseX = xs[i];
      const baseY = ys[i];
      if (baseX < visMinX || baseX > visMaxX || baseY < visMinY || baseY > visMaxY) {
        if (this.charScales[i] > 1.004) {
          this.charScales[i] = 1;
        }
        continue;
      }

      const revealElapsed = useReveal ? (t - delays[i]) / 0.65 : 1;
      if (revealElapsed <= 0) continue;

      let alpha = fades[i];
      let glyph: string = charFromCode(chars[i]);
      let color = this.colorStrings[i];

      if (revealElapsed < 1) {
        alpha *= revealElapsed;
        glyph = computeRevealScrambleChar(t, seeds[i], artwork.asciiRamp);
      }

      let x = baseX;
      let y = baseY;
      let shimmer = 0;

      // 1. Human torso/shoulder breathing
      const bw = bodyWeights[i];
      if (bw > 0 && breathe !== 0) {
        y -= breathe * 4.5 * bw;
        x +=
          (x - chestCenterX) * 0.008 * breathe * bw +
          Math.sin(t * 0.55) * 2.0 * bw * motionScale;
      }

      // 2. Hair / wisp strand gentle wind sway
      const hw = hairWeights[i];
      if (hw > 0 && motionScale > 0) {
        const sp = strandSpeeds[i];
        const ph = strandPhases[i];
        const row = charRows[i];
        const gust = Math.pow(0.5 + 0.5 * Math.sin(t * sp + ph - row * 0.09), 2);
        const flutter = Math.sin(t * sp * 3.1 + row * 0.35 + ph * 2) * 0.25;
        const w = hw * motionScale * strandAmps[i];
        x += (gust * 2.1 + flutter) * w * artwork.stepX;
        y += -0.18 * gust * 2.1 * w * artwork.stepY;
      }

      // 3. Eye gaze tracking & blinking
      const eye = this.eyeBindingByChar.get(i);
      if (eye && revealElapsed >= 1 && motionScale > 0) {
        const gazeCol = Math.max(
          0,
          Math.min(cols - 1, eye.col - Math.round(interaction.gazeX * 1.8)),
        );
        const gazeRow = Math.max(
          0,
          Math.min(rows - 1, eye.row - Math.round(interaction.gazeY * 1.0)),
        );
        const srcIdx = gridLookup[gazeRow * cols + gazeCol];
        if (srcIdx >= 0 && this.eyeBindingByChar.has(srcIdx) && Math.abs(eye.u) < 0.85) {
          glyph = charFromCode(chars[srcIdx]);
          color = this.colorStrings[srcIdx];
        }

        const lidLine = -1 + 2.2 * blink;
        if (eye.v < lidLine - 0.3) {
          glyph = charFromCode(eye.lidChar);
          color = eye.lidColor;
        } else if (eye.v < lidLine + 0.3 && blink > 0.06) {
          glyph = '-';
          color = 'rgb(42,36,34)';
        }
      }

      // 4. Cursor circular magnification & cursor ripple wave
      let targetScale = 1;
      if (presence > 0.005) {
        const dx = x - mx;
        const dy = y - my;
        const d2 = dx * dx + dy * dy;

        if (interaction.pointerActive && d2 < magRadiusSq) {
          targetScale = computeTargetCharScale(
            Math.sqrt(d2),
            artworkRadius,
            options.magnificationMaxScale,
          );
        }

        if (options.cursorEffects && motionScale > 0 && d2 < rippleRadiusSq) {
          const d = Math.sqrt(d2) || 1;
          const falloff = Math.pow(1 - d2 / rippleRadiusSq, 2) * presence;
          const wave = Math.sin(d * 0.055 - t * 6);
          const push = wave * falloff * 5.0 * motionScale;
          x += (dx / d) * push;
          y += (dy / d) * push;
          if (wave > 0) {
            shimmer = Math.max(shimmer, wave * falloff * 0.45);
          }
        }
      }

      // 5. Click ripples
      if (hasRipples) {
        for (let rIdx = 0; rIdx < ripples.length; rIdx++) {
          const rp = ripples[rIdx];
          const age = t - rp.createdAt;
          const ringR = age * Math.max(width, height) * 0.42;
          const rdx = x - rp.x;
          const rdy = y - rp.y;
          const rd = Math.hypot(rdx, rdy) || 1;
          const band = 1 - Math.abs(rd - ringR) / (artwork.stepY * 4.5);
          if (band > 0) {
            const k = band * band * (1 - age / 2.4);
            x += (rdx / rd) * k * 12;
            y += (rdy / rd) * k * 12;
            shimmer = Math.max(shimmer, k * 0.75);
          }
        }
      }

      // 6. Subtle idle shimmer
      if (revealElapsed >= 1 && motionScale > 0) {
        shimmer = Math.max(shimmer, computeShimmerIntensity(charCols[i], charRows[i], t));
      }

      const prevScale = this.charScales[i];
      const scaleSpeed = targetScale > prevScale ? 20 : 12;
      const nextScale = smoothStepTowards(prevScale, targetScale, dt, scaleSpeed);
      this.charScales[i] = nextScale;

      if (nextScale > 1.004) {
        anyScaled = true;
        magnifiedBatch.push({
          idx: i,
          ch: glyph,
          color,
          alpha,
          x,
          y,
          scale: nextScale,
        });
        continue;
      }

      if (lastFont !== baseFont) {
        ctx.font = baseFont;
        lastFont = baseFont;
      }
      if (color !== lastStyle) {
        ctx.fillStyle = color;
        lastStyle = color;
      }
      if (Math.abs(alpha - lastAlpha) > 0.015) {
        ctx.globalAlpha = alpha;
        lastAlpha = alpha;
      }
      ctx.fillText(glyph, x, y);

      if (shimmer > 0.03) {
        shimmerList.push({
          ch: glyph,
          x,
          y,
          alpha: Math.min(0.85, shimmer * alpha),
          font: baseFont,
        });
      }
    }

    if (magnifiedBatch.length > 0) {
      magnifiedBatch.sort((a, b) => a.scale - b.scale);
      for (let i = 0; i < magnifiedBatch.length; i++) {
        const item = magnifiedBatch[i];
        const scaledSize = (artwork.fontSize * item.scale).toFixed(1);
        const fontStr = `700 ${scaledSize}px ${BINARY_FONT_FAMILY}`;
        if (lastFont !== fontStr) {
          ctx.font = fontStr;
          lastFont = fontStr;
        }
        if (item.color !== lastStyle) {
          ctx.fillStyle = item.color;
          lastStyle = item.color;
        }
        if (Math.abs(item.alpha - lastAlpha) > 0.015) {
          ctx.globalAlpha = item.alpha;
          lastAlpha = item.alpha;
        }
        ctx.fillText(item.ch, item.x, item.y);
      }
    }

    if (shimmerList.length > 0) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < shimmerList.length; i++) {
        const s = shimmerList[i];
        if (lastFont !== s.font) {
          ctx.font = s.font;
          lastFont = s.font;
        }
        ctx.globalAlpha = s.alpha;
        ctx.fillText(s.ch, s.x, s.y);
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();

    return anyScaled;
  }

  /**
   * Synchronously renders a single deterministic animation frame at timestamp `t` (seconds).
   */
  public renderAtTime(
    t: number,
    dt: number = 1 / 12,
    motionScale: number = 1,
    useReveal: boolean = true,
  ): void {
    this.renderFrame(t, dt, motionScale, useReveal);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
