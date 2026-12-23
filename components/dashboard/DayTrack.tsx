"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

type Props = {
  segments: { id: number; start: string; end: string | null }[];
  nowMs: number;
  goalMinutes: number;
  title: string;
  clock: string;
};

export default function DayTrack({
  segments,
  nowMs,
  goalMinutes,
  title,
  clock,
}: Props) {
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0);
  const hour = (ms: number) => (ms - midnight) / 3_600_000;
  const spans = segments.map((x) => ({
    id: x.id,
    from: Math.max(0, hour(Date.parse(x.start))),
    to: Math.min(24, hour(x.end ? Date.parse(x.end) : nowMs)),
  }));
  const first = Math.floor(
    Math.min(8, hour(nowMs), ...spans.map((x) => x.from)),
  );
  const last = Math.ceil(Math.max(18, hour(nowMs), ...spans.map((x) => x.to)));
  const pct = (h: number) => ((h - first) / (last - first)) * 100;
  const label = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;

  return (
    <section className="rounded-3xl bg-gradient-to-r from-sky-700 to-indigo-700 p-6 text-white shadow-lg">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-medium">{title}</h2>
          <p className="text-5xl font-bold tabular-nums sm:text-7xl">{clock}</p>
        </div>
        <Link
          href="/admin/my-tasks"
          className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-indigo-700"
        >
          Open My Tasks
        </Link>
      </div>
      <div
        className="relative mt-6 h-28 border-b-4 border-white"
        role="img"
        aria-label="Today’s focus time on a timeline"
      >
        {spans.map((x) => (
          <span
            key={x.id}
            className="absolute bottom-0 h-10 rounded-t-lg bg-cyan-200"
            style={{
              left: `${pct(x.from)}%`,
              width: `${Math.max(0.6, pct(x.to) - pct(x.from))}%`,
            }}
          />
        ))}
        <span
          className="absolute bottom-10 -translate-x-1/2"
          style={{ left: `${pct(hour(nowMs))}%` }}
        >
          <TrackPet />
        </span>
        <span className="absolute right-0 top-0 text-xs">
          Goal: {Math.round(goalMinutes / 6) / 10}h focus
        </span>
      </div>
      <div className="mt-2 flex justify-between text-xs">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i}>
            {label(Math.round(first + ((last - first) * i) / 5))}
          </span>
        ))}
      </div>
    </section>
  );
}

// Shows the same pet as the "Your pet" card.
function TrackPet() {
  const [pet, setPet] = useState({ species: "bird", stage: 0 });

  // Re-reads the saved values on each render, so Swap and growth carry over.
  useEffect(() => {
    try {
      const species =
        localStorage.getItem("employee-dashboard-pet-species-v1") ?? "bird";
      const stage = Number(
        localStorage.getItem("employee-dashboard-pet-stage-v1") ?? 0,
      );
      if (species !== pet.species || stage !== pet.stage)
        setPet({ species, stage });
    } catch {
      /* keep the default */
    }
  });

  const { species, stage } = pet;
  const sheet =
    stage === 4
      ? species === "cat"
        ? "/pets/cat/4-walk.png"
        : `/pets/${species}/4-fly.png`
      : null;

  if (!sheet) {
    const src = stage === 0 ? "/pets/egg.png" : `/pets/${species}/${stage}.png`;
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" src={src} className="block h-16 w-16 object-contain" />;
  }

  return (
    <>
      <style>{`
        @keyframes track-pet { to { background-position: -256px 0; } }
        .track-pet { animation: track-pet 0.6s steps(4) infinite; }
        @media (prefers-reduced-motion: reduce) { .track-pet { animation: none; } }
      `}</style>
      <span
        className="track-pet block h-16 w-16"
        style={{
          backgroundImage: `url(${sheet})`,
          backgroundSize: "256px 64px",
        }}
      />
    </>
  );
}
