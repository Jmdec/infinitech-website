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
const MOVES = ["hop", "tilt", "turn", "shake", "peck", "stretch", "sing"];
// Flight schedule: rest, then fly, then rest again.
const REST_SECONDS = 60;
const FLY_SECONDS = 15;
const LUNCH_START = 12; // 12 PM
const LUNCH_END = 13; // 1 PM

const short = (min: number) =>
  min >= 60
    ? `${Math.floor(min / 60)}h ${Math.floor(min % 60)}m`
    : `${Math.floor(min)}m`;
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
  const lunch = now >= LUNCH_START && now < LUNCH_END;
  const first = Math.floor(
    Math.min(8, now, ...spans.map((x) => hour(x.start))),
  );
  const last = Math.ceil(Math.max(18, now, ...spans.map((x) => hour(x.end))));
  const pct = (h: number) => ((h - first) / (last - first)) * 100;
  const petAt = Math.min(92, Math.max(8, pct(now)));
  const label = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;

  const says = lunch
    ? running
      ? "Lunch na! I-pause muna ang timer."
      : "Lunch time! Kain muna 🍚"
    : !running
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

      <div className="relative mt-6 h-48 border-b-4 border-white">
        <div
          className="absolute bottom-0 flex h-12 items-center justify-center overflow-hidden whitespace-nowrap rounded-t-lg border border-dashed border-white/60 bg-white/15 text-xs font-semibold"
          style={{
            left: `${pct(LUNCH_START)}%`,
            width: `${pct(LUNCH_END) - pct(LUNCH_START)}%`,
          }}
        >
          🍴 Lunch
        </div>

        {spans.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-label={`${time(x.start)}, ${short(x.min)}`}
            onClick={() => setPicked(picked === x.id ? null : x.id)}
            className={`absolute bottom-0 h-8 rounded-t-lg ${x.open ? "bg-amber-300" : "bg-cyan-200"} ${picked === x.id ? "ring-2 ring-white" : ""}`}
            style={{
              left: `${pct(hour(x.start))}%`,
              width: `${Math.max(0.8, pct(hour(x.end)) - pct(hour(x.start)))}%`,
            }}
          />
        ))}

        <div
          className={`pointer-events-none absolute ${running ? "bottom-8" : "bottom-0"} flex -translate-x-1/2 flex-col items-center`}
          style={{ left: `${petAt}%` }}
        >
          <span
            className={`mb-7 whitespace-nowrap rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-800 ${
              petAt > 80
                ? "-translate-x-1/3"
                : petAt < 20
                  ? "translate-x-1/3"
                  : ""
            }`}
          >
            {says}
          </span>
          <PerchedPet
            awake={Boolean(running) || reached}
            lunch={lunch}
            flyTime={
              (nowMs / 1000) % (REST_SECONDS + FLY_SECONDS) >= REST_SECONDS
            }
          />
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

// The pet rests on the track, and takes off on a schedule. Tap it to play.
function PerchedPet({
  awake,
  lunch,
  flyTime,
}: {
  awake: boolean;
  lunch: boolean;
  flyTime: boolean;
}) {
  const [pet, setPet] = useState({ species: "bird", stage: 0 });
  const [act, setAct] = useState({ name: "", n: 0 });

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

  // A random move every 3.5 seconds. A sleeping pet stays still.
  useEffect(() => {
    if (!awake && !lunch) return;
    const timer = window.setInterval(() => {
      const name = lunch
        ? "peck"
        : MOVES[Math.floor(Math.random() * MOVES.length)];
      setAct((a) => ({ name, n: a.n + 1 }));
    }, 3500);
    return () => window.clearInterval(timer);
  }, [awake, lunch]);

  const { species, stage } = pet;
  const sleeping = !awake && !lunch;
  const play = () => setAct((a) => ({ name: "love", n: a.n + 1 }));
  const swap = () => {
    const next = SPECIES[(SPECIES.indexOf(species) + 1) % SPECIES.length];
    try {
      localStorage.setItem(SPECIES_KEY, next);
    } catch {
      /* swap for this visit only */
    }
    setPet({ species: next, stage });
  };

  const src = stage === 0 ? "/pets/egg.png" : `/pets/${species}/${stage}.png`;
  // Only a fully grown pet can fly (the cat walks instead).
  const flying = flyTime && awake && !lunch && stage === 4;
  const sheet =
    species === "cat" ? "/pets/cat/4-walk.png" : `/pets/${species}/4-fly.png`;
  const effect =
    act.name === "love"
      ? "💖"
      : lunch
        ? "🍚"
        : sleeping
          ? "💤"
          : act.name === "sing"
            ? "🎵"
            : "";

  return (
    <div className="pointer-events-auto relative h-16 w-16">
      <style>{`
        @keyframes perch-breathe { 50% { transform: scale(1.04, .95); } }
        @keyframes perch-sleep { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(-8deg) scale(1.03, .9); } }
        @keyframes perch-hop { 20% { transform: scale(1.15, .8); } 50% { transform: translateY(-22px) scale(.92, 1.1); } 75% { transform: scale(1.12, .85); } }
        @keyframes perch-tilt { 30%, 70% { transform: rotate(16deg); } }
        @keyframes perch-turn { 25%, 75% { transform: scaleX(-1); } }
        @keyframes perch-shake { 20%, 60% { transform: rotate(-9deg) scale(1.08); } 40%, 80% { transform: rotate(9deg) scale(1.08); } }
        @keyframes perch-peck { 25%, 65% { transform: rotate(28deg) translateY(5px); } 45% { transform: rotate(0); } }
        @keyframes perch-stretch { 40%, 60% { transform: scale(.88, 1.22); } }
        @keyframes perch-sing { 25%, 75% { transform: rotate(-10deg) scale(1.06); } 50% { transform: rotate(-4deg); } }
        @keyframes perch-love { 30% { transform: translateY(-18px) scale(1.25); } 60% { transform: rotate(-12deg); } }
        @keyframes effect-rise { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(-26px); } }
        .perch img { transform-origin: 50% 100%; }
        @keyframes sheet-flap { to { background-position: -256px 0; } }
        @keyframes fly-around { 0%, 100% { transform: translate(0, 0); } 15% { transform: translate(-12px, -44px); } 40% { transform: translate(-70px, -56px); } 65% { transform: translate(50px, -50px); } 85% { transform: translate(10px, -40px); } }
        @keyframes walk-around { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-40px); } 75% { transform: translateX(40px); } }
        .sheet { animation: sheet-flap .6s steps(4) infinite; }
        .fly { animation: fly-around ${FLY_SECONDS}s ease-in-out infinite; }
        .walk { animation: walk-around ${FLY_SECONDS}s ease-in-out infinite; }
        .perch-breathe { animation: perch-breathe 2.4s ease-in-out infinite; transform-origin: 50% 100%; }
        .perch-sleep { animation: perch-sleep 3.6s ease-in-out infinite; transform-origin: 50% 100%; }
        .act-hop { animation: perch-hop .9s ease; }
        .act-tilt { animation: perch-tilt 1.6s ease-in-out; }
        .act-turn { animation: perch-turn 2s steps(1); }
        .act-shake { animation: perch-shake .8s ease-in-out; }
        .act-peck { animation: perch-peck 1.2s ease-in-out; }
        .act-stretch { animation: perch-stretch 1.4s ease-in-out; }
        .act-sing { animation: perch-sing 1.6s ease-in-out; }
        .act-love { animation: perch-love 1.2s ease; }
        .effect { animation: effect-rise 1.8s ease-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .perch-breathe, .perch-sleep, .perch img, .sheet, .fly, .walk, .effect { animation: none !important; }
        }
      `}</style>

      {flying ? (
        <button
          type="button"
          onClick={play}
          aria-label="Play with pet"
          className={`block h-16 w-16 ${species === "cat" ? "walk" : "fly"}`}
        >
          <span
            className="sheet block h-16 w-16"
            style={{
              backgroundImage: `url(${sheet})`,
              backgroundSize: "256px 64px",
            }}
          />
        </button>
      ) : (
        <div className={sleeping ? "perch-sleep" : "perch-breathe"}>
          <button
            key={act.n}
            type="button"
            onClick={play}
            aria-label="Play with pet"
            className="perch block h-16 w-16"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              src={src}
              className={`h-16 w-16 object-contain object-bottom drop-shadow-md act-${act.name}`}
            />
          </button>
        </div>
      )}

      {effect && (
        <span
          aria-hidden="true"
          className="effect pointer-events-none absolute right-2 top-2 text-lg"
        >
          {effect}
        </span>
      )}

      {stage > 0 && (
        <button
          type="button"
          onClick={swap}
          aria-label="Swap pet"
          className="absolute -left-6 bottom-0 rounded-full bg-white px-1.5 text-xs text-slate-700"
        >
          ⇄
        </button>
      )}
    </div>
  );
}
