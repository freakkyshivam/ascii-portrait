import {
  FaceLandmarker,
  FilesetResolver,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import { DetectedFace, FaceDetectionResult, NormalizedEllipse } from '../types';

const WASM_CDN_BASE =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN_BASE);
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'IMAGE',
        numFaces: 2,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
    })().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

function collectContourIndices(
  connections: Array<{ start: number; end: number }>,
): number[] {
  const seen = new Set<number>();
  for (const conn of connections) {
    seen.add(conn.start);
    seen.add(conn.end);
  }
  return Array.from(seen);
}

function computeBoundingEllipse(
  landmarks: NormalizedLandmark[],
  indices: number[],
  paddingScale: number = 1.0,
): NormalizedEllipse {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;

  for (const idx of indices) {
    const lm = landmarks[idx];
    if (!lm) continue;
    if (lm.x < minX) minX = lm.x;
    if (lm.y < minY) minY = lm.y;
    if (lm.x > maxX) maxX = lm.x;
    if (lm.y > maxY) maxY = lm.y;
  }

  const cx = Math.max(0, Math.min(1, (minX + maxX) * 0.5));
  const cy = Math.max(0, Math.min(1, (minY + maxY) * 0.5));
  const rx = Math.max(0.005, ((maxX - minX) * 0.5) * paddingScale);
  const ry = Math.max(0.005, ((maxY - minY) * 0.5) * paddingScale);

  return { cx, cy, rx, ry };
}

function extractDetectedFace(landmarks: NormalizedLandmark[]): DetectedFace | null {
  if (!landmarks || landmarks.length < 468) return null;

  const ovalIndices = collectContourIndices(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL);
  const leftEyeIndices = collectContourIndices(FaceLandmarker.FACE_LANDMARKS_LEFT_EYE);
  const rightEyeIndices = collectContourIndices(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE);
  const lipsIndices = collectContourIndices(FaceLandmarker.FACE_LANDMARKS_LIPS);

  const oval = computeBoundingEllipse(landmarks, ovalIndices, 1.04);
  const leftEye = computeBoundingEllipse(landmarks, leftEyeIndices, 1.25);
  const rightEye = computeBoundingEllipse(landmarks, rightEyeIndices, 1.25);
  const mouth = computeBoundingEllipse(landmarks, lipsIndices, 1.1);

  // Order eyes left-to-right in screen space
  const eyes = [leftEye, rightEye].sort((a, b) => a.cx - b.cx);

  // Estimate facial orientation from key structural landmarks
  const noseTip = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const chin = landmarks[152];
  const forehead = landmarks[10];

  const eyeDx = eyes[1].cx - eyes[0].cx;
  const eyeDy = eyes[1].cy - eyes[0].cy;
  const roll = (Math.atan2(eyeDy, Math.max(0.001, eyeDx)) * 180) / Math.PI;

  const faceWidth = Math.max(0.01, Math.abs(rightCheek.x - leftCheek.x));
  const cheekMidX = (leftCheek.x + rightCheek.x) * 0.5;
  const yaw = Math.max(-75, Math.min(75, ((noseTip.x - cheekMidX) / (faceWidth * 0.5)) * 55));

  const faceHeight = Math.max(0.01, chin.y - forehead.y);
  const eyeMidY = (eyes[0].cy + eyes[1].cy) * 0.5;
  const expectedNoseY = eyeMidY + (chin.y - eyeMidY) * 0.42;
  const pitch = Math.max(-60, Math.min(60, ((noseTip.y - expectedNoseY) / (faceHeight * 0.35)) * 45));

  const isFrontal =
    Math.abs(yaw) < 36 &&
    Math.abs(pitch) < 32 &&
    eyes[0].rx > 0.008 &&
    eyes[1].rx > 0.008;

  return {
    oval,
    eyes,
    mouth,
    chinY: Math.max(0, Math.min(1, chin.y)),
    orientation: {
      yaw: Math.round(yaw),
      pitch: Math.round(pitch),
      roll: Math.round(roll),
    },
    isFrontal,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('Face detection timed out.'));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Automatically detects human faces and 478 facial landmarks from an image element.
 * Never fabricates landmarks when no face is present (returns detected: false).
 */
export async function detectFaceLandmarks(
  image: HTMLImageElement | HTMLCanvasElement,
): Promise<FaceDetectionResult> {
  try {
    const landmarker = await withTimeout(getFaceLandmarker(), 12000);
    const result = landmarker.detect(image);
    const faces: DetectedFace[] = [];

    if (result?.faceLandmarks?.length) {
      for (const lms of result.faceLandmarks) {
        const parsed = extractDetectedFace(lms);
        if (parsed) {
          faces.push(parsed);
        }
      }
    }

    return {
      detected: faces.length > 0,
      faces,
    };
  } catch {
    // Gracefully fall back to non-face mode if model fails to load (e.g., offline)
    return {
      detected: false,
      faces: [],
    };
  }
}
