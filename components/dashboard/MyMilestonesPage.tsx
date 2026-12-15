"use client";
// components/dashboard/MyMilestonesPage.tsx
//
// "Level map" layout: milestones are checkpoints on a winding path
// (oldest at the top-left, newest + "You are here" at the end).
// Click a checkpoint to read it. No sideways scroll.

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  BadgeCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Flag,
  Hourglass,
  Lock,
  Rocket,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import {
  buildMilestones,
  dayPart,
  fmtDate,
  parseDay,
  startOfToday,
  useEmployeeAccount,
  type Milestone,
} from "@/lib/employee-account";
import { adminFetch } from "@/lib/admin-fetch";

/* ── Tones ─────────────────────────────────────────────────────────────── */

type Tone = {
  icon: LucideIcon;
  node: string;
  chip: string;
  bar: string;
};

// Full class names so Tailwind can see them.
const TONES: Record<string, Tone> = {
  onboarding: {
    icon: Rocket,
    node: "bg-emerald-500 text-white",
    chip: "bg-emerald-50 text-emerald-700",
    bar: "bg-emerald-500",
  },
  regular: {
    icon: BadgeCheck,
    node: "bg-blue-600 text-white",
    chip: "bg-blue-50 text-blue-700",
    bar: "bg-blue-600",
  },
  promotion: {
    icon: TrendingUp,
    node: "bg-teal-600 text-white",
    chip: "bg-teal-50 text-teal-700",
    bar: "bg-teal-600",
  },
  anniversary: {
    icon: Award,
    node: "bg-orange-500 text-white",
    chip: "bg-orange-50 text-orange-700",
    bar: "bg-orange-500",
  },
  evaluation: {
    icon: ClipboardCheck,
    node: "bg-amber-500 text-white",
    chip: "bg-amber-50 text-amber-700",
    bar: "bg-amber-500",
  },
  request: {
    icon: Sparkles,
    node: "bg-violet-600 text-white",
    chip: "bg-violet-50 text-violet-700",
    bar: "bg-violet-600",
  },
  other: {
    icon: Flag,
    node: "bg-indigo-600 text-white",
    chip: "bg-indigo-50 text-indigo-700",
    bar: "bg-indigo-600",
  },
};

function toneFor(text: string): { tone: Tone; label: string } {
  const t = text.toLowerCase();
  if (t.includes("anniversary"))
    return { tone: TONES.anniversary, label: "Anniversary" };
  if (t.includes("promot") || t.includes("demot"))
    return { tone: TONES.promotion, label: "Position change" };
  if (t.includes("onboarding"))
    return { tone: TONES.onboarding, label: "Onboarding" };
  if (t.includes("regular"))
    return { tone: TONES.regular, label: "Regularization" };
  if (t.includes("evaluat"))
    return { tone: TONES.evaluation, label: "Evaluation" };
  if (t.includes("request") || t.includes("subscription"))
    return { tone: TONES.request, label: "Request" };
  return { tone: TONES.other, label: "Milestone" };
}

/* ── Auto milestones (galing sa masterfile fields) ─────────────────────── */

const pad = (n: number) => String(n).padStart(2, "0");
const toYMD = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

type PositionHistoryEntry = {
  action?: string;
  old_position?: string | null;
  new_position?: string | null;
  effective_date?: string | null;
};

const makeMilestone = (
  key: string,
  date: string,
  particulars: string,
  notes = "",
): Milestone => ({ id: `auto-${key}`, date, particulars, notes });

function buildAutoMilestones(
  employee: any,
  history: PositionHistoryEntry[],
): Milestone[] {
  if (!employee) return [];
  const today = toYMD(startOfToday());
  const out: Milestone[] = [];

  const reg = String(employee.regularization_date ?? "").slice(0, 10);
  if (reg && reg <= today) {
    out.push(
      makeMilestone(
        "regularization",
        reg,
        "Regularization",
        "You became a regular employee.",
      ),
    );
  }

  history.forEach((h, i) => {
    const date = String(h.effective_date ?? "").slice(0, 10);
    if (!date || date > today || !h.new_position) return;
    const demoted = h.action === "Demote";
    out.push(
      makeMilestone(
        `position-${i}-${date}`,
        date,
        `${demoted ? "Demoted" : "Promoted"} to ${h.new_position}`,
        h.old_position ? `From ${h.old_position}` : "",
      ),
    );
  });

  const hired = dayPart(employee.date_hired);
  const m = hired.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const [hy, hm, hd] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const thisYear = startOfToday().getFullYear();
    for (let y = hy + 1; y <= thisYear; y++) {
      const day = hm === 2 && hd === 29 && !isLeap(y) ? 28 : hd;
      const date = `${y}-${pad(hm)}-${pad(day)}`;
      if (date > today) break;
      const years = y - hy;
      out.push(
        makeMilestone(
          `anniversary-${years}`,
          date,
          `${years} ${years === 1 ? "year" : "years"} work anniversary`,
          "Thank you for your service!",
        ),
      );
    }
  }

  return out;
}

// Alisin ang auto milestone kung may kapareho na (same date + same uri).
function mergeMilestones(base: Milestone[], auto: Milestone[]): Milestone[] {
  const sig = (m: Milestone) =>
    `${String(m.date).slice(0, 10)}|${toneFor(m.particulars).label}`;
  const seen = new Set(base.map(sig));
  const extra = auto.filter((m) => !seen.has(sig(m)));
  return [...base, ...extra].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  );
}

const isManual = (m: Milestone) => !/^(auto|derived)-/.test(String(m.id));

/* ── Helpers ───────────────────────────────────────────────────────────── */

function relativeTime(day: string) {
  const diff = Math.round(
    (startOfToday().getTime() - parseDay(day).getTime()) / 86_400_000,
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff === -1) return "Tomorrow";
  if (diff < 0) return `In ${Math.abs(diff)} days`;
  if (diff < 30) return `${diff} days ago`;
  const months = Math.floor(diff / 30.44);
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"} ago`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${years} ${years === 1 ? "year" : "years"}${
    rest ? ` ${rest} mo` : ""
  } ago`;
}

const shortDate = (day: string) =>
  parseDay(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

function tenureMonths(hired: string) {
  if (!hired) return 0;
  const start = parseDay(hired);
  const now = startOfToday();
  let months =
    (now.getFullYear() - start.getFullYear()) * 12 +
    (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  return Math.max(0, months);
}

function tenureText(hired: string) {
  if (!hired) return "—";
  const months = tenureMonths(hired);
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} ${m === 1 ? "month" : "months"}`;
  return `${y} ${y === 1 ? "year" : "years"}${m ? ` ${m} mo` : ""}`;
}

function nextAnniversary(hired: string) {
  const m = hired.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [hy, hm, hd] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const today = startOfToday();
  const at = (y: number) =>
    new Date(y, hm - 1, hm === 2 && hd === 29 && !isLeap(y) ? 28 : hd);

  let n = Math.max(1, today.getFullYear() - hy);
  while (at(hy + n).getTime() <= today.getTime()) n++;
  const next = at(hy + n);
  const prev = n === 1 ? parseDay(hired) : at(hy + n - 1);
  const total = next.getTime() - prev.getTime();
  const done = today.getTime() - prev.getTime();

  return {
    years: n,
    days: Math.round((next.getTime() - today.getTime()) / 86_400_000),
    progress: Math.min(100, Math.max(0, Math.round((done / total) * 100))),
    date: toYMD(next),
  };
}

// Number of checkpoints per row of the path.
function useCols() {
  const [cols, setCols] = useState(4);
  useEffect(() => {
    const update = () =>
      setCols(window.innerWidth >= 1024 ? 4 : window.innerWidth >= 640 ? 3 : 2);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return cols;
}

/* ── UI pieces ─────────────────────────────────────────────────────────── */

function StatTile({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur-sm">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-white/80">
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-1.5 truncate text-xl font-bold tabular-nums sm:text-2xl">
        {value}
      </p>
    </div>
  );
}

function Ring({ progress, days }: { progress: number; days: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-32 w-32 shrink-0">
      <svg aria-hidden="true" className="-rotate-90" viewBox="0 0 120 120">
        <circle
          cx="60"
          cy="60"
          fill="none"
          r={r}
          stroke="#e2e8f0"
          strokeWidth="10"
        />
        <circle
          cx="60"
          cy="60"
          fill="none"
          r={r}
          stroke="url(#ringGrad)"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress / 100)}
          strokeLinecap="round"
          strokeWidth="10"
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#d946ef" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-extrabold tabular-nums text-slate-900">
          {days}
        </span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {days === 1 ? "day left" : "days left"}
        </span>
      </div>
    </div>
  );
}

type Badge = {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  unlocked: boolean;
  color: string;
};

function BadgeTile({ b }: { b: Badge }) {
  const Icon = b.unlocked ? b.icon : Lock;
  return (
    <div
      className={`flex flex-col items-center rounded-2xl border p-3 text-center ${
        b.unlocked
          ? "border-slate-200 bg-white shadow-sm"
          : "border-dashed border-slate-300 bg-slate-50"
      }`}
      title={b.hint}
    >
      <span
        className={`flex h-11 w-11 items-center justify-center rounded-full ${
          b.unlocked
            ? `${b.color} text-white shadow-md`
            : "bg-slate-200 text-slate-400"
        }`}
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <p
        className={`mt-2 text-xs font-semibold ${
          b.unlocked ? "text-slate-900" : "text-slate-400"
        }`}
      >
        {b.label}
      </p>
      <p className="text-[10px] text-slate-400">
        {b.unlocked ? "Unlocked" : b.hint}
      </p>
    </div>
  );
}

/* ── The winding path ──────────────────────────────────────────────────── */

const VB_W = 1000; // virtual width of the path drawing
const ROW_H = 200; // height of one row (px)
const NODE_Y = 52; // checkpoint center, from the top of its row (px)

function JourneyMap({
  items,
  selectedId,
  latestId,
  onSelect,
}: {
  items: Milestone[]; // oldest first
  selectedId: string;
  latestId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const cols = useCols();
  const total = items.length + 1; // + "You are here"
  const rows = Math.ceil(total / cols);

  const pos = (i: number) => {
    const row = Math.floor(i / cols);
    const c = i % cols;
    const col = row % 2 === 0 ? c : cols - 1 - c;
    return {
      row,
      xPct: ((col + 0.5) / cols) * 100,
      x: ((col + 0.5) / cols) * VB_W,
      y: row * ROW_H + NODE_Y,
    };
  };

  // One continuous path through every checkpoint, U-turning at row ends.
  const d = useMemo(() => {
    const parts: string[] = [];
    for (let i = 0; i < total; i++) {
      const p = pos(i);
      if (i === 0) {
        parts.push(`M ${p.x} ${p.y}`);
        continue;
      }
      const prev = pos(i - 1);
      if (prev.row === p.row) {
        parts.push(`L ${p.x} ${p.y}`);
      } else {
        const bulge = (prev.row % 2 === 0 ? 1 : -1) * 70;
        parts.push(
          `C ${prev.x + bulge} ${prev.y} ${p.x + bulge} ${p.y} ${p.x} ${p.y}`,
        );
      }
    }
    return parts.join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, cols]);

  const height = rows * ROW_H;

  return (
    <div
      className="relative w-full rounded-2xl bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:18px_18px]"
      style={{ height }}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
        preserveAspectRatio="none"
        viewBox={`0 0 ${VB_W} ${height}`}
      >
        <defs>
          <linearGradient
            gradientUnits="userSpaceOnUse"
            id="pathGrad"
            x1="0"
            x2="0"
            y1="0"
            y2={height}
          >
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="55%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#d946ef" />
          </linearGradient>
        </defs>
        <path
          d={d}
          fill="none"
          stroke="#e2e8f0"
          strokeLinecap="round"
          strokeWidth="14"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={d}
          fill="none"
          stroke="url(#pathGrad)"
          strokeDasharray="2 10"
          strokeLinecap="round"
          strokeWidth="5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {items.map((m, i) => {
        const p = pos(i);
        const { tone } = toneFor(m.particulars);
        const Icon = tone.icon;
        const active = String(m.id) === selectedId;
        return (
          <button
            aria-label={`${m.particulars}, ${shortDate(m.date)}`}
            aria-pressed={active}
            className="group absolute flex -translate-x-1/2 flex-col items-center text-center focus-visible:outline-none"
            key={String(m.id)}
            style={{
              left: `${p.xPct}%`,
              top: p.y - 28,
              width: `${100 / cols}%`,
            }}
            type="button"
            onClick={() => onSelect(String(m.id))}
          >
            <span
              className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-md ring-4 transition group-hover:scale-110 group-focus-visible:ring-violet-400 ${
                tone.node
              } ${active ? "scale-110 ring-violet-300" : "ring-white"}`}
            >
              <Icon aria-hidden="true" className="h-6 w-6" />
              {String(m.id) === latestId && (
                <span className="absolute -right-2 -top-2 rounded-full bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white shadow">
                  New
                </span>
              )}
            </span>
            <span
              className={`mt-2 line-clamp-2 max-w-[150px] text-[11px] font-semibold leading-tight ${
                active ? "text-violet-700" : "text-slate-800"
              }`}
            >
              {m.particulars}
            </span>
            <span className="mt-0.5 text-[10px] text-slate-400">
              {shortDate(m.date)}
            </span>
          </button>
        );
      })}

      {/* You are here */}
      {(() => {
        const p = pos(items.length);
        return (
          <div
            className="absolute flex -translate-x-1/2 flex-col items-center text-center"
            style={{
              left: `${p.xPct}%`,
              top: p.y - 28,
              width: `${100 / cols}%`,
            }}
          >
            <span className="relative flex h-14 w-14">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fuchsia-400 opacity-50" />
              <span className="relative inline-flex h-14 w-14 items-center justify-center rounded-full bg-fuchsia-600 text-white shadow-lg ring-4 ring-white">
                <Flag aria-hidden="true" className="h-6 w-6" />
              </span>
            </span>
            <span className="mt-2 rounded-full bg-fuchsia-600 px-3 py-0.5 text-[11px] font-bold text-white shadow">
              You are here
            </span>
            <span className="mt-0.5 text-[10px] text-slate-400">
              {shortDate(toYMD(startOfToday()))}
            </span>
          </div>
        );
      })()}
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function MyMilestonesPage() {
  const { employee, manual, loaded, error } = useEmployeeAccount(true);
  const [history, setHistory] = useState<PositionHistoryEntry[]>([]);
  const [selId, setSelId] = useState<string | null>(null);

  // Position history (promotion / demotion) ng naka-login na employee.
  useEffect(() => {
    const id = (employee as any)?.id;
    if (!id) return;
    let cancelled = false;

    adminFetch(`/api/employee-masterfile/${id}/position-history`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && Array.isArray(d?.data)) setHistory(d.data);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [employee]);

  // Newest first (for stats) and oldest first (for the path).
  const milestones = useMemo(
    () =>
      mergeMilestones(
        buildMilestones(manual, employee),
        buildAutoMilestones(employee, history),
      ),
    [manual, employee, history],
  );
  const chrono = useMemo(() => [...milestones].reverse(), [milestones]);

  const hired = dayPart(employee?.date_hired);
  const latest = milestones[0];
  const next = useMemo(() => nextAnniversary(hired), [hired]);

  const selected =
    chrono.find((m) => String(m.id) === selId) ?? chrono[chrono.length - 1];
  const selIndex = selected ? chrono.indexOf(selected) : -1;

  const badges: Badge[] = useMemo(() => {
    const months = tenureMonths(hired);
    const has = (l: string) =>
      milestones.some((m) => toneFor(m.particulars).label === l);
    const yr = (n: number): Badge => ({
      key: `y${n}`,
      label: `${n} ${n === 1 ? "Year" : "Years"}`,
      hint: `At ${n} ${n === 1 ? "year" : "years"}`,
      icon: Award,
      unlocked: months >= n * 12,
      color: "bg-gradient-to-br from-amber-400 to-orange-500",
    });
    return [
      {
        key: "onboard",
        label: "Onboard",
        hint: "Join the team",
        icon: Rocket,
        unlocked: Boolean(hired),
        color: "bg-gradient-to-br from-emerald-400 to-emerald-600",
      },
      {
        key: "regular",
        label: "Regular",
        hint: "Get regularized",
        icon: BadgeCheck,
        unlocked: has("Regularization"),
        color: "bg-gradient-to-br from-blue-500 to-blue-700",
      },
      {
        key: "promo",
        label: "Rising Star",
        hint: "Get promoted",
        icon: TrendingUp,
        unlocked: has("Position change"),
        color: "bg-gradient-to-br from-teal-400 to-teal-600",
      },
      yr(1),
      yr(3),
      yr(5),
    ];
  }, [milestones, hired]);

  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const sel = selected ? toneFor(selected.particulars) : null;
  const SelIcon = sel?.tone.icon;

  return (
    <div className="space-y-6 pb-8">
      {/* Hero */}
      <header className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 px-6 py-8 text-white shadow-lg sm:px-9">
        <div className="absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 -z-10 h-64 w-64 rounded-full bg-fuchsia-300/20 blur-3xl" />

        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
            <Flag aria-hidden="true" className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              My Milestones
            </h1>
            <p className="mt-1 text-sm text-white/80">
              Your journey within the organization.
            </p>
          </div>
        </div>

        {loaded && employee && (
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <StatTile
              icon={Trophy}
              label="Milestones"
              value={String(milestones.length)}
            />
            <StatTile
              icon={Hourglass}
              label="Time with us"
              value={tenureText(hired)}
            />
            <StatTile
              icon={CalendarDays}
              label="Latest"
              value={latest ? relativeTime(latest.date) : "—"}
            />
          </div>
        )}
      </header>

      {error && (
        <p
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          role="alert"
        >
          {error}
        </p>
      )}

      {!loaded ? (
        <div className="h-72 animate-pulse rounded-3xl bg-slate-100" />
      ) : !employee ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          Your account is not linked to an employee record yet. Ask HR to link
          it.
        </p>
      ) : milestones.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Flag aria-hidden="true" className="h-7 w-7" />
          </span>
          <p className="mt-3 font-semibold text-slate-900">No milestones yet</p>
          <p className="text-sm text-slate-500">
            HR adds new ones as they happen.
          </p>
        </section>
      ) : (
        <>
          {/* Journey map */}
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {/* Selected checkpoint */}
            {selected && sel && SelIcon && (
              <div className="flex flex-col gap-4 border-b border-slate-100 bg-slate-50/70 p-5 sm:flex-row sm:items-center">
                <span
                  className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl shadow-md ${sel.tone.node}`}
                >
                  <SelIcon aria-hidden="true" className="h-8 w-8" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${sel.tone.chip}`}
                    >
                      {sel.label}
                    </span>
                    {selected.id === latest?.id && (
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-600">
                        Latest
                      </span>
                    )}
                    {isManual(selected) && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Added by HR
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1.5 text-lg font-bold leading-snug text-slate-900">
                    {selected.particulars}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                    {fmtDate(selected.date)} · {relativeTime(selected.date)}
                  </p>
                  {selected.notes && (
                    <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
                      {selected.notes}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                  <span className="mr-1 text-xs tabular-nums text-slate-400">
                    {selIndex + 1} / {chrono.length}
                  </span>
                  <button
                    aria-label="Previous milestone"
                    className="rounded-full p-2 ring-1 ring-slate-300 hover:bg-white disabled:opacity-40"
                    disabled={selIndex <= 0}
                    type="button"
                    onClick={() => setSelId(String(chrono[selIndex - 1].id))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    aria-label="Next milestone"
                    className="rounded-full p-2 ring-1 ring-slate-300 hover:bg-white disabled:opacity-40"
                    disabled={selIndex >= chrono.length - 1}
                    type="button"
                    onClick={() => setSelId(String(chrono[selIndex + 1].id))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="p-3 sm:p-5">
              <JourneyMap
                items={chrono}
                latestId={latest ? String(latest.id) : undefined}
                selectedId={selected ? String(selected.id) : ""}
                onSelect={setSelId}
              />
            </div>
          </section>

          {/* Next up + Badges */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
            <section className="flex items-center gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              {next ? (
                <>
                  <Ring days={next.days} progress={next.progress} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <Target
                        aria-hidden="true"
                        className="h-4 w-4 text-violet-600"
                      />
                      Next checkpoint
                    </p>
                    <p className="mt-1.5 text-base font-bold leading-snug text-slate-900">
                      {next.years} {next.years === 1 ? "year" : "years"} work
                      anniversary
                    </p>
                    <p className="text-xs text-slate-500">
                      {fmtDate(next.date)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {next.progress}% of the way there
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  Walang date hired sa record mo.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Award
                    aria-hidden="true"
                    className="h-4 w-4 text-orange-500"
                  />
                  Badges
                </p>
                <span className="text-xs text-slate-500">
                  {unlockedCount} / {badges.length} unlocked
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
                {badges.map((b) => (
                  <BadgeTile b={b} key={b.key} />
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
