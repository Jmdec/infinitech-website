// scripts/copy-face-models.mjs
// Run once: node scripts/copy-face-models.mjs
import { cp, mkdir, writeFile } from "node:fs/promises";

await mkdir("public/models/human", { recursive: true });
for (const name of [
  "blazeface",
  "facemesh",
  "faceres",
  "antispoof",
  "liveness",
]) {
  for (const ext of ["json", "bin"]) {
    await cp(
      `node_modules/@vladmandic/human/models/${name}.${ext}`,
      `public/models/human/${name}.${ext}`,
    );
  }
}

await cp(
  "node_modules/@vladmandic/human/dist/human.js",
  "public/models/human/human.js",
);

await cp("node_modules/@mediapipe/tasks-vision/wasm", "public/mediapipe/wasm", {
  recursive: true,
});

const url =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";
const res = await fetch(url);
if (!res.ok) throw new Error(`Download failed: ${res.status}`);
await writeFile(
  "public/models/face_landmarker.task",
  Buffer.from(await res.arrayBuffer()),
);

console.log("Face models ready.");
