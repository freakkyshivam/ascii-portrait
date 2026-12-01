# ASCII Portrait

**Turn images into living ASCII art.**

![React](https://img.shields.io/badge/React-19-111111?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-111111?style=flat-square&logo=typescript)
![Vite](https://img.shields.io/badge/Vite-6-111111?style=flat-square&logo=vite)
![Canvas](https://img.shields.io/badge/HTML5-Canvas%202D-111111?style=flat-square)

ASCII Portrait is an interactive image-to-ASCII art application that transforms uploaded photographs into colourful, animated character-based artwork.

The application preserves original image colours and uses dynamic ASCII character rendering to reconstruct visual details. It includes an interactive viewer with character magnification, animations and fullscreen support.

---

## Overview

**ASCII Portrait** converts portraits, full-body photographs, animals, objects, landscapes, and illustrations into high-resolution, colour-preserving ASCII typography on a pure black (`#000000`) background. Rather than flattening an image into grayscale text or a static filter, the engine samples RGB colour, luminance, and local contrast across a proportional character grid, stores structured per-character data in typed arrays, and renders the artwork live on an HTML5 `<canvas>` with `requestAnimationFrame`.

All processing—including validation, ML-based background removal, facial landmark detection, subject segmentation, tone mapping, animation, and PNG export—runs locally inside the browser with no backend server.

---

## Features

- **Image Upload & Validation**: Supports drag-and-drop and file-picker uploads for `JPG` / `JPEG`, `PNG`, and `WEBP` images up to `15 MB`, with file size and dimension metadata plus replace/remove controls.
- **Automatic Background Removal & Full-Scene Fallback**: Isolates foreground subjects into transparent PNGs using `@imgly/background-removal` with live progress reporting. Includes a **Keep Full Image** option for landscapes and scenes, plus automatic fallback when foreground coverage drops below `4%`.
- **Colour-Preserving Tone Mapping**: Enhances brightness, contrast, and gamma via luminance-ratio RGB scaling and gamut-preserving highlight compression (`applyToneCurve` and `enhanceColor`) so skin tones, hair, and clothing colours stay natural against a `#000000` background.
- **Dynamic ASCII Character Selection**: Maps enhanced luminance, 3×3 local contrast deltas, and subtle spatial dithering to density-ordered ASCII glyphs—using sparse characters in dark shadows and denser glyphs in bright highlights and edges.
- **Configurable ASCII Character Sets**: Ships with four built-in presets (*Full ASCII (Balanced)*, *Alphanumeric + Symbols*, *Classic Portrait Ramp*, and *Minimal Punctuation*) plus live custom ramp editing.
- **Automatic Face & Eye Detection**: Runs MediaPipe `FaceLandmarker` (`@mediapipe/tasks-vision`) to detect face oval, eye ellipses, mouth region, chin boundary, and head orientation (`yaw`, `pitch`, `roll`) without manual coordinate calibration.
- **Subject-Aware Semantic Segmentation**: Classifies inputs into `human-portrait`, `human-body`, `subject`, or `scene` using foreground alpha masks, local gradient edge energy, and detected face geometry:
  - Enables periodic eye blinking (with eyelid skin colour matching) and cursor-following eye gaze when a frontal face is detected.
  - Applies curved strand wind sway to detected hair or outer subject edge wisps.
  - Applies subtle torso/shoulder breathing motion exclusively to detected human subjects.
- **Interactive Canvas Animations**: Renders a radial reveal scramble, subtle camera pull-back and drift, cursor spotlight, cursor wave ripples, click ripples, and character shimmer.
- **Circular Cursor Magnification**: Smoothly enlarges individual characters inside a configurable circular radius around the mouse or touch pointer with a raised-cosine falloff and `1.0×` restoration when the pointer leaves.
- **Dedicated Separate-Tab Viewer**: Launches the live data-driven artwork in a separate browser tab using `BroadcastChannel` and `IndexedDB`, featuring full-viewport `contain` scaling (never cropping), `ResizeObserver` responsiveness, `Play` / `Pause`, `Replay`, magnification `Radius` & `Strength` sliders, `Fullscreen` toggle, `Download Frame`, and `Close`.
- **High-Resolution PNG Export**: Downloads either the full-resolution rendered artwork or the current live viewer frame as PNG via `HTMLCanvasElement.toBlob()`.

---

## Demo / Screenshots

Workspace and viewer views can be inspected locally by running the development server (`pnpm dev`):

- **Workspace View**: Single-page dark interface containing the drag-and-drop uploader, a 3-panel preview grid (**01 Original Image**, **02 Background Removed / Prepared Scene**, **03 ASCII Artwork** with live animation, `Play`/`Pause`, and `1:1 Zoom`), rendering sliders, ASCII ramp selector, **Open Artwork**, and **Download PNG**.
- **Interactive Viewer View** (`?view=artwork&id=<artwork-id>`): Full-window `#000000` canvas below a compact control bar displaying the uncropped `contain`-scaled artwork with real-time pointer magnification and ripples.

---

## How It Works

The processing and rendering pipeline executes in nine sequential stages:

1. **Image Upload** (`src/engine/imageLoader.ts`)  
   `validateImageFile` verifies MIME type/extension (`image/jpeg`, `image/png`, `image/webp`) and enforces the `15 MB` limit (`MAX_FILE_SIZE_BYTES`). An object URL is created and decoded into an `HTMLImageElement` to read natural dimensions.
2. **Image Preprocessing** (`src/engine/imageLoader.ts`)  
   `normalizeImageBlobForProcessing` downscales oversized images exceeding `2048 px` (`MAX_PROCESSING_DIMENSION`) while preserving aspect ratio, and `computeTargetDimensions` scales output dimensions between `1440 px` (`MIN_OUTPUT_LONG_EDGE`) and `2048 px` for crisp character rendering.
3. **Background Processing** (`src/engine/backgroundRemoval.ts`)  
   When **Remove Background** is selected, `removeImageBackground` runs `@imgly/background-removal` (`isnet_fp16` model, PNG output) and checks alpha coverage via `measureForegroundCoverage`. If coverage is below `4%`, the pipeline switches to the full image automatically; users can also select **Keep Full Image** directly.
4. **Image Sampling** (`src/engine/binaryRenderer.ts`)  
   The prepared image is drawn onto an offscreen canvas. `computeGridMetrics` derives monospace grid spacing (`stepX = fontSize * 0.68 * spacing`, `stepY = fontSize * 0.86 * spacing`), and `sampleCellColor` performs alpha-weighted area averaging across each cell rectangle using `ImageData` to prevent transparent edge halos.
5. **RGB, Luminance & Landmark Analysis** (`src/engine/imageAnalyzer.ts`, `src/engine/faceLandmarkDetector.ts`, `src/engine/subjectSegmentation.ts`)  
   - `analyzeImageGrid` calculates foreground ratio, border transparency, mean luminance, local gradient `edgeEnergy`, and a weighted focal centroid.
   - `detectFaceLandmarks` runs MediaPipe `FaceLandmarker` on the uploaded photograph (cached per upload) to extract normalized face/eye/mouth ellipses and orientation.
   - `applyLocalDetailBoost` performs a 3×3 neighborhood luminance pass to sharpen facial features and edges, and `segmentSubjectRegions` computes BFS edge feathering (`fades`), reveal delays, hair/wisp strand weights, human torso `bodyWeights`, and eye cell bindings.
6. **ASCII Character Selection** (`src/engine/asciiRamp.ts`)  
   `enhanceColor` applies gamma correction, soft-knee brightness lift, and S-curve contrast without hue shift. `selectAsciiCharCode` maps enhanced luminance, signed local contrast detail, and subtle spatial dithering to an ASCII character code (`33–126`) in the active sanitized ramp.
7. **Character Positioning & Data Packing** (`src/engine/binaryRenderer.ts`)  
   All visible cells are stored in `BinaryArtworkData` using compact typed arrays (`xs`, `ys`, `charCols`, `charRows`, `chars`, `colors`, `luminances`, `fades`, `delays`, `seeds`, `hairWeights`, `strandPhases`, `strandSpeeds`, `strandAmps`, `bodyWeights`, `gridLookup`) alongside `eyeBindings`, `analysis`, and `segmentation`.
8. **Animation & Interaction** (`src/engine/characterAnimator.ts`, `src/engine/interactionController.ts`, `src/engine/canvasRenderer.ts`)  
   `AnimatedBinaryCanvasRenderer` runs a `requestAnimationFrame` loop over `BinaryArtworkData`. Each frame computes camera pull-back/drift, reveal scramble, blink waveforms, gaze shifts, breathing and strand sway offsets, click/cursor ripples, shimmer, and smooth circular magnification (`computeTargetCharScale` + `smoothStepTowards`). Pointer coordinates are mapped inversely through the active `contain` viewport transform (`computeContainTransform`) and camera transform.
9. **Export** (`src/engine/exportService.ts`)  
   `downloadBlobAsPng` exports the static full-resolution `canvasToPngBlob` output from the workspace, and `exportCanvasFramePng` captures and downloads the live rendered canvas frame from the separate viewer.

---

## Technology Stack

### Core Frameworks & Tooling
- **React** (`^19.0.0`) & **React DOM** (`^19.0.0`)
- **TypeScript** (`~5.7.2`, strict mode enabled)
- **Vite** (`^6.2.0`) & `@vitejs/plugin-react` (`^4.3.4`)
- **Vitest** (`^3.0.8`) for unit testing

### Client-Side ML & Processing Libraries
- **`@imgly/background-removal`** (`^1.7.0`, powered by `onnxruntime-web`): Browser-based foreground/background segmentation.
- **`@mediapipe/tasks-vision`** (`^1.2.3`): Browser-based `FaceLandmarker` WASM inference for 478 facial landmarks.

### Web & Browser APIs
- **HTML5 Canvas 2D API** (`CanvasRenderingContext2D`, `ImageData`, `canvas.toBlob`)
- **`requestAnimationFrame`** for frame-paced interactive rendering
- **`IndexedDB`** & **`BroadcastChannel`** for cross-tab `BinaryArtworkData` handoff without PNG flattening
- **`ResizeObserver`** for responsive viewport recalculation
- **Fullscreen API** (`requestFullscreen` / `exitFullscreen` / `fullscreenchange`)
- **Pointer Events** (`pointerenter`, `pointermove`, `pointerdown`, `pointerup`, `pointerleave`, `pointercancel`)
- **`window.matchMedia('(prefers-reduced-motion: reduce)')`** for motion accessibility

---

## Project Architecture

```mermaid
flowchart TD
    Upload["ImageUploader / useImageProcessor"] --> Loader["engine/imageLoader.ts"]
    Loader --> BgRemove["engine/backgroundRemoval.ts"]
    Loader --> FaceDetect["engine/faceLandmarkDetector.ts"]
    BgRemove --> Renderer["engine/binaryRenderer.ts"]
    FaceDetect --> Renderer
    Renderer --> Analyzer["engine/imageAnalyzer.ts"]
    Renderer --> Seg["engine/subjectSegmentation.ts"]
    Renderer --> Ramp["engine/asciiRamp.ts"]
    Renderer --> Data["BinaryArtworkData (TypedArrays)"]
    Data --> Preview["components/ImagePreview.tsx"]
    Data --> Transfer["lib/artworkTransfer.ts (BroadcastChannel + IndexedDB)"]
    Transfer --> Viewer["components/ArtworkViewer.tsx"]
    Preview --> CanvasWrap["components/InteractiveBinaryCanvas.tsx"]
    Viewer --> CanvasWrap
    CanvasWrap --> CanvasEngine["engine/canvasRenderer.ts"]
    CanvasEngine --> Animator["engine/characterAnimator.ts"]
    CanvasEngine --> Interaction["engine/interactionController.ts"]
    Renderer --> Export["engine/exportService.ts"]
    CanvasEngine --> Export
```

### Directory Structure

```text
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── App.tsx                             # Main workspace and ?view=artwork routing
    ├── App.css                             # Dark theme, preview grid, controls & viewer layout
    ├── index.css                           # CSS variables, base reset & typography
    ├── main.tsx                            # React root mount
    ├── types.ts                            # TypeScript interfaces & default settings
    ├── components/
    │   ├── ArtworkViewer.tsx               # Dedicated full-window interactive viewer tab
    │   ├── DownloadButton.tsx              # Open Artwork & Download PNG controls
    │   ├── ImagePreview.tsx                # 3-step preview cards (Original, Subject, ASCII)
    │   ├── ImageUploader.tsx               # Drag-and-drop / file picker & error banner
    │   ├── InteractiveBinaryCanvas.tsx     # Canvas lifecycle, ResizeObserver & pointer bridge
    │   └── ProcessingControls.tsx          # Pipeline actions, 5 sliders & ASCII ramp controls
    ├── hooks/
    │   └── useImageProcessor.ts            # State, debounced re-render & ObjectURL cleanup
    ├── lib/
    │   └── artworkTransfer.ts              # BroadcastChannel & IndexedDB artwork storage
    └── engine/
        ├── asciiRamp.ts                    # Ramp presets, sanitization & glyph selection
        ├── backgroundRemoval.ts            # @imgly/background-removal wrapper & coverage check
        ├── binaryRenderer.ts               # Sampling, tone mapping, detail boost & data builder
        ├── canvasRenderer.ts               # HiDPI Canvas 2D animation loop & viewport culling
        ├── characterAnimator.ts            # Reveal, blink, camera, shimmer & scale math
        ├── exportService.ts                # PNG download helpers
        ├── faceLandmarkDetector.ts         # MediaPipe FaceLandmarker wrapper
        ├── imageAnalyzer.ts                # Grid luminance, edge energy & focal centroid
        ├── imageLoader.ts                  # File validation, resizing & Blob helpers
        ├── interactionController.ts        # Contain transform, pointer & gaze interpolation
        ├── subjectSegmentation.ts          # Subject typing, feathering, hair/body/eye masks
        └── __tests__/                      # Vitest unit tests
```

---

## Installation

### Prerequisites

- **Node.js** `18+` (developed on Node `v22.16.0`)
- **pnpm** (`npm` or `yarn` also work)

### Setup

1. Clone the repository:

   ```bash
   git clone <repository-url>
   cd image-art-generator
   ```

2. Install dependencies:

   ```bash
   pnpm install
   ```

3. Environment configuration:  
   No `.env` file or API keys are required. Note that `@imgly/background-removal` and `@mediapipe/tasks-vision` fetch their WASM/ML model assets from public CDNs on first run (`staticimgly.com`, `cdn.jsdelivr.net`, and `storage.googleapis.com`).

---

## Getting Started

Run the Vite development server:

```bash
pnpm dev
```

Run the unit test suite (`vitest run`):

```bash
pnpm test
```

Type-check (`tsc -b`) and build the production bundle (`vite build`):

```bash
pnpm build
```

Preview the production build locally:

```bash
pnpm preview
```

---

## Usage Guide

1. **Upload an image**: Drop a `.jpg`, `.jpeg`, `.png`, or `.webp` file (max `15 MB`) onto the upload panel or select one via the file picker.
2. **Isolate subject or keep full scene**:
   - Click **Remove Background** to segment a person, animal, or object onto transparency.
   - Click **Keep Full Image** for landscapes, architecture, or illustrations where the entire frame should become ASCII art.
3. **Generate artwork**: Click **Generate Artwork** (Preview 3 renders live).
4. **Adjust rendering parameters**:
   - Use **Character Size**, **Character Spacing**, **Brightness**, **Contrast**, and **Gamma** sliders to tune detail and tone. Changes automatically re-render after a `120 ms` debounce.
   - Choose an **ASCII Ramp** preset or edit the **Light → Dense characters** text field directly.
5. **Inspect or export**:
   - Hover or drag across Preview 3 to magnify characters, toggle **1:1 Zoom** to inspect pixel-scale glyphs, or **Pause**/**Play** the animation.
   - Click **Download PNG** to save the static full-resolution render, or **Open Artwork** to launch the interactive viewer tab.

---

## Interactive Viewer

Clicking **Open Artwork** opens `?view=artwork&id=<id>` in a new browser tab backed by `BroadcastChannel` (immediate memory handoff) and `IndexedDB` (keeps up to the 5 most recent artworks for reloads).

### Viewer Controls

- **Close**: Exits fullscreen if active and closes the tab (falling back to returning to the main workspace URL if the browser blocks `window.close()`).
- **Play / Pause**: Toggles the `requestAnimationFrame` animation loop.
- **Replay**: Restarts the radial reveal scramble and camera intro from `t = 0`.
- **Radius (`40px` – `240px`, default `100px`)**: Adjusts the circular magnification lens radius in CSS display pixels.
- **Strength (`1.2x` – `3.5x`, default `2.0x`)**: Adjusts maximum character enlargement at the cursor center.
- **Download Frame**: Exports the current live viewer `<canvas>` frame as PNG.
- **Fullscreen**: Toggles browser fullscreen mode while keeping the toolbar docked above the canvas.

### Scaling Behaviour

The viewer renders onto a canvas sized to `100%` of the available stage below the toolbar using `computeContainTransform` (`scale = Math.min(viewportWidth / artworkWidth, viewportHeight / artworkHeight)`), keeping the entire portrait centered and uncropped across aspect ratios and window resizes.

---

## Configuration and Customization

Default parameters are defined in `src/types.ts` and `src/engine/asciiRamp.ts`:

```ts
export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  characterSize: 14,       // 8..28 px
  characterSpacing: 1.06,  // 0.90..1.70x
  brightness: 20,          // -40..+50%
  contrast: 15,            // -40..+50%
  gamma: 0.85,             // 0.55..1.45
  asciiPreset: 'full',
  asciiRamp: DEFAULT_ASCII_RAMP,
};

export const DEFAULT_MAGNIFICATION_SETTINGS: MagnificationSettings = {
  radius: 100,             // 40..240 px
  maxScale: 2.0,           // 1.2..3.5x
};
```

Built-in presets in `ASCII_RAMP_PRESETS` (`src/engine/asciiRamp.ts`):

| Preset ID | Label | Character Order (Sparse → Dense) |
|---|---|---|
| `full` | Full ASCII (Balanced) | `.'`^,:;-~=+*!?il\|/()1[]{}7rcvunxzjft2354690aekoswybdpqghmuLCJUYXZOKQSAHPDERTFVGNB8&#%@$MW` |
| `alphanumeric` | Alphanumeric + Symbols | `.:-=+*1il7rcvxzn0234569abdeghkopqsuwyACDEFGHIJKLNOPQRSTUVWXYZ#%@8&M` |
| `portrait` | Classic Portrait Ramp | `.:-~=+*?!7%8@0` |
| `minimal` | Minimal Punctuation | `.:-=+*#%@` |

Custom ramps are sanitized by `sanitizeAsciiRamp`, which keeps printable ASCII characters (`33–126`) and removes duplicates while preserving order.

---

## Performance Considerations

- **Zero React Re-Renders on Pointer Input**: Cursor coordinates, gaze interpolation, ripples, and per-character scales live inside mutable engine state (`InteractionState` and `Float32Array`) rather than React component state.
- **Precomputed Lookups**: RGB colour strings (`colorStrings[]`) and a 128-entry ASCII character table (`ASCII_CHAR_TABLE`) are precomputed once per artwork to avoid string allocations inside the `requestAnimationFrame` loop.
- **Typed Arrays & Cooperative Sampling**: Character attributes use `Float32Array`, `Uint16Array`, `Uint8Array`, `Uint8ClampedArray`, and `Int32Array`. Grid sampling yields every 25 rows if elapsed work exceeds `16 ms` so the UI stays responsive, and stale renders are cancelled via `AbortController`.
- **HiDPI & Viewport Culling**: Canvas backing resolution scales with `Math.min(window.devicePixelRatio || 1, 2)`. Characters outside visible viewport bounds are skipped before `fillText`, and the animation loop pauses automatically when animations are paused and pointer magnification settles.
- **Bounded Processing Dimensions**: Inputs are normalized to a maximum edge of `2048 px` (`MAX_PROCESSING_DIMENSION`), and `ObjectURL` handles are revoked on replacement, removal, and unmount.
- **Reduced Motion**: Respects `prefers-reduced-motion: reduce` by scaling motion amplitude down to `0.18` while preserving hover magnification.

---

## Browser Compatibility

Requires a modern evergreen browser supporting:

- HTML5 Canvas 2D & `HTMLCanvasElement.toBlob()`
- WebAssembly (used by `onnxruntime-web` and `@mediapipe/tasks-vision`)
- Pointer Events & `ResizeObserver`
- `IndexedDB` and `BroadcastChannel` (for separate-tab viewer persistence/handoff)
- Fullscreen API (`requestFullscreen`)

Tested build target is `ES2022` via TypeScript and Vite.

---

## Future Improvements

- Bundle or self-host the MediaPipe WASM/task model and background-removal assets locally for completely offline environments.
- Move grid sampling and tone-mapping passes into a dedicated Web Worker (`OffscreenCanvas`) for large images.
- Add optional multi-face selection when more than one face is detected in group portraits.
- Add keyboard shortcuts in the dedicated viewer (such as `Space` for play/pause and `F` for fullscreen).

---

## Contributing

1. Fork or branch from the repository.
2. Install dependencies with `pnpm install`.
3. Keep engine modules under `src/engine/` decoupled from React components and add Vitest unit tests under `src/engine/__tests__/`.
4. Verify tests and the production build pass before submitting changes:

   ```bash
   pnpm test && pnpm build
   ```

---

## License

No `LICENSE` file is currently included in the repository root. Add an explicit license file (such as `MIT`) before distributing or publishing the project.
