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

const SPECIES_KEY = "employee-dashboard-pet-species-v1";
const STAGE_KEY = "employee-dashboard-pet-stage-v1";
const SPECIES = ["bird", "dragon", "cat"];

const short = (min: number) =>
  min >= 60
    ? `${Math.floor(min / 60)}h ${Math.round(min % 60)}m`
    : `${Math.round(min)}m`;
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

// The sky follows the time of day.
const sky = (h: number) =>
  h < 11
    ? "from-sky-700 to-indigo-700"
    : h < 15
      ? "from-blue-700 to-sky-700"
      : h < 18
        ? "from-indigo-700 to-rose-700"
        : "from-slate-900 to-indigo-900";

export default function DayTrack({
  segments,
  nowMs,
  goalMinutes,
  title,
  clock,
}: Props) {
  const [picked, setPicked] = useState<number | null>(null);
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0);
  const hour = (ms: number) => (ms - midnight) / 3_600_000;

  const spans = segments.map((x) => {
    const start = Math.max(midnight, Date.parse(x.start));
    const end = x.end ? Date.parse(x.end) : nowMs;
    return {
      id: x.id,
      start,
      end,
      open: !x.end,
      min: Math.max(0, end - start) / 60_000,
    };
  });
  const running = spans.find((x) => x.open);
  const total = spans.reduce((sum, x) => sum + x.min, 0);
  const reached = total >= goalMinutes;
  const chosen = spans.find((x) => x.id === picked);

  const now = hour(nowMs);
  const first = Math.floor(
    Math.min(8, now, ...spans.map((x) => hour(x.start))),
  );
  const last = Math.ceil(Math.max(18, now, ...spans.map((x) => hour(x.end))));
  const pct = (h: number) => ((h - first) / (last - first)) * 100;
  const petAt = Math.min(96, Math.max(4, pct(now)));
  const label = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;

  const says = !running
    ? reached
      ? "Goal done. Pahinga muna!"
      : "Start tayo ng task?"
    : running.min >= 50
      ? "Stretch break muna?"
      : reached
        ? "Lampas na sa goal!"
        : "Focus mode!";

  return (
    <section
      className={`rounded-3xl bg-gradient-to-r ${sky(now)} p-6 text-white shadow-lg`}
    >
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

      <div className="relative mt-6 h-36 border-b-4 border-white">
        {spans.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-label={`${time(x.start)}, ${short(x.min)}`}
            onClick={() => setPicked(picked === x.id ? null : x.id)}
            className={`absolute bottom-0 h-10 rounded-t-lg ${x.open ? "bg-amber-300" : "bg-cyan-200"} ${picked === x.id ? "ring-2 ring-white" : ""}`}
            style={{
              left: `${pct(hour(x.start))}%`,
              width: `${Math.max(0.8, pct(hour(x.end)) - pct(hour(x.start)))}%`,
            }}
          />
        ))}
        <div
          className="absolute bottom-10 flex -translate-x-1/2 flex-col items-center"
          style={{ left: `${petAt}%` }}
        >
          <span
            className={`mb-1 whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-800 ${
              petAt > 85
                ? "-translate-x-1/3"
                : petAt < 15
                  ? "translate-x-1/3"
                  : ""
            }`}
          >
            {says}
          </span>
          <TrackPet active={Boolean(running) || reached} />
        </div>
      </div>

      <div className="mt-2 flex justify-between text-xs">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i}>
            {label(Math.round(first + ((last - first) * i) / 5))}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm">
        <span>{short(total)} focus today</span>
        <span>
          {reached
            ? "🏁 Goal reached"
            : `🏁 ${short(goalMinutes - total)} to go`}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/25">
        <div
          className="h-full rounded-full bg-white"
          style={{ width: `${Math.min(100, (total / goalMinutes) * 100)}%` }}
        />
      </div>
      {chosen && (
        <p className="mt-3 text-sm">
          {time(chosen.start)} to {chosen.open ? "now" : time(chosen.end)}:{" "}
          {short(chosen.min)}
        </p>
      )}
    </section>
  );
}

// Same pet as the pet card. Tap it to swap. It only moves while you work.
function TrackPet({ active }: { active: boolean }) {
  const [pet, setPet] = useState({ species: "bird", stage: 0 });

  useEffect(() => {
    try {
      const species = localStorage.getItem(SPECIES_KEY) ?? "bird";
      const stage = Number(localStorage.getItem(STAGE_KEY) ?? 0);
      if (species !== pet.species || stage !== pet.stage)
        setPet({ species, stage });
    } catch {
      /* keep the default */
    }
  });

  const { species, stage } = pet;
  const swap = () => {
    if (stage === 0) return;
    const next = SPECIES[(SPECIES.indexOf(species) + 1) % SPECIES.length];
    try {
      localStorage.setItem(SPECIES_KEY, next);
    } catch {
      /* swap for this visit only */
    }
    setPet({ species: next, stage });
  };

  const sheet =
    active && stage === 4
      ? species === "cat"
        ? "/pets/cat/4-walk.png"
        : `/pets/${species}/4-fly.png`
      : null;
  const still = stage === 0 ? "/pets/egg.png" : `/pets/${species}/${stage}.png`;

  return (
    <button
      type="button"
      onClick={swap}
      aria-label="Swap pet"
      className="block h-16 w-16"
    >
      <style>{`
        @keyframes track-pet { to { background-position: -256px 0; } }
        .track-pet { animation: track-pet 0.6s steps(4) infinite; }
        @media (prefers-reduced-motion: reduce) { .track-pet { animation: none; } }
      `}</style>
      {sheet ? (
        <span
          className="track-pet block h-16 w-16"
          style={{
            backgroundImage: `url(${sheet})`,
            backgroundSize: "256px 64px",
          }}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={still} className="h-16 w-16 object-contain" />
      )}
    </button>
  );
}
