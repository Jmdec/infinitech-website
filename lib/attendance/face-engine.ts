// lib/attendance/face-engine.ts
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { Config, Human } from "@vladmandic/human";
import type { FaceSample } from "./types";

export interface Engine {
  landmarker: FaceLandmarker;
  human: Human;
}

type HumanCtor = new (config: Partial<Config>) => Human;

// Ang browser build ng Human ay nilo-load mula sa /public. Kapag in-import ito,
// hinahanap ng Next.js server build ang tfjs-node at pumapalya.
function loadHumanClass(): Promise<HumanCtor> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/models/human/human.js";
    script.onload = () =>
      resolve(
        (window as unknown as { Human: { Human: HumanCtor } }).Human.Human,
      );
    script.onerror = () => {
      script.remove();
      reject(new Error("Could not load the face models."));
    };
    document.head.appendChild(script);
  });
}

// Hides the import from the bundler so Turbopack/webpack don't try to resolve it.
const importFromUrl = new Function("u", "return import(u)") as (
  u: string,
) => Promise<typeof import("@mediapipe/tasks-vision")>;

let enginePromise: Promise<Engine> | null = null;

async function createEngine(): Promise<Engine> {
  const vision = await importFromUrl("/mediapipe/vision_bundle.mjs");
  const HumanClass = await loadHumanClass();

  const fileset =
    await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: "/models/face_landmarker.task" },
    runningMode: "VIDEO",
    numFaces: 2,
    outputFaceBlendshapes: true,
  });

  const human = new HumanClass({
    modelBasePath: "/models/human",
    filter: { enabled: true, equalization: true },
    face: {
      enabled: true,
      detector: { rotation: true, maxDetected: 1 },
      mesh: { enabled: true },
      iris: { enabled: false },
      emotion: { enabled: false },
      description: { enabled: true },
      antispoof: { enabled: true },
      liveness: { enabled: true },
    },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
    gesture: { enabled: false },
  });
  await human.load();

  return { landmarker, human };
}

/** Isang beses lang magloload ng models kahit ilang beses buksan ang camera. */
export function loadEngine() {
  enginePromise ??= createEngine().catch((error) => {
    enginePromise = null;
    throw error;
  });
  return enginePromise;
}

export interface FrameState {
  faces: number;
  centered: boolean;
  eyesClosed: boolean;
  eyesOpen: boolean;
}

export function readFrame(engine: Engine, video: HTMLVideoElement): FrameState {
  const result = engine.landmarker.detectForVideo(video, performance.now());
  const faces = result.faceLandmarks.length;
  let centered = false;
  let blink = 0;

  if (faces === 1) {
    const xs = result.faceLandmarks[0].map((p) => p.x);
    const ys = result.faceLandmarks[0].map((p) => p.y);
    const width = Math.max(...xs) - Math.min(...xs);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    centered =
      width > 0.3 && Math.abs(cx - 0.5) < 0.18 && Math.abs(cy - 0.5) < 0.18;

    const shapes = result.faceBlendshapes?.[0]?.categories ?? [];
    const score = (name: string) =>
      shapes.find((c) => c.categoryName === name)?.score ?? 0;
    blink = (score("eyeBlinkLeft") + score("eyeBlinkRight")) / 2;
  }

  return { faces, centered, eyesClosed: blink > 0.5, eyesOpen: blink < 0.25 };
}

export async function captureFace(
  engine: Engine,
  video: HTMLVideoElement,
): Promise<FaceSample | null> {
  const result = await engine.human.detect(video);
  const face = result.face[0];
  if (!face?.embedding || face.embedding.length !== 1024) return null;

  return {
    descriptor: Array.from(face.embedding),
    real: face.real ?? 0,
    live: face.live ?? 0,
  };
}
