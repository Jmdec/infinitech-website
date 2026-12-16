// app/attendance/page.tsx
"use client";

import { useState } from "react";
import {
  Camera,
  CheckCircle2,
  Loader,
  LogIn,
  LogOut,
  XCircle,
} from "lucide-react";
import FaceCamera from "@/components/attendance/FaceCamera";
import {
  fmtMins,
  fmtTime,
  type AttendanceRecord,
  type FaceSample,
} from "@/lib/attendance/types";

interface ScanResult {
  ticket: string;
  action: "time_in" | "time_out" | "done";
  employee: { full_name: string; employee_code: string };
}

type Step =
  | { name: "start" }
  | { name: "loading"; text: string }
  | { name: "camera" }
  | { name: "confirm"; scan: ScanResult }
  | { name: "success"; record: AttendanceRecord }
  | { name: "error"; message: string };

// Waits up to 15 s for a good GPS fix (50 m or better), then uses the best one found.
const getPosition = () =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    let best: GeolocationPosition | null = null;
    const finish = () => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(timer);
      best ? resolve(best) : reject(new Error("No location"));
    };
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
        if (pos.coords.accuracy <= 50) finish();
      },
      (err) => {
        navigator.geolocation.clearWatch(id);
        clearTimeout(timer);
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
    const timer = setTimeout(finish, 15000);
  });

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Something went wrong. Please try again.");
  return data as T;
}

export default function AttendancePage() {
  const [step, setStep] = useState<Step>({ name: "start" });
  const [position, setPosition] = useState<GeolocationCoordinates | null>(null);

  const fail = (error: unknown) =>
    setStep({
      name: "error",
      message:
        error instanceof Error ? error.message : "Something went wrong. Please try again.",
    });

  const start = async () => {
    setStep({ name: "loading", text: "Getting your location..." });
    try {
      const { coords } = await getPosition();
      setPosition(coords);
      setStep({ name: "camera" });
    } catch {
      fail(
        new Error(
          "Location is required. Turn on GPS and allow location access in your browser.",
        ),
      );
    }
  };

  const handleFace = async ([face]: FaceSample[]) => {
    if (!position) return;
    setStep({ name: "loading", text: "Recognizing face..." });
    try {
      const scan = await post<ScanResult>("/api/attendance/scan", {
        ...face,
        lat: position.latitude,
        lng: position.longitude,
        accuracy: position.accuracy,
      });
      setStep({ name: "confirm", scan });
    } catch (error) {
      fail(error);
    }
  };

  const punch = async (ticket: string) => {
    setStep({ name: "loading", text: "Saving..." });
    try {
      const { record } = await post<{ record: AttendanceRecord }>(
        "/api/attendance/punch",
        { ticket },
      );
      setStep({ name: "success", record });
    } catch (error) {
      fail(error);
    }
  };

  const reset = () => setStep({ name: "start" });

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-blue-600 to-purple-600 p-4">
      <div className="w-full max-w-sm space-y-5 rounded-2xl bg-white p-6 text-center text-slate-900 shadow-xl">
        <div>
          <h1 className="text-2xl font-bold">Employee Attendance</h1>
          <p className="text-sm text-slate-500">8:00 AM – 5:00 PM</p>
        </div>

        {step.name === "start" && (
          <>
            <p className="text-sm text-slate-600">
              We will ask for camera and location permission.
            </p>
            <button
              onClick={start}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-4 font-semibold text-white"
            >
              <Camera className="h-5 w-5" /> Scan Face
            </button>
          </>
        )}

        {step.name === "loading" && (
          <div className="py-10">
            <Loader className="mx-auto mb-3 h-8 w-8 animate-spin text-blue-600" />
            <p className="text-sm">{step.text}</p>
          </div>
        )}

        {step.name === "camera" && (
          <>
            <FaceCamera onComplete={handleFace} />
            <button
              onClick={reset}
              className="text-sm text-slate-500 underline"
            >
              Cancel
            </button>
          </>
        )}

        {step.name === "confirm" && (
          <>
            <div>
              <p className="text-xl font-bold">
                {step.scan.employee.full_name}
              </p>
              <p className="text-sm text-slate-500">
                {step.scan.employee.employee_code}
              </p>
            </div>
            {step.scan.action === "done" ? (
              <p className="text-sm">
                Your attendance for today is complete.
              </p>
            ) : (
              <button
                onClick={() => punch(step.scan.ticket)}
                className={`flex w-full items-center justify-center gap-2 rounded-xl py-4 font-semibold text-white ${
                  step.scan.action === "time_in"
                    ? "bg-green-600"
                    : "bg-blue-600"
                }`}
              >
                {step.scan.action === "time_in" ? (
                  <>
                    <LogIn className="h-5 w-5" /> Time In
                  </>
                ) : (
                  <>
                    <LogOut className="h-5 w-5" /> Time Out
                  </>
                )}
              </button>
            )}
            <button
              onClick={reset}
              className="text-sm text-slate-500 underline"
            >
              {step.scan.action === "done" ? "Close" : "This isn't me / Cancel"}
            </button>
          </>
        )}

        {step.name === "success" && (
          <>
            <CheckCircle2 className="mx-auto h-14 w-14 text-green-600" />
            <div>
              <p className="text-lg font-bold">{step.record.full_name}</p>
              <p className="text-3xl font-bold">
                {fmtTime(step.record.time_out ?? step.record.time_in)}
              </p>
              <p className="text-sm text-slate-500">
                {step.record.time_out
                  ? "Time Out recorded"
                  : "Time In recorded"}
              </p>
              {!step.record.time_out && step.record.late_minutes > 0 && (
                <p className="mt-1 text-sm font-medium text-orange-600">
                  Late: {fmtMins(step.record.late_minutes)}
                </p>
              )}
            </div>
            <button
              onClick={reset}
              className="w-full rounded-xl border py-3 font-medium"
            >
              Done
            </button>
          </>
        )}

        {step.name === "error" && (
          <>
            <XCircle className="mx-auto h-14 w-14 text-red-500" />
            <p className="text-sm">{step.message}</p>
            <button
              onClick={reset}
              className="w-full rounded-xl border py-3 font-medium"
            >
              Try again
            </button>
          </>
        )}
      </div>
    </main>
  );
}
