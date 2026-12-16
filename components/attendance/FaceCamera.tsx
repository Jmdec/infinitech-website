// components/attendance/FaceCamera.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import {
  captureFace,
  loadEngine,
  readFrame,
} from "@/lib/attendance/face-engine";
import type { FaceSample } from "@/lib/attendance/types";

interface FaceCameraProps {
  /** Ilang kuha ang kailangan (1 sa attendance, 3 sa registration) */
  samples?: number;
  onComplete: (samples: FaceSample[]) => void;
}

export default function FaceCamera({
  samples = 1,
  onComplete,
}: FaceCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [status, setStatus] = useState("Opening camera...");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const run = async () => {
      setFailed(false);
      setStatus("Opening camera...");

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("HTTPS is required for the camera to work.");
      }
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      });
      const video = videoRef.current;
      if (stopped || !video) return;
      video.srcObject = stream;
      await video.play();

      setStatus("Loading face models...");
      const engine = await loadEngine();

      const collected: FaceSample[] = [];
      let sawClosed = false;
      let blinked = false;

      while (!stopped) {
        const frame = readFrame(engine, video);

        if (frame.faces === 0) setStatus("Face the camera");
        else if (frame.faces > 1) setStatus("Only one person should be in view");
        else if (!frame.centered) setStatus("Move closer and center your face");
        else if (!blinked) {
          setStatus("Blink once");
          if (frame.eyesClosed) sawClosed = true;
          else if (sawClosed && frame.eyesOpen) blinked = true;
        } else if (frame.eyesOpen) {
          setStatus(
            samples > 1
              ? `Capturing ${collected.length + 1}/${samples}, slightly move your head`
              : "Checking face...",
          );
          const sample = await captureFace(engine, video);
          if (stopped) return;
          if (sample) collected.push(sample);
          if (collected.length >= samples) {
            stream.getTracks().forEach((t) => t.stop());
            onCompleteRef.current(collected);
            return;
          }
          await wait(900);
        }

        await wait(60);
      }
    };

    run().catch((error: Error) => {
      if (stopped) return;
      stream?.getTracks().forEach((t) => t.stop());
      setFailed(true);
      setStatus(
        error.name === "NotAllowedError"
          ? "Camera access was denied. Allow it in your browser settings."
          : error.message || "Could not open the camera.",
      );
    });

    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [samples, attempt]);

  return (
    <div className="space-y-3 text-center">
      <div className="relative mx-auto aspect-square w-full max-w-xs overflow-hidden rounded-full border-4 border-blue-500 bg-slate-900">
        <video
          ref={videoRef}
          muted
          playsInline
          className="h-full w-full -scale-x-100 object-cover"
        />
      </div>
      <p className="text-sm font-medium" aria-live="polite">
        {status}
      </p>
      {failed && (
        <button
          type="button"
          onClick={() => setAttempt((a) => a + 1)}
          className="rounded-lg border px-4 py-2 text-sm font-medium"
        >
          Try again
        </button>
      )}
    </div>
  );
}
