import type { FaceLandmarker } from '@mediapipe/tasks-vision';

export interface Point { x: number; y: number }

/** Where things are on a face, in pixels of the picture it was found in */
export interface Face {
  /** Between the eyes: origin of everything the filters draw */
  eyes: Point;
  eyeL: Point;
  eyeR: Point;
  nose: Point;
  /** Between nose and upper lip */
  lip: Point;
  mouth: Point;
  chin: Point;
  forehead: Point;
  cheekL: Point;
  cheekR: Point;
  /** Head tilt in radians */
  angle: number;
  /** Ear to ear */
  width: number;
}

let loading: Promise<FaceLandmarker | null> | null = null;

/**
 * The face detection, loaded once from our own server (about 7 MB, cached). It runs on this
 * device: no picture leaves it. Null when the browser can't run it.
 */
export function faceDetector(): Promise<FaceLandmarker | null> {
  loading ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    if (!await FilesetResolver.isSimdSupported()) return null;
    return FaceLandmarker.createFromOptions(
      { wasmLoaderPath: '/mediapipe/vision_wasm_internal.js', wasmBinaryPath: '/mediapipe/vision_wasm_internal.wasm' },
      { baseOptions: { modelAssetPath: '/face/face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1 },
    );
  })().catch(err => {
    console.warn('face detection', err);
    loading = null; // The next time may work (bad connection)
    return null;
  });
  return loading;
}

let clock = 0;

/** The face in a picture, or null */
export function findFace(detector: FaceLandmarker, picture: HTMLCanvasElement): Face | null {
  // The detector wants strictly rising times
  clock = Math.max(clock + 1, performance.now());
  const marks = detector.detectForVideo(picture, clock).faceLandmarks[0];
  if (!marks) return null;
  const at = (...ids: number[]): Point => ({
    x: ids.reduce((sum, i) => sum + marks[i].x, 0) / ids.length * picture.width,
    y: ids.reduce((sum, i) => sum + marks[i].y, 0) / ids.length * picture.height,
  });
  // The picture is mirrored like a mirror, so left and right are sorted by position
  const [eyeL, eyeR] = [at(33, 133), at(362, 263)].sort((a, b) => a.x - b.x);
  const [cheekL, cheekR] = [at(234), at(454)].sort((a, b) => a.x - b.x);
  return {
    eyeL, eyeR, cheekL, cheekR,
    eyes: { x: (eyeL.x + eyeR.x) / 2, y: (eyeL.y + eyeR.y) / 2 },
    nose: at(4), lip: at(164), mouth: at(13, 14), chin: at(152), forehead: at(10),
    angle: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x),
    // A turned head looks narrower than it is: never less than the height suggests
    width: Math.max(Math.hypot(cheekR.x - cheekL.x, cheekR.y - cheekL.y), Math.hypot(at(152).x - at(10).x, at(152).y - at(10).y) * 0.72),
  };
}

/** A face in the middle of the picture, where the guide asks for it (no detection) */
export function guessFace(w: number, h: number): Face {
  const width = Math.min(w, h) * 0.46, x = w / 2, y = h * 0.47;
  const p = (dx: number, dy: number): Point => ({ x: x + dx * width, y: y + dy * width });
  return {
    eyes: p(0, 0), eyeL: p(-0.23, 0), eyeR: p(0.23, 0), nose: p(0, 0.27), lip: p(0, 0.41), mouth: p(0, 0.52),
    chin: p(0, 0.85), forehead: p(0, -0.45), cheekL: p(-0.5, 0.1), cheekR: p(0.5, 0.1), angle: 0, width,
  };
}

const POINTS = ['eyes', 'eyeL', 'eyeR', 'nose', 'lip', 'mouth', 'chin', 'forehead', 'cheekL', 'cheekR'] as const;

export function mapFace(face: Face, move: (p: Point) => Point, scale: number): Face {
  const out = { ...face, width: face.width * scale };
  for (const k of POINTS) out[k] = move(face[k]);
  return out;
}

/** Calms the jitter of the detection; follows quick movements at once */
export function smoothFace(before: Face | null, now: Face): Face {
  if (!before) return now;
  const jump = Math.hypot(now.eyes.x - before.eyes.x, now.eyes.y - before.eyes.y) / now.width;
  const k = Math.min(1, 0.35 + jump * 6);
  const mix = (a: number, b: number) => a + (b - a) * k;
  const out = { ...now, angle: mix(before.angle, now.angle), width: mix(before.width, now.width) };
  for (const p of POINTS) out[p] = { x: mix(before[p].x, now[p].x), y: mix(before[p].y, now[p].y) };
  return out;
}
