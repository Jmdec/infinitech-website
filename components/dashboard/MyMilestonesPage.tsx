"use client";
// components/dashboard/MyMilestonesPage.tsx
//
// "Book" layout: milestones are chapters in a book. Cover + contents first,
// then one spread per milestone (oldest first), a "You are here" page, and
// locked chapters for what is coming next.
//
// What's new in this version
//  - Design: paper grain, chapter-tinted pages, drop caps, real serif font,
//    gold foil cover with stitched border, rough "Achieved" stamp.
//  - Animation: drag-to-flip (swipe on mobile), corner curl hint, staggered
//    page reveal, word-by-word story text, per-chapter confetti, cover
//    parallax + idle wiggle, badge unlock shine, animated tenure counter.
//  - UX: clickable progress track, searchable contents (all chapters),
//    locked future chapters, remembers last page, save/share chapter card,
//    optional page-turn sounds (off by default).
//  - Polish: aria-live status, focus return, lighter effects on low-power
//    devices, flash-free mobile detection, English-only copy.
//
// Requires: npm i framer-motion (no other new dependency)
// Tailwind 3.3+ (arbitrary `font-[family-name:...]`) and Next.js (next/font).

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Lora } from "next/font/google";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";
import {
  ArrowUp,
  Award,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Flag,
  Hourglass,
  Loader2,
  Lock,
  Rocket,
  Search,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Volume2,
  VolumeX,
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

/* ── Fonts ─────────────────────────────────────────────────────────────── */

const lora = Lora({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-lora",
});

// Full class string so Tailwind can see it.
const SERIF = "font-[family-name:var(--font-lora),Georgia,serif]";

/* ── Paper texture ─────────────────────────────────────────────────────── */

const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.15  0 0 0 0.45 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`;

/* ── Tones ─────────────────────────────────────────────────────────────── */

type Tone = {
  icon: LucideIcon;
  node: string;
  chip: string;
  bar: string;
  tint: string;
};

// Full class names so Tailwind can see them.
const TONES: Record<string, Tone> = {
  onboarding: {
    icon: Rocket,
    node: "bg-[#5B9BEA] text-white",
    chip: "bg-[#5B9BEA]/15 text-[#0F55AB]",
    bar: "bg-[#5B9BEA]",
    tint: "from-[#cfe3ff]/80 via-transparent to-transparent",
  },
  regular: {
    icon: BadgeCheck,
    node: "bg-[#1260B8] text-white",
    chip: "bg-[#1260B8]/10 text-[#0F55AB]",
    bar: "bg-[#1260B8]",
    tint: "from-[#c8dcf6]/80 via-transparent to-transparent",
  },
  promotion: {
    icon: TrendingUp,
    node: "bg-[#0F55AB] text-white",
    chip: "bg-[#0F55AB]/10 text-[#0B2A5B]",
    bar: "bg-[#0F55AB]",
    tint: "from-[#c3d8f3]/80 via-[#e6f0fc]/40 to-transparent",
  },
  anniversary: {
    icon: Award,
    node: "bg-[#0B2A5B] text-white",
    chip: "bg-[#0B2A5B]/10 text-[#0B2A5B]",
    bar: "bg-[#E6A700]",
    tint: "from-[#fbe7a6]/80 via-[#fff8e1]/40 to-transparent",
  },
  evaluation: {
    icon: ClipboardCheck,
    node: "bg-[#2E73CF] text-white",
    chip: "bg-[#2E73CF]/10 text-[#0F55AB]",
    bar: "bg-[#2E73CF]",
    tint: "from-[#d6e6fb]/80 via-transparent to-transparent",
  },
  request: {
    icon: Sparkles,
    node: "bg-[#2A9BD8] text-white",
    chip: "bg-[#2A9BD8]/10 text-[#0F55AB]",
    bar: "bg-[#2A9BD8]",
    tint: "from-[#c9ebfa]/80 via-transparent to-transparent",
  },
  other: {
    icon: Flag,
    node: "bg-[#041E3E] text-white",
    chip: "bg-[#041E3E]/10 text-[#041E3E]",
    bar: "bg-[#041E3E]",
    tint: "from-[#dbe2ea]/80 via-transparent to-transparent",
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

/* ── Auto milestones (derived from masterfile fields) ──────────────────── */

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

// Drop an auto milestone if one already exists (same date + same kind).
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

function annivDate(hired: string, years: number) {
  const m = hired.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const [hy, hm, hd] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const y = hy + years;
  const day = hm === 2 && hd === 29 && !isLeap(y) ? 28 : hd;
  return `${y}-${pad(hm)}-${pad(day)}`;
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

function spanText(from: string, to: string) {
  const a = parseDay(from);
  const b = parseDay(to);
  let months =
    (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  if (months < 1) {
    const d = Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
    return d === 0 ? "Just starting" : `${d} ${d === 1 ? "day" : "days"}`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} ${m === 1 ? "month" : "months"}`;
  return `${y} ${y === 1 ? "year" : "years"}${m ? ` ${m} mo` : ""}`;
}

const daysBetween = (from: string, to: string) =>
  Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);

// Congratulatory copy for each kind of milestone.
function storyFor(m: Milestone): { headline: string; message: string } {
  const t = m.particulars.toLowerCase();
  if (t.includes("anniversary")) {
    const n = m.particulars.match(/^(\d+)\s+year/i)?.[1];
    return {
      headline: "Happy work anniversary!",
      message: n
        ? `${n} ${n === "1" ? "year" : "years"} of showing up, learning, and making a difference. Thank you for staying with us and for everything you have built along the way.`
        : "Another year of showing up, learning, and making a difference. Thank you for being part of the team.",
    };
  }
  if (t.includes("demot")) {
    return {
      headline: "A new role, a new chapter",
      message:
        "Roles change, but your contribution stays valuable. Thank you for your flexibility and for continuing to give your best.",
    };
  }
  if (t.includes("promot")) {
    return {
      headline: "Congratulations on your promotion!",
      message:
        "Your hard work, consistency, and growth did not go unnoticed. This step up is well deserved. Keep shining!",
    };
  }
  if (t.includes("onboarding")) {
    return {
      headline: "Welcome to the team!",
      message:
        "This is where your story with us began. Thank you for taking a chance on us. We are so glad you are here.",
    };
  }
  if (t.includes("regular")) {
    return {
      headline: "Congratulations, you are now a regular!",
      message:
        "You proved your skills, your attitude, and your heart for the work. Thank you for earning your place on the team.",
    };
  }
  if (t.includes("evaluat")) {
    return {
      headline: "Great work on your evaluation!",
      message:
        "Your effort and results were seen and recognized. Keep the momentum going.",
    };
  }
  if (t.includes("request") || t.includes("subscription")) {
    return {
      headline: "Request recorded",
      message:
        "This request is now part of your journey, and HR has it on file.",
    };
  }
  return {
    headline: "A moment worth remembering",
    message: "Every step counts. Thank you for being part of this story.",
  };
}

/* ── Sound (synthesised, no assets, off by default) ────────────────────── */

function useSound(enabled: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);

  const getCtx = useCallback(() => {
    if (typeof window === "undefined") return null;
    if (!ctxRef.current) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      ctxRef.current = new AC();
    }
    if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const swish = useCallback(() => {
    if (!enabled) return;
    const c = getCtx();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 0.35);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++)
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(900, c.currentTime);
    f.frequency.exponentialRampToValueAtTime(3200, c.currentTime + 0.3);
    const g = c.createGain();
    g.gain.value = 0.1;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  }, [enabled, getCtx]);

  const ding = useCallback(() => {
    if (!enabled) return;
    const c = getCtx();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(1320, c.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, c.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.7);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.75);
  }, [enabled, getCtx]);

  useEffect(
    () => () => {
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
    },
    [],
  );

  return useMemo(() => ({ swish, ding }), [swish, ding]);
}

/* ── Small animated pieces ─────────────────────────────────────────────── */

function AnimatedNumber({
  value,
  duration = 0.9,
}: {
  value: number;
  duration?: number;
}) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => Math.round(v));
  useEffect(() => {
    const controls = animate(mv, value, { duration, ease: "easeOut" });
    return () => controls.stop();
  }, [value, duration, mv]);
  return <motion.span>{rounded}</motion.span>;
}

function TenureValue({ hired }: { hired: string }) {
  if (!hired) return <>—</>;
  const months = tenureMonths(hired);
  const y = Math.floor(months / 12);
  const m = months % 12;
  return (
    <>
      {y > 0 && (
        <>
          <AnimatedNumber value={y} />{" "}
          <span className="text-sm font-semibold text-white/80">
            {y === 1 ? "yr" : "yrs"}
          </span>{" "}
        </>
      )}
      <AnimatedNumber value={m} />{" "}
      <span className="text-sm font-semibold text-white/80">
        {m === 1 ? "mo" : "mos"}
      </span>
    </>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  valueNode,
  count,
  delay = 0,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  valueNode?: ReactNode;
  count?: number;
  delay?: number;
}) {
  return (
    <motion.div
      className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur-sm"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5, ease: "easeOut" }}
      whileHover={{ y: -3, backgroundColor: "rgba(255,255,255,0.22)" }}
    >
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-white/80">
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-1.5 truncate text-xl font-bold tabular-nums sm:text-2xl">
        {valueNode ??
          (count !== undefined ? <AnimatedNumber value={count} /> : value)}
      </p>
    </motion.div>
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
        <motion.circle
          cx="60"
          cy="60"
          fill="none"
          r={r}
          stroke="url(#ringGrad)"
          strokeDasharray={c}
          strokeLinecap="round"
          strokeWidth="10"
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - progress / 100) }}
          transition={{ duration: 1.4, ease: "easeOut", delay: 0.3 }}
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#5B9BEA" />
            <stop offset="100%" stopColor="#0F55AB" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-extrabold tabular-nums text-slate-900">
          <AnimatedNumber duration={1.2} value={days} />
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

function BadgeTile({ b, index }: { b: Badge; index: number }) {
  const Icon = b.unlocked ? b.icon : Lock;
  const [seen, setSeen] = useState(false);
  const base = index * 0.08 + 0.45;

  return (
    <motion.div
      className={`flex flex-col items-center rounded-2xl border p-3 text-center ${
        b.unlocked
          ? "border-slate-200 bg-white shadow-sm"
          : "border-dashed border-slate-300 bg-slate-50"
      }`}
      title={b.hint}
      initial={{ opacity: 0, scale: 0.6, y: 16 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true }}
      onViewportEnter={() => setSeen(true)}
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 16,
        delay: index * 0.08,
      }}
      whileHover={{ y: -4 }}
    >
      <span className="relative">
        <motion.span
          className={`relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-full ${
            b.unlocked
              ? `${b.color} text-white shadow-md`
              : "bg-slate-200 text-slate-400"
          }`}
          whileHover={
            b.unlocked ? { rotate: [0, -14, 10, 0], scale: 1.1 } : undefined
          }
          transition={{ duration: 0.5 }}
        >
          <Icon aria-hidden="true" className="h-5 w-5" />
          {b.unlocked && (
            <motion.span
              aria-hidden="true"
              className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent"
              initial={{ x: "-160%" }}
              animate={seen ? { x: "260%" } : undefined}
              style={{ skewX: -18 }}
              transition={{ duration: 0.9, delay: base, ease: "easeInOut" }}
            />
          )}
        </motion.span>
        {b.unlocked &&
          seen &&
          Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <motion.span
                aria-hidden="true"
                className="absolute left-1/2 top-1/2 -ml-[3px] -mt-[3px] h-1.5 w-1.5 rounded-full bg-[#F7C948]"
                key={i}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{
                  x: Math.cos(a) * 30,
                  y: Math.sin(a) * 30,
                  opacity: 0,
                  scale: 0.3,
                }}
                transition={{
                  duration: 0.7,
                  delay: base + 0.1,
                  ease: "easeOut",
                }}
              />
            );
          })}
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
    </motion.div>
  );
}

/* ── Page reveal helpers ───────────────────────────────────────────────── */

const rise = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: "easeOut" } },
};

function Stagger({
  children,
  className,
  lead = 0.1,
}: {
  children: ReactNode;
  className?: string;
  lead?: number;
}) {
  return (
    <motion.div
      animate="show"
      className={className}
      initial="hidden"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: 0.07, delayChildren: lead } },
      }}
    >
      {children}
    </motion.div>
  );
}

function Rise({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div className={className} variants={rise}>
      {children}
    </motion.div>
  );
}

// Word-by-word fade with an optional drop cap.
function WordReveal({
  text,
  delay = 0,
  className = "",
  dropCap = false,
}: {
  text: string;
  delay?: number;
  className?: string;
  dropCap?: boolean;
}) {
  const reduce = useReducedMotion();
  const words = text.split(" ");
  const first = words[0] ?? "";
  return (
    <p className={className}>
      {dropCap && first && (
        <span
          aria-hidden="true"
          className={`float-left mr-1.5 mt-0.5 text-4xl font-bold not-italic leading-[0.8] text-[#1260B8] ${SERIF}`}
        >
          {first[0]}
        </span>
      )}
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((w, i) => (
          <span key={i}>
            <motion.span
              className="inline-block"
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: delay + Math.min(i * 0.03, 1.2),
                duration: 0.3,
              }}
            >
              {dropCap && i === 0 ? w.slice(1) : w}
            </motion.span>{" "}
          </span>
        ))}
      </span>
    </p>
  );
}

/* ── The book ──────────────────────────────────────────────────────────── */

type Person = { name: string; photo?: string };

type Upcoming = { years: number; date: string; progress?: number };

type Spread =
  | { kind: "cover" }
  | { kind: "ms"; m: Milestone; no: number }
  | { kind: "here" }
  | {
      kind: "locked";
      no: number;
      years: number;
      date: string;
      progress?: number;
    };

type MsSpread = Extract<Spread, { kind: "ms" }>;

const keyOf = (s: Spread) =>
  s.kind === "ms"
    ? `ms-${String(s.m.id)}`
    : s.kind === "locked"
      ? `locked-${s.years}`
      : s.kind;

const FLIP_S = 1.0; // page flip duration (seconds)
const OPEN_S = 1.1; // cover opening duration (seconds)
const EASE_FLIP = [0.45, 0.05, 0.25, 1] as [number, number, number, number];

// One page per screen on small devices. No flash: uses matchMedia directly.
function useSingle() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 767px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
}

// Short, upbeat lines. Picked by chapter number so neighbours differ.
const QUOTES: Record<string, string[]> = {
  Anniversary: [
    "Another year, another reason to celebrate you.",
    "Loyalty like yours makes the whole team stronger.",
  ],
  "Position change": [
    "Big steps start with small, steady ones.",
    "Your growth lights the way for others.",
  ],
  Onboarding: [
    "Every great story starts with a first page.",
    "The best part of this journey is just beginning.",
  ],
  Regularization: [
    "You earned your seat at the table.",
    "Consistency turned into something to celebrate.",
  ],
  Evaluation: [
    "Good work deserves to be noticed.",
    "Progress, one honest step at a time.",
  ],
  Request: [
    "Every step is part of the story.",
    "Noted, filed, and part of your journey.",
  ],
  Milestone: [
    "A moment worth remembering.",
    "Small wins add up to big stories.",
  ],
};
const quoteFor = (label: string, no: number) => {
  const q = QUOTES[label] ?? QUOTES.Milestone;
  return q[no % q.length];
};

function Avatar({ person, size = 64 }: { person: Person; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [person.photo]);
  const initials =
    person.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  if (person.photo && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={person.name}
        className="rounded-full object-cover shadow-md ring-4 ring-white"
        src={person.photo}
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex items-center justify-center rounded-full bg-gradient-to-br from-[#2E73CF] to-[#041E3E] font-bold text-white shadow-md ring-4 ring-white"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {initials}
    </span>
  );
}

// One sheet of paper: grain, warm edges, and a curve gradient at the spine.
function Paper({
  side,
  children,
}: {
  side: "left" | "right" | "full";
  children: ReactNode;
}) {
  const round =
    side === "left"
      ? "rounded-l-xl"
      : side === "right"
        ? "rounded-r-xl"
        : "rounded-xl";
  return (
    <div className={`relative h-full w-full overflow-hidden ${round}`}>
      <div className="absolute inset-0 bg-[#f7faff] shadow-[inset_0_0_36px_rgba(11,42,91,0.07),inset_0_0_90px_rgba(201,160,70,0.10)]">
        {children}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-50"
          style={{ backgroundImage: GRAIN }}
        />
      </div>
      {side !== "full" && (
        <div
          className={`pointer-events-none absolute inset-y-0 w-14 from-black/15 to-transparent ${
            side === "left"
              ? "right-0 bg-gradient-to-l"
              : "left-0 bg-gradient-to-r"
          }`}
        />
      )}
    </div>
  );
}

// Hanging bookmark ribbon.
function Ribbon({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none h-16 w-6 bg-gradient-to-b from-[#5B9BEA] to-[#2E73CF] [clip-path:polygon(0_0,100%_0,100%_100%,50%_80%,0_100%)] ${className}`}
    />
  );
}

// Front of the closed book: leather, embossed logo, gold foil title.
// The logo and title shift slightly with the mouse for a bit of depth.
function CoverArt({
  person,
  full,
  wiggle,
}: {
  person: Person;
  full?: boolean;
  wiggle?: boolean;
}) {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 120, damping: 18 });
  const sy = useSpring(my, { stiffness: 120, damping: 18 });
  const logoX = useTransform(sx, [-0.5, 0.5], [-10, 10]);
  const logoY = useTransform(sy, [-0.5, 0.5], [-6, 6]);
  const titleX = useTransform(sx, [-0.5, 0.5], [6, -6]);
  const titleY = useTransform(sy, [-0.5, 0.5], [4, -4]);

  return (
    <motion.div
      className="relative h-full w-full"
      animate={
        wiggle
          ? { rotate: [0, -1.4, 1.4, -1, 0.6, 0], x: [0, -4, 4, -2, 1, 0] }
          : { rotate: 0, x: 0 }
      }
      transition={
        wiggle
          ? { duration: 0.9, repeat: Infinity, repeatDelay: 2.5 }
          : { duration: 0.3 }
      }
      onMouseLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
      }}
    >
      <div
        className={`relative flex h-full w-full flex-col items-center justify-between overflow-hidden bg-gradient-to-br from-[#0F55AB] via-[#0B2A5B] to-[#041E3E] px-8 py-10 text-center shadow-2xl ${
          full ? "rounded-2xl" : "rounded-r-2xl"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.14)_1px,transparent_1px)] [background-size:7px_7px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/50 via-white/10 to-transparent"
        />
        {/* Foil frame + stitching */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-xl border border-[#E9B949]/50 sm:inset-5"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-6 rounded-lg border border-dashed border-[#9CC4F5]/40 sm:inset-7"
        />
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent"
          initial={{ x: "-150%" }}
          animate={{ x: "450%" }}
          style={{ skewX: -12 }}
          transition={{
            duration: 2.4,
            repeat: Infinity,
            repeatDelay: 2.2,
            ease: "easeInOut",
          }}
        />
        <span />
        <div className="relative flex flex-col items-center gap-3">
          <motion.div style={{ x: logoX, y: logoY }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt="Infinitech Advertising Corporation"
              className="w-48 max-w-full"
              src="/infinitech-logo.png"
              style={{
                filter:
                  "brightness(0) invert(1) drop-shadow(0 1px 0 rgba(255,255,255,0.25)) drop-shadow(0 -1px 1px rgba(0,0,0,0.7))",
                opacity: 0.92,
              }}
            />
          </motion.div>
          <motion.h3
            className={`bg-gradient-to-b from-[#fff3c4] via-[#e9b949] to-[#9a6a12] bg-clip-text text-3xl font-bold text-transparent [filter:drop-shadow(0_1px_0_rgba(255,255,255,0.2))_drop-shadow(0_-1px_1px_rgba(0,0,0,0.6))] ${SERIF}`}
            style={{ x: titleX, y: titleY }}
          >
            My Milestones
          </motion.h3>
          {person.name && (
            <p className={`text-sm italic text-[#9CC4F5]/80 ${SERIF}`}>
              {person.name}
            </p>
          )}
        </div>
        <motion.p
          className="relative text-xs text-[#9CC4F5]/80"
          animate={wiggle ? { opacity: [0.5, 1, 0.5] } : { opacity: 0.8 }}
          transition={
            wiggle ? { duration: 1.4, repeat: Infinity } : { duration: 0.3 }
          }
        >
          Tap to open
        </motion.p>
      </div>
      <Ribbon className="absolute -bottom-6 right-12" />
    </motion.div>
  );
}

const SPARKS = [
  { x: "14%", y: "16%" },
  { x: "80%", y: "20%" },
  { x: "10%", y: "70%" },
  { x: "84%", y: "74%" },
  { x: "50%", y: "8%" },
  { x: "28%", y: "90%" },
];

function LeftPage({
  s,
  total,
  person,
  lead,
}: {
  s: Spread;
  total: number;
  person: Person;
  lead: number;
}) {
  if (s.kind === "cover") {
    return (
      <Stagger
        className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center"
        lead={lead}
      >
        <Rise>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt="Infinitech Advertising Corporation"
            className="w-44 max-w-full"
            src="/infinitech-logo.png"
          />
        </Rise>
        <Rise className="mt-3 flex flex-col items-center gap-2">
          <Avatar person={person} size={72} />
          <p className={`text-xs italic text-slate-500 ${SERIF}`}>
            This journey belongs to
          </p>
          <h3 className={`text-2xl font-bold text-[#041E3E] ${SERIF}`}>
            {person.name || "You"}
          </h3>
        </Rise>
        <Rise>
          <p className="mt-1 max-w-[240px] text-xs leading-5 text-slate-500">
            Every chapter here is something you earned. Congratulations on each
            step you have taken.
          </p>
        </Rise>
        <Rise>
          <p className="text-xs text-slate-400">
            {total} {total === 1 ? "chapter" : "chapters"}. Turn the page to
            start.
          </p>
        </Rise>
      </Stagger>
    );
  }

  if (s.kind === "here") {
    return (
      <Stagger
        className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
        lead={lead}
      >
        <Rise>
          <span className="relative flex h-24 w-24">
            <motion.span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#5B9BEA]"
              animate={{ scale: [1, 1.6], opacity: [0.45, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
            />
            <span className="relative inline-flex h-24 w-24 items-center justify-center rounded-full bg-[#1260B8] text-white shadow-lg ring-4 ring-white">
              <motion.span
                animate={{ y: [0, -5, 0], rotate: [0, -8, 0] }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              >
                <Flag aria-hidden="true" className="h-11 w-11" />
              </motion.span>
            </span>
          </span>
        </Rise>
        <Rise>
          <span className="rounded-full bg-[#1260B8] px-3 py-0.5 text-xs font-bold text-white shadow">
            You are here
          </span>
        </Rise>
        <Rise>
          <p className={`text-sm text-slate-500 ${SERIF}`}>
            {shortDate(toYMD(startOfToday()))}
          </p>
        </Rise>
      </Stagger>
    );
  }

  if (s.kind === "locked") {
    return (
      <div className="relative flex h-full flex-col items-center justify-center overflow-hidden p-6 text-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-5 rounded-xl border-2 border-dashed border-slate-300"
        />
        <Stagger
          className="relative flex flex-col items-center gap-3"
          lead={lead}
        >
          <Rise>
            <span className="relative flex h-24 w-24 items-center justify-center rounded-3xl bg-slate-200 text-slate-400 ring-8 ring-white/70">
              <Award
                aria-hidden="true"
                className="h-12 w-12 opacity-40 blur-[1.5px]"
              />
              <Lock
                aria-hidden="true"
                className="absolute h-7 w-7 text-slate-500"
              />
            </span>
          </Rise>
          <Rise>
            <span className="rounded-full bg-slate-200 px-3 py-0.5 text-xs font-semibold text-slate-500">
              Chapter {s.no} · Locked
            </span>
          </Rise>
          <Rise>
            <p className={`text-lg font-semibold text-slate-600 ${SERIF}`}>
              {fmtDate(s.date)}
            </p>
          </Rise>
          <Rise>
            <p className="text-xs text-slate-500">{relativeTime(s.date)}</p>
          </Rise>
          <Rise>
            <p
              className={`mt-1 max-w-[230px] text-sm italic leading-6 text-slate-500 ${SERIF}`}
            >
              “This page is still blank. Keep going and it will fill in.”
            </p>
          </Rise>
        </Stagger>
      </div>
    );
  }

  const { tone, label } = toneFor(s.m.particulars);
  const Icon = tone.icon;
  return (
    <div className="relative h-full overflow-hidden">
      {/* Chapter mood: tint + faint dot grid */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${tone.tint}`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(11,42,91,0.09)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:radial-gradient(ellipse_at_center,transparent_35%,black_100%)]"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 left-1/2 w-28 -translate-x-1/2 opacity-[0.14]"
        src="/infinitech-logo.png"
      />
      {SPARKS.map((p, i) => (
        <motion.span
          aria-hidden="true"
          className={`absolute ${i % 2 ? "text-[#F7C948]" : "text-[#5B9BEA]"}`}
          key={i}
          style={{ left: p.x, top: p.y }}
          animate={{
            y: [0, -10, 0],
            opacity: [0.2, 1, 0.2],
            scale: [0.8, 1.25, 0.8],
            rotate: [0, 20, 0],
          }}
          transition={{
            duration: 2.4 + (i % 3) * 0.6,
            repeat: Infinity,
            delay: i * 0.3,
            ease: "easeInOut",
          }}
        >
          <Sparkles className="h-4 w-4" />
        </motion.span>
      ))}

      {person.name && (
        <div className="absolute left-4 top-4 flex items-center gap-2 text-[11px] text-slate-500">
          <Avatar person={person} size={26} />
          <span className="max-w-[120px] truncate">{person.name}</span>
        </div>
      )}

      <Stagger
        className="relative flex h-full flex-col items-center justify-center gap-3 p-6 text-center"
        lead={lead}
      >
        <Rise>
          <span
            className={`flex h-24 w-24 items-center justify-center rounded-3xl shadow-lg ring-8 ring-white/70 ${tone.node}`}
          >
            <Icon aria-hidden="true" className="h-12 w-12" />
          </span>
        </Rise>
        <Rise>
          <span
            className={`rounded-full px-3 py-0.5 text-xs font-semibold ${tone.chip}`}
          >
            {label}
          </span>
        </Rise>
        <Rise>
          <p className={`text-lg font-semibold text-slate-800 ${SERIF}`}>
            {fmtDate(s.m.date)}
          </p>
        </Rise>
        <Rise>
          <p className="text-xs text-slate-500">{relativeTime(s.m.date)}</p>
        </Rise>
        <Rise>
          <p
            className={`mt-1 max-w-[230px] text-sm italic leading-6 text-slate-600 ${SERIF}`}
          >
            “{quoteFor(label, s.no)}”
          </p>
        </Rise>
      </Stagger>
    </div>
  );
}

// Contents page: searchable, shows every chapter.
function Contents({
  spreads,
  onJump,
  lead,
}: {
  spreads: Spread[];
  onJump: (i: number) => void;
  lead: number;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return spreads
      .filter((sp): sp is MsSpread => sp.kind === "ms")
      .filter(
        (sp) =>
          !t ||
          sp.m.particulars.toLowerCase().includes(t) ||
          shortDate(sp.m.date).toLowerCase().includes(t) ||
          toneFor(sp.m.particulars).label.toLowerCase().includes(t),
      );
  }, [spreads, q]);

  return (
    <Stagger className="flex h-full flex-col p-6 sm:p-8" lead={lead}>
      <Rise className="flex items-baseline justify-between">
        <h4 className={`text-lg font-bold text-[#041E3E] ${SERIF}`}>
          Contents
        </h4>
        <span className="text-[11px] text-slate-400">
          {list.length} {list.length === 1 ? "chapter" : "chapters"}
        </span>
      </Rise>
      <Rise>
        <label className="relative mt-3 block">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          />
          <input
            aria-label="Search chapters"
            className="w-full rounded-lg border border-slate-200 bg-white/80 py-1.5 pl-8 pr-2 text-base text-slate-800 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA] sm:text-sm"
            placeholder="Search chapters"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
      </Rise>
      <Rise className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
        {list.length === 0 && (
          <p className="px-2 py-4 text-sm text-slate-400">
            No chapters match “{q}”.
          </p>
        )}
        {list.map((sp) => {
          const t = toneFor(sp.m.particulars).tone;
          return (
            <button
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[#5B9BEA]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA]"
              key={String(sp.m.id)}
              type="button"
              onClick={() => onJump(sp.no)}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${t.node}`}
              />
              <span className={`w-6 shrink-0 text-xs text-slate-400 ${SERIF}`}>
                {sp.no}.
              </span>
              <span className="line-clamp-1 flex-1 font-medium text-slate-800">
                {sp.m.particulars}
              </span>
              <span className="shrink-0 text-[10px] text-slate-400">
                {shortDate(sp.m.date)}
              </span>
            </button>
          );
        })}
      </Rise>
    </Stagger>
  );
}

function RightPage({
  s,
  spreads,
  latestId,
  nextText,
  hired,
  person,
  onJump,
  lead,
}: {
  s: Spread;
  spreads: Spread[];
  latestId?: string;
  nextText?: string;
  hired: string;
  person: Person;
  onJump: (i: number) => void;
  lead: number;
}) {
  if (s.kind === "cover") {
    return <Contents lead={lead} spreads={spreads} onJump={onJump} />;
  }

  if (s.kind === "here") {
    const first = person.name.split(/\s+/)[0];
    const hasLocked = spreads.some((x) => x.kind === "locked");
    return (
      <Stagger
        className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center"
        lead={lead}
      >
        <Rise>
          <Target aria-hidden="true" className="h-8 w-8 text-[#1260B8]" />
        </Rise>
        <Rise>
          <h4 className={`text-xl font-bold text-[#041E3E] ${SERIF}`}>
            {first ? `Your story continues, ${first}!` : "The story continues"}
          </h4>
        </Rise>
        <Rise>
          <p className="max-w-xs text-sm leading-6 text-slate-600">
            {nextText ?? "New chapters are added as they happen."}
          </p>
        </Rise>
        {hasLocked && (
          <Rise>
            <p className="mt-2 text-xs text-slate-400">
              Turn the page to peek at what is coming.
            </p>
          </Rise>
        )}
      </Stagger>
    );
  }

  if (s.kind === "locked") {
    return (
      <div className="relative h-full p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-5 rounded-xl border-2 border-dashed border-slate-300"
        />
        <Stagger
          className="relative flex h-full flex-col items-center justify-center gap-3 text-center"
          lead={lead}
        >
          <Rise>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
              <Lock aria-hidden="true" className="h-3 w-3" />
              Coming up
            </span>
          </Rise>
          <Rise>
            <h4
              className={`text-xl font-bold leading-snug text-slate-700 ${SERIF}`}
            >
              {s.years} {s.years === 1 ? "year" : "years"} work anniversary
            </h4>
          </Rise>
          <Rise>
            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
              <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
              {fmtDate(s.date)} · {relativeTime(s.date)}
            </p>
          </Rise>
          {typeof s.progress === "number" && (
            <Rise className="w-full max-w-[220px]">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#5B9BEA] to-[#0F55AB]"
                  initial={{ width: 0 }}
                  animate={{ width: `${s.progress}%` }}
                  transition={{ duration: 1, delay: lead + 0.4 }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {s.progress}% of the way there
              </p>
            </Rise>
          )}
          <Rise className="w-full max-w-[220px] space-y-2 blur-[2px]">
            <div className="h-3 rounded bg-slate-200" />
            <div className="h-3 w-5/6 rounded bg-slate-200" />
            <div className="h-3 w-2/3 rounded bg-slate-200" />
          </Rise>
          <Rise>
            <p className="text-xs text-slate-400">
              This chapter opens on its date.
            </p>
          </Rise>
        </Stagger>
      </div>
    );
  }

  const { tone } = toneFor(s.m.particulars);
  const story = storyFor(s.m);
  const nextSp = spreads[s.no + 1];
  const dayN = hired ? daysBetween(hired, s.m.date) : -1;

  // Timeline strip: a window of up to 9 chapters around this one.
  const msList = spreads.filter((sp): sp is MsSpread => sp.kind === "ms");
  const from = Math.max(0, Math.min(s.no - 1 - 4, msList.length - 9));
  const win = msList.slice(from, from + 9);

  return (
    <div className="relative h-full">
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1 ${tone.bar}`}
      />
      {/* "Achieved" stamp: slams down with a rough, inky edge */}
      <motion.span
        aria-hidden="true"
        className={`absolute right-5 top-5 z-10 rounded-md border-2 border-dashed border-current px-2 py-0.5 text-[10px] font-bold ${tone.chip}`}
        initial={{ scale: 1.9, opacity: 0, rotate: -26 }}
        animate={{ scale: 1, opacity: 0.8, rotate: -12 }}
        style={{ filter: "url(#stamp-rough)" }}
        transition={{
          type: "spring",
          stiffness: 420,
          damping: 14,
          delay: lead + 0.55,
        }}
      >
        Achieved
      </motion.span>

      <Stagger className="flex h-full flex-col p-6 sm:p-8" lead={lead}>
        <Rise className="flex flex-wrap items-center gap-1.5 pr-20">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone.chip}`}
          >
            Chapter {s.no}
          </span>
          {String(s.m.id) === latestId && (
            <span className="rounded-full bg-[#1260B8] px-2.5 py-0.5 text-[11px] font-semibold text-white">
              Latest
            </span>
          )}
          {isManual(s.m) && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              Added by HR
            </span>
          )}
        </Rise>

        <Rise>
          <h4
            className={`mt-3 line-clamp-2 text-xl font-bold leading-snug text-[#041E3E] sm:text-2xl ${SERIF}`}
          >
            {s.m.particulars}
          </h4>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
            {fmtDate(s.m.date)}
          </p>
        </Rise>

        <Rise className="mt-3 min-h-0 flex-1 space-y-2.5 overflow-hidden">
          <div className="rounded-xl bg-white/70 p-3.5 ring-1 ring-[#5B9BEA]/30">
            <p
              className={`flex items-center gap-1.5 text-sm font-bold text-[#041E3E] ${SERIF}`}
            >
              <Sparkles aria-hidden="true" className="h-4 w-4 text-[#F7C948]" />
              {story.headline}
            </p>
            <WordReveal
              className={`mt-1 text-sm italic leading-6 text-slate-700 ${SERIF}`}
              delay={lead + 0.5}
              dropCap
              text={story.message}
            />
          </div>

          {s.m.notes ? (
            <div className="border-l-4 border-[#2E73CF] pl-3">
              <p className="text-[11px] font-semibold text-slate-400">
                Details
              </p>
              <p
                className={`mt-0.5 line-clamp-3 whitespace-pre-line text-sm leading-6 text-slate-700 ${SERIF}`}
              >
                {s.m.notes}
              </p>
            </div>
          ) : null}

          {dayN >= 0 && (
            <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl bg-white/70 py-2 ring-1 ring-slate-200">
              <div className="px-3">
                <p className="text-[10px] text-slate-400">
                  Day of your journey
                </p>
                <p
                  className={`text-base font-bold tabular-nums text-[#041E3E] ${SERIF}`}
                >
                  {(dayN + 1).toLocaleString()}
                </p>
              </div>
              <div className="px-3">
                <p className="text-[10px] text-slate-400">With us for</p>
                <p className={`text-base font-bold text-[#041E3E] ${SERIF}`}>
                  {spanText(hired, s.m.date)}
                </p>
              </div>
            </div>
          )}
        </Rise>

        {/* Timeline strip */}
        <Rise className="mt-3 flex items-center justify-center">
          <div className="relative flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="absolute inset-x-1 top-1/2 h-px -translate-y-1/2 bg-[#0B2A5B]/15"
            />
            {win.map((w) => {
              const t = toneFor(w.m.particulars).tone;
              const on = w.no === s.no;
              return (
                <button
                  aria-label={`Chapter ${w.no}: ${w.m.particulars}`}
                  className={`relative rounded-full transition ${t.node} ${
                    on
                      ? "h-4 w-4 ring-2 ring-[#5B9BEA] ring-offset-2 ring-offset-[#f7faff]"
                      : "h-2.5 w-2.5 opacity-70 hover:opacity-100"
                  }`}
                  key={String(w.m.id)}
                  title={w.m.particulars}
                  type="button"
                  onClick={() => onJump(w.no)}
                />
              );
            })}
          </div>
        </Rise>

        <Rise className="mt-3 flex items-center justify-between gap-3 border-t border-[#0B2A5B]/10 pt-2 text-xs text-slate-500">
          <span className="line-clamp-1">
            Up next:{" "}
            {nextSp?.kind === "ms" ? nextSp.m.particulars : "You are here"}
          </span>
          <span className={`shrink-0 text-slate-400 ${SERIF}`}>{s.no}</span>
        </Rise>
      </Stagger>
    </div>
  );
}

/* ── Confetti (a different burst for each kind of chapter) ─────────────── */

const PAPER_BLUE = [
  "#5B9BEA",
  "#1260B8",
  "#0B2A5B",
  "#2E73CF",
  "#9CC4F5",
  "#F7C948",
];
const PAPER_GOLD = [
  "#F7C948",
  "#FFD76A",
  "#E6A700",
  "#FFF1B8",
  "#C98B00",
  "#FFFFFF",
];
const ICON_BLUES = ["#5B9BEA", "#1260B8", "#2E73CF", "#9CC4F5"];
const ICON_WARM = ["#F7C948", "#E6A700", "#5B9BEA", "#FFD76A"];
const BALLOON_COLORS = ["#F7C948", "#5B9BEA", "#E6A700", "#2E73CF", "#FFD76A"];

function PaperBits({ palette, count }: { palette: string[]; count: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = Math.random() * Math.PI * 2;
        const d = 90 + Math.random() * 170;
        return {
          dx: Math.cos(a) * d,
          dy: Math.sin(a) * d - 50,
          r: Math.random() * 600 - 300,
          c: palette[i % palette.length],
          w: 6 + Math.random() * 6,
          h: 8 + Math.random() * 9,
          delay: Math.random() * 0.1,
          round: i % 3 === 0,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <>
      {bits.map((b, i) => (
        <motion.span
          className="absolute block"
          key={i}
          style={{
            width: b.w,
            height: b.h,
            backgroundColor: b.c,
            borderRadius: b.round ? 9999 : 2,
          }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{
            x: [0, b.dx * 0.8, b.dx],
            y: [0, b.dy, b.dy + 130],
            opacity: [1, 1, 0],
            rotate: [0, b.r / 2, b.r],
          }}
          transition={{ duration: 1.4, ease: "easeOut", delay: b.delay }}
        />
      ))}
    </>
  );
}

function IconBurst({
  Icon,
  colors,
  count,
  mode,
}: {
  Icon: LucideIcon;
  colors: string[];
  count: number;
  mode: "rise" | "burst";
}) {
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = Math.random() * Math.PI * 2;
        const d = 70 + Math.random() * 150;
        return {
          dx: mode === "rise" ? (Math.random() - 0.5) * 260 : Math.cos(a) * d,
          dy:
            mode === "rise"
              ? -(140 + Math.random() * 180)
              : Math.sin(a) * d - 30,
          c: colors[i % colors.length],
          s: 14 + Math.random() * 12,
          delay: Math.random() * 0.25,
          rot: (Math.random() - 0.5) * 80,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <>
      {items.map((b, i) => (
        <motion.span
          className="absolute block"
          key={i}
          style={{ color: b.c }}
          initial={{
            x: 0,
            y: mode === "rise" ? 40 : 0,
            opacity: 0,
            scale: 0.3,
          }}
          animate={{
            x: b.dx,
            y: mode === "rise" ? b.dy : [0, b.dy, b.dy + 60],
            opacity: [0, 1, 1, 0],
            scale: [0.3, 1, 1, 0.9],
            rotate: b.rot,
          }}
          transition={{ duration: 1.8, ease: "easeOut", delay: b.delay }}
        >
          <Icon
            fill={Icon === Star ? "currentColor" : "none"}
            style={{ width: b.s, height: b.s }}
          />
        </motion.span>
      ))}
    </>
  );
}

function Balloons({ count }: { count: number }) {
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (i - (count - 1) / 2) * 46 + (Math.random() - 0.5) * 20,
        sway: 10 + Math.random() * 14,
        delay: Math.random() * 0.4,
        c: BALLOON_COLORS[i % BALLOON_COLORS.length],
      })),
    [count],
  );
  return (
    <>
      {items.map((b, i) => (
        <motion.div
          className="absolute"
          key={i}
          style={{ left: b.x }}
          initial={{ y: 140, opacity: 0 }}
          animate={{
            y: -400,
            x: [0, b.sway, -b.sway, 0],
            opacity: [0, 1, 1, 0],
          }}
          transition={{ duration: 2.8, delay: b.delay, ease: "easeOut" }}
        >
          <div
            className="h-10 w-8 shadow-inner [border-radius:50%_50%_50%_50%/60%_60%_40%_40%]"
            style={{ background: b.c }}
          />
          <div className="mx-auto h-8 w-px bg-slate-400/60" />
        </motion.div>
      ))}
    </>
  );
}

function Confetti({
  x,
  kind,
  lite,
}: {
  x: string;
  kind: string;
  lite: boolean;
}) {
  const n = lite ? 18 : 36;
  let body: ReactNode;
  switch (kind) {
    case "Anniversary":
      body = (
        <>
          <PaperBits count={n} palette={PAPER_GOLD} />
          <Balloons count={lite ? 3 : 5} />
        </>
      );
      break;
    case "Position change":
      body = (
        <>
          <IconBurst
            Icon={ArrowUp}
            colors={ICON_BLUES}
            count={lite ? 8 : 14}
            mode="rise"
          />
          <PaperBits count={Math.round(n / 2)} palette={PAPER_BLUE} />
        </>
      );
      break;
    case "Onboarding":
      body = (
        <>
          <IconBurst
            Icon={Sparkles}
            colors={ICON_WARM}
            count={lite ? 10 : 18}
            mode="burst"
          />
          <PaperBits count={Math.round(n / 2)} palette={PAPER_BLUE} />
        </>
      );
      break;
    case "Evaluation":
      body = (
        <>
          <IconBurst
            Icon={Star}
            colors={ICON_WARM}
            count={lite ? 8 : 14}
            mode="burst"
          />
          <PaperBits count={Math.round(n / 2)} palette={PAPER_BLUE} />
        </>
      );
      break;
    default:
      body = <PaperBits count={n} palette={PAPER_BLUE} />;
  }
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-20"
      style={{ left: x, top: "50%" }}
    >
      {body}
    </div>
  );
}

/* ── Page turning ──────────────────────────────────────────────────────── */

const faceStyle = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
} as const;

const pageVariants = {
  enter: (d: 1 | -1) => ({ opacity: 0, rotateY: d * 60 }),
  center: { opacity: 1, rotateY: 0 },
  exit: (d: 1 | -1) => ({ opacity: 0, rotateY: d * -60 }),
};

// The turning page. Rotation (owned by the Book) drives every effect: the
// shade on each face, a moving sheen, a slight bend, and the shadow cast on
// the pages below. Because the Book owns `rot`, the same leaf can be driven
// by a timed animation or by the user's finger.
function FlipLeaf({
  dir,
  rot,
  front,
  back,
  lite,
  interactive,
  onClick,
  label,
}: {
  dir: 1 | -1;
  rot: MotionValue<number>;
  front: ReactNode;
  back: ReactNode;
  lite?: boolean;
  interactive?: boolean;
  onClick?: () => void;
  label?: string;
}) {
  const p = useTransform(rot, (v) => Math.abs(v) / 180);
  const frontShade = useTransform(p, (v) => (v < 0.5 ? v : 0));
  const backShade = useTransform(p, (v) => (v > 0.5 ? 1 - v : 0.5));
  const sheen = useTransform(p, (v) => Math.sin(v * Math.PI) * 0.3);
  const revealed = useTransform(p, (v) => (1 - v) * 0.4);
  const landing = useTransform(p, (v) => v * 0.35);
  const skew = useTransform(p, (v) =>
    lite ? 0 : Math.sin(v * Math.PI) * 2.5 * -dir,
  );

  const clickable = Boolean(onClick) && Boolean(interactive);

  return (
    <>
      {/* Shadow cast on the two pages under the leaf */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-1/2 rounded-r-xl bg-gradient-to-r from-black/70 to-transparent"
        style={{ opacity: dir === 1 ? revealed : landing }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-l-xl bg-gradient-to-l from-black/70 to-transparent"
        style={{ opacity: dir === 1 ? landing : revealed }}
      />

      <motion.div
        aria-label={clickable ? label : undefined}
        className={`absolute inset-y-0 w-1/2 ${
          dir === 1 ? "left-1/2" : "left-0"
        } ${clickable ? "cursor-pointer" : ""}`}
        role={clickable ? "button" : undefined}
        style={{
          rotateY: rot,
          skewY: skew,
          transformStyle: "preserve-3d",
          transformOrigin: dir === 1 ? "left center" : "right center",
          willChange: "transform",
        }}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? onClick : undefined}
        onKeyDown={
          clickable
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onClick?.();
                }
              }
            : undefined
        }
      >
        <div className="absolute inset-0" style={faceStyle}>
          {front}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[#041E3E]"
            style={{ opacity: frontShade }}
          />
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/0 via-white to-white/0"
            style={{ opacity: sheen }}
          />
        </div>
        <div
          className="absolute inset-0"
          style={{ ...faceStyle, transform: "rotateY(180deg)" }}
        >
          {back}
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[#041E3E]"
            style={{ opacity: backShade }}
          />
        </div>
      </motion.div>
    </>
  );
}

// Edge strip and corner that start a page drag. The corner also shows a small
// curl that grows on hover, as a hint that the page can be turned.
const CURL =
  "linear-gradient(135deg,#ffffff 0%,#e3ecf8 48%,#b9c9e2 50%,rgba(11,42,91,0.22) 50%,rgba(11,42,91,0.08) 100%)";

function DragHandle({
  side,
  kind,
  disabled,
  onDown,
  onMove,
  onUp,
}: {
  side: "left" | "right";
  kind: "edge" | "corner";
  disabled?: boolean;
  onDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const right = side === "right";
  const pos =
    kind === "edge"
      ? `inset-y-0 w-5 ${right ? "right-0" : "left-0"}`
      : `bottom-0 h-16 w-16 ${right ? "right-0" : "left-0"}`;
  return (
    <div
      aria-hidden="true"
      className={`group absolute z-10 touch-none ${pos} ${
        disabled ? "pointer-events-none" : "cursor-grab active:cursor-grabbing"
      }`}
      onPointerCancel={onUp}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
    >
      {kind === "corner" && (
        <span
          className={`pointer-events-none absolute bottom-0 h-6 w-6 transition-all duration-300 ease-out group-hover:h-14 group-hover:w-14 ${
            right ? "right-0" : "left-0 [transform:scaleX(-1)]"
          }`}
          style={{
            background: CURL,
            filter: "drop-shadow(-2px -2px 3px rgba(0,0,0,0.18))",
          }}
        />
      )}
    </div>
  );
}

/* ── Progress track ────────────────────────────────────────────────────── */

function ProgressTrack({
  spreads,
  cur,
  onJump,
}: {
  spreads: Spread[];
  cur: number;
  onJump: (i: number) => void;
}) {
  const last = spreads.length - 1;
  const dense = spreads.length > 30;
  return (
    <div className="mx-auto mt-5 w-full max-w-xl px-2">
      <div className="relative h-6">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-slate-300/70" />
        <motion.div
          className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-[#5B9BEA] to-[#0F55AB]"
          initial={false}
          animate={{ width: `${(cur / last) * 100}%` }}
          transition={{ duration: 0.6, ease: EASE_FLIP }}
        />
        {spreads.map((sp, i) => {
          const passed = i <= cur;
          const on = i === cur;
          const size = on ? "h-4 w-4" : dense ? "h-1.5 w-1.5" : "h-2.5 w-2.5";
          let color: string;
          let title: string;
          if (sp.kind === "ms") {
            color = passed
              ? toneFor(sp.m.particulars).tone.node
              : "bg-white ring-1 ring-slate-300";
            title = `Chapter ${sp.no}: ${sp.m.particulars}`;
          } else if (sp.kind === "locked") {
            color = "border border-dashed border-slate-400 bg-[#eaf2fc]";
            title = `Coming up: ${sp.years} ${sp.years === 1 ? "year" : "years"} work anniversary`;
          } else if (sp.kind === "here") {
            color = "bg-[#F7C948] ring-1 ring-[#E6A700]";
            title = "You are here";
          } else {
            color = passed ? "bg-[#0B2A5B]" : "bg-white ring-1 ring-slate-300";
            title = "Cover and contents";
          }
          return (
            <button
              aria-current={on ? "step" : undefined}
              aria-label={title}
              className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA] ${size} ${color} ${
                on
                  ? "ring-2 ring-[#5B9BEA] ring-offset-2 ring-offset-[#eaf2fc]"
                  : ""
              }`}
              key={keyOf(sp)}
              style={{ left: `${(i / last) * 100}%` }}
              title={title}
              type="button"
              onClick={() => onJump(i)}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ── Share card (drawn on a canvas, so no extra package is needed) ─────── */

const CARD_EMOJI: Record<string, string> = {
  Anniversary: "🏅",
  "Position change": "📈",
  Onboarding: "🚀",
  Regularization: "✅",
  Evaluation: "📋",
  Request: "✨",
  Milestone: "🚩",
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const cut = lines.slice(0, maxLines);
  cut[maxLines - 1] = `${cut[maxLines - 1]}…`;
  return cut;
}

async function renderCardPng({
  m,
  no,
  person,
  label,
  headline,
}: {
  m: Milestone;
  no: number;
  person: Person;
  label: string;
  headline: string;
}): Promise<Blob | null> {
  const W = 1440;
  const H = 810;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const serif = `${lora.style.fontFamily}, Georgia, serif`;
  try {
    await Promise.all([
      document.fonts.load(`700 68px ${serif}`),
      document.fonts.load(`italic 400 36px ${serif}`),
    ]);
  } catch {
    /* fall back to the system serif */
  }
  const [logo, photo] = await Promise.all([
    loadImage("/infinitech-logo.png"),
    person.photo ? loadImage(person.photo) : Promise.resolve(null),
  ]);

  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#041E3E");
  bg.addColorStop(0.5, "#0B2A5B");
  bg.addColorStop(1, "#1260B8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  for (let y = 8; y < H; y += 16)
    for (let x = 8; x < W; x += 16) ctx.fillRect(x, y, 2, 2);

  // Icon tile
  rr(100, 215, 280, 280, 64);
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "150px sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillText(CARD_EMOJI[label] ?? "🚩", 240, 360);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Chapter chip
  const chip = `Chapter ${no} · ${label}`;
  ctx.font = "600 28px system-ui, sans-serif";
  const cw = ctx.measureText(chip).width + 56;
  rr(440, 100, cw, 56, 28);
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(chip, 468, 138);

  // Title, date, headline
  ctx.font = `700 68px ${serif}`;
  ctx.fillStyle = "#fff";
  const lines = wrapLines(ctx, m.particulars, W - 440 - 100, 3);
  lines.forEach((l, i) => ctx.fillText(l, 440, 250 + i * 82));
  const afterTitle = 250 + (lines.length - 1) * 82;
  ctx.font = "32px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText(fmtDate(m.date), 440, afterTitle + 64);
  ctx.font = `italic 36px ${serif}`;
  ctx.fillStyle = "#9CC4F5";
  ctx.fillText(headline, 440, afterTitle + 130);

  // Footer: avatar + name
  const cx = 480;
  const cy = 700;
  const r = 40;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (photo) {
    const k = Math.max((r * 2) / photo.width, (r * 2) / photo.height);
    const w = photo.width * k;
    const h = photo.height * k;
    ctx.drawImage(photo, cx - w / 2, cy - h / 2, w, h);
  } else {
    ctx.fillStyle = "#2E73CF";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#fff";
    ctx.font = "700 34px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const initials =
      person.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((x) => x[0]?.toUpperCase())
        .join("") || "?";
    ctx.fillText(initials, cx, cy + 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  if (person.name) {
    ctx.font = `700 38px ${serif}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(person.name, cx + r + 24, cy + 2);
  }
  ctx.font = "24px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillText("My Milestones", cx + r + 24, cy + 38);

  // White logo, bottom right
  if (logo) {
    const lw = 260;
    const lh = (logo.height / logo.width) * lw;
    const off = document.createElement("canvas");
    off.width = lw;
    off.height = lh;
    const octx = off.getContext("2d");
    if (octx) {
      octx.drawImage(logo, 0, 0, lw, lh);
      octx.globalCompositeOperation = "source-in";
      octx.fillStyle = "#fff";
      octx.fillRect(0, 0, lw, lh);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(off, W - 100 - lw, cy - lh / 2);
      ctx.globalAlpha = 1;
    }
  }

  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
}

/* ── Book ──────────────────────────────────────────────────────────────── */

const UTIL =
  "rounded-full p-2 text-slate-600 ring-1 ring-slate-300 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA] disabled:opacity-40";

function Book({
  items,
  upcoming,
  latestId,
  nextText,
  hired,
  person,
  storageKey,
}: {
  items: Milestone[]; // oldest first
  upcoming: Upcoming[];
  latestId?: string;
  nextText?: string;
  hired: string;
  person: Person;
  storageKey: string;
}) {
  const reduce = useReducedMotion();
  const single = useSingle();
  const lite = useMemo(
    () =>
      typeof navigator !== "undefined" &&
      (navigator.hardwareConcurrency ?? 8) <= 4,
    [],
  );

  const spreads = useMemo<Spread[]>(
    () => [
      { kind: "cover" },
      ...items.map((m, i) => ({ kind: "ms" as const, m, no: i + 1 })),
      { kind: "here" },
      ...upcoming.map((u, i) => ({
        kind: "locked" as const,
        no: items.length + i + 1,
        ...u,
      })),
    ],
    [items, upcoming],
  );
  const last = spreads.length - 1;
  const hereIdx = items.length + 1;

  const [opened, setOpened] = useState(false);
  const [opening, setOpening] = useState(false);
  const [idx, setIdx] = useState(0);
  const [side, setSide] = useState<0 | 1>(0); // single-page mode only
  const [flip, setFlip] = useState<{ to: number; dir: 1 | -1 } | null>(null);
  const [pageDir, setPageDir] = useState<1 | -1>(1);
  const [dragging, setDragging] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [idle, setIdle] = useState(false);
  const [saving, setSaving] = useState(false);

  const rot = useMotionValue(0);
  const animRef = useRef<ReturnType<typeof animate> | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const resumeRef = useRef<number | null>(null);
  const dragRef = useRef<{
    dir: 1 | -1;
    to: number;
    startX: number;
    width: number;
    moved: boolean;
  } | null>(null);

  const sound = useSound(soundOn);
  const cur = Math.min(idx, last);

  useEffect(() => () => animRef.current?.stop(), []);

  // Wiggle the closed book if nobody touches it for a few seconds.
  useEffect(() => {
    if (opened) {
      setIdle(false);
      return;
    }
    const t = setTimeout(() => setIdle(true), 5000);
    return () => clearTimeout(t);
  }, [opened]);

  // Confetti when the book opens, and each time a chapter opens.
  const [burst, setBurst] = useState({ n: 0, x: "25%", kind: "open" });
  useEffect(() => {
    if (!reduce && opened) {
      setBurst((b) => ({ n: b.n + 1, x: "50%", kind: "open" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  useEffect(() => {
    if (!opened) return;
    const s = spreads[cur];
    if (s?.kind !== "ms") return;
    const label = toneFor(s.m.particulars).label;
    if (!reduce) {
      setBurst((b) => ({
        n: b.n + 1,
        x: single ? "50%" : "25%",
        kind: label,
      }));
    }
    if (["Anniversary", "Position change", "Regularization"].includes(label)) {
      sound.ding();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  // Remember the last page (by chapter id, so new chapters don't shift it).
  useEffect(() => {
    if (!opened) return;
    try {
      localStorage.setItem(storageKey, keyOf(spreads[cur]));
    } catch {
      /* storage unavailable */
    }
  }, [cur, opened, spreads, storageKey]);

  const runFlip = useCallback(
    (to: number, dir: 1 | -1) => {
      rot.set(0);
      setFlip({ to, dir });
      sound.swish();
      animRef.current = animate(rot, dir === 1 ? -180 : 180, {
        duration: FLIP_S,
        ease: EASE_FLIP,
        onComplete: () => {
          setIdx(to);
          setFlip(null);
        },
      });
    },
    [rot, sound],
  );

  const goTo = useCallback(
    (to: number) => {
      if (!opened || opening || flip || to === cur || to < 0 || to > last)
        return;
      const dir: 1 | -1 = to > cur ? 1 : -1;
      if (reduce || single) {
        setPageDir(dir);
        setIdx(to);
        setSide(0);
        return;
      }
      runFlip(to, dir);
    },
    [opened, opening, flip, cur, last, reduce, single, runFlip],
  );

  const openBook = useCallback(() => {
    if (opened || opening) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const i = spreads.findIndex((s) => keyOf(s) === saved);
        if (i > 0) resumeRef.current = i;
      }
    } catch {
      /* storage unavailable */
    }
    sound.swish();
    if (reduce || single) {
      setOpened(true);
      return;
    }
    rot.set(0);
    setOpening(true);
    animRef.current = animate(rot, -180, {
      duration: OPEN_S,
      ease: EASE_FLIP,
      onComplete: () => {
        setOpened(true);
        setOpening(false);
      },
    });
  }, [opened, opening, reduce, single, rot, sound, spreads, storageKey]);

  // After opening, flip on to wherever the reader left off.
  useEffect(() => {
    if (!opened) return;
    const target = resumeRef.current;
    if (target == null) return;
    const id = setTimeout(() => {
      resumeRef.current = null;
      goTo(target);
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!opened) {
        if (dir === 1) openBook();
        return;
      }
      if (!single) {
        goTo(cur + dir);
        return;
      }
      setPageDir(dir);
      if (dir === 1) {
        if (side === 0) setSide(1);
        else if (cur < last) {
          setIdx(cur + 1);
          setSide(0);
        }
      } else if (side === 1) setSide(0);
      else if (cur > 0) {
        setIdx(cur - 1);
        setSide(1);
      }
    },
    [opened, openBook, single, goTo, cur, last, side],
  );

  // ── Drag to flip (desktop) ──
  const beginDrag = (e: ReactPointerEvent<HTMLDivElement>, dir: 1 | -1) => {
    if (!opened || opening || flip) return;
    const to = cur + dir;
    if (to < 0 || to > last || !stageRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      dir,
      to,
      startX: e.clientX,
      width: stageRef.current.getBoundingClientRect().width / 2,
      moved: false,
    };
  };

  const moveDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) * -d.dir; // positive = turning the page
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      animRef.current?.stop();
      rot.set(0);
      setDragging(true);
      setFlip({ to: d.to, dir: d.dir });
    }
    const prog = Math.min(1, Math.max(0, dx / (d.width * 0.9)));
    rot.set(d.dir === 1 ? -180 * prog : 180 * prog);
  };

  const endDrag = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) {
      goTo(d.to); // a plain click on the edge or corner
      return;
    }
    setDragging(false);
    const prog = Math.abs(rot.get()) / 180;
    if (prog > 0.3) {
      sound.swish();
      animRef.current = animate(rot, d.dir === 1 ? -180 : 180, {
        duration: 0.2 + (1 - prog) * 0.5,
        ease: "easeOut",
        onComplete: () => {
          setIdx(d.to);
          setFlip(null);
        },
      });
    } else {
      animRef.current = animate(rot, 0, {
        duration: 0.3,
        ease: "easeOut",
        onComplete: () => setFlip(null),
      });
    }
  };

  const canPrev = single ? !(cur === 0 && side === 0) : cur > 0;
  const canNext = single ? !(cur === last && side === 1) : cur < last;
  const busy = Boolean(flip) || opening;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("input")) return;
    if (busy) return;
    if (e.key === "ArrowRight" && (canNext || !opened)) step(1);
    if (e.key === "ArrowLeft" && opened && canPrev) step(-1);
  };

  // Buttons hand focus back to the book so arrow keys keep working.
  const press = (dir: 1 | -1) => {
    step(dir);
    groupRef.current?.focus({ preventScroll: true });
  };

  const left = (i: number, lead = 0.1) => (
    <LeftPage lead={lead} person={person} s={spreads[i]} total={items.length} />
  );
  const right = (i: number, lead = 0.1) => (
    <RightPage
      hired={hired}
      latestId={latestId}
      lead={lead}
      nextText={nextText}
      person={person}
      s={spreads[i]}
      spreads={spreads}
      onJump={goTo}
    />
  );

  // What lies under the turning page.
  const leftIdx = flip ? (flip.dir === 1 ? cur : flip.to) : cur;
  const rightIdx = flip ? (flip.dir === 1 ? flip.to : cur) : cur;

  // Thickness of the page stacks on each side.
  const leftStack = 2 + Math.min(6, cur * 0.7);
  const rightStack = 2 + Math.min(6, (last - cur) * 0.7);
  const stackBg =
    "repeating-linear-gradient(to right, #d5deec 0, #d5deec 1px, #ffffff 1px, #ffffff 2px)";

  const curSpread = spreads[cur];
  const status = !opened
    ? "Closed"
    : curSpread.kind === "cover"
      ? "Cover"
      : curSpread.kind === "here"
        ? "You are here"
        : curSpread.kind === "locked"
          ? "Coming up"
          : `Chapter ${cur} of ${items.length}`;

  const isOpen = opened || opening;

  // Save the current chapter as an image (or share it where supported).
  const saveCard = async () => {
    if (curSpread.kind !== "ms") return;
    setSaving(true);
    try {
      const blob = await renderCardPng({
        m: curSpread.m,
        no: curSpread.no,
        person,
        label: toneFor(curSpread.m.particulars).label,
        headline: storyFor(curSpread.m).headline,
      });
      if (!blob) return;
      const slug =
        curSpread.m.particulars
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "milestone";
      const name = `milestone-${curSpread.no}-${slug}.png`;
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: curSpread.m.particulars,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      /* user cancelled or the export failed */
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        aria-label="Milestones book. Use the left and right arrow keys to turn pages, or drag the page edge."
        className="rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA]/70"
        ref={groupRef}
        role="group"
        tabIndex={0}
        onKeyDown={onKey}
      >
        <div className="relative mx-auto max-w-4xl">
          {/* Leather frame, fades in as the book opens */}
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[#041E3E] via-[#0B2A5B] to-[#0F55AB] shadow-2xl"
            initial={false}
            animate={{ opacity: single ? (opened ? 1 : 0) : isOpen ? 1 : 0 }}
            transition={{ duration: 0.6, delay: opening ? 0.35 : 0 }}
          />

          <div className="relative p-2 sm:p-3">
            <motion.div
              className="relative h-[600px] md:h-[560px]"
              ref={stageRef}
              style={{ perspective: 2200 }}
              initial={false}
              animate={{ x: single || isOpen ? "0%" : "-25%" }}
              transition={{ duration: OPEN_S, ease: EASE_FLIP }}
            >
              {single ? (
                !opened ? (
                  <button
                    aria-label="Open book"
                    className="absolute inset-0 block"
                    type="button"
                    onClick={openBook}
                  >
                    <CoverArt full person={person} wiggle={idle} />
                  </button>
                ) : (
                  <AnimatePresence custom={pageDir} initial={false} mode="wait">
                    <motion.div
                      animate="center"
                      className="absolute inset-0 touch-pan-y"
                      custom={pageDir}
                      drag="x"
                      dragConstraints={{ left: 0, right: 0 }}
                      dragDirectionLock
                      dragElastic={0.25}
                      exit="exit"
                      initial="enter"
                      key={`${cur}-${side}`}
                      style={{ transformOrigin: "left center" }}
                      transition={{ duration: 0.25, ease: "easeOut" }}
                      variants={pageVariants}
                      onDragEnd={(_, info) => {
                        if (info.offset.x < -60 || info.velocity.x < -500)
                          step(1);
                        else if (info.offset.x > 60 || info.velocity.x > 500)
                          step(-1);
                      }}
                    >
                      <Paper side="full">
                        {side === 0 ? left(cur) : right(cur)}
                      </Paper>
                    </motion.div>
                  </AnimatePresence>
                )
              ) : (
                <>
                  {/* Page thickness */}
                  {opened && (
                    <>
                      <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-[3px] top-[3px] rounded-l-sm"
                        initial={false}
                        animate={{ width: leftStack }}
                        style={{ right: "100%", background: stackBg }}
                      />
                      <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-[3px] top-[3px] rounded-r-sm"
                        initial={false}
                        animate={{ width: rightStack }}
                        style={{ left: "100%", background: stackBg }}
                      />
                    </>
                  )}

                  {opened && (
                    <div className="absolute inset-y-0 left-0 w-1/2">
                      <Paper side="left">{left(leftIdx)}</Paper>
                    </div>
                  )}
                  <div className="absolute inset-y-0 right-0 w-1/2">
                    <Paper side="right">{right(rightIdx)}</Paper>
                  </div>

                  {/* Closed cover, then it swings open */}
                  {!opened && (
                    <FlipLeaf
                      back={<Paper side="left">{left(0, 0.5)}</Paper>}
                      dir={1}
                      front={
                        <CoverArt person={person} wiggle={idle && !opening} />
                      }
                      interactive={!opening}
                      key="open"
                      label="Open book"
                      lite={lite}
                      rot={rot}
                      onClick={openBook}
                    />
                  )}

                  {/* Turning page */}
                  {opened && flip && (
                    <FlipLeaf
                      back={
                        <Paper side={flip.dir === 1 ? "left" : "right"}>
                          {flip.dir === 1
                            ? left(flip.to, 0.5)
                            : right(flip.to, 0.5)}
                        </Paper>
                      }
                      dir={flip.dir}
                      front={
                        <Paper side={flip.dir === 1 ? "right" : "left"}>
                          {flip.dir === 1 ? right(cur) : left(cur)}
                        </Paper>
                      }
                      key={`${cur}-${flip.to}`}
                      lite={lite}
                      rot={rot}
                    />
                  )}

                  {opened && (
                    <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-black/20" />
                  )}

                  {/* Drag handles + corner curls */}
                  {opened && (
                    <>
                      {cur < last && (
                        <>
                          <DragHandle
                            disabled={Boolean(flip) && !dragging}
                            kind="edge"
                            side="right"
                            onDown={(e) => beginDrag(e, 1)}
                            onMove={moveDrag}
                            onUp={endDrag}
                          />
                          <DragHandle
                            disabled={Boolean(flip) && !dragging}
                            kind="corner"
                            side="right"
                            onDown={(e) => beginDrag(e, 1)}
                            onMove={moveDrag}
                            onUp={endDrag}
                          />
                        </>
                      )}
                      {cur > 0 && (
                        <>
                          <DragHandle
                            disabled={Boolean(flip) && !dragging}
                            kind="edge"
                            side="left"
                            onDown={(e) => beginDrag(e, -1)}
                            onMove={moveDrag}
                            onUp={endDrag}
                          />
                          <DragHandle
                            disabled={Boolean(flip) && !dragging}
                            kind="corner"
                            side="left"
                            onDown={(e) => beginDrag(e, -1)}
                            onMove={moveDrag}
                            onUp={endDrag}
                          />
                        </>
                      )}
                    </>
                  )}
                </>
              )}

              {opened && (
                <Ribbon className="absolute -bottom-5 right-10 z-10" />
              )}
              {burst.n > 0 && !reduce && (
                <Confetti
                  key={burst.n}
                  kind={burst.kind}
                  lite={single || lite}
                  x={burst.x}
                />
              )}
            </motion.div>
          </div>
        </div>

        {/* Progress track */}
        {opened && <ProgressTrack cur={cur} spreads={spreads} onJump={goTo} />}

        {/* Controls */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {!opened ? (
            <button
              className="inline-flex items-center gap-2 rounded-full bg-[#0B2A5B] px-5 py-2 text-sm font-semibold text-white shadow hover:bg-[#0F55AB] disabled:opacity-60"
              disabled={opening}
              type="button"
              onClick={openBook}
            >
              <BookOpen aria-hidden="true" className="h-4 w-4" />
              Open book
            </button>
          ) : (
            <>
              <button
                aria-label="Previous page"
                className={UTIL}
                disabled={!canPrev || busy}
                type="button"
                onClick={() => press(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span
                aria-live="polite"
                className="min-w-[120px] text-center text-xs font-medium tabular-nums text-slate-500"
                role="status"
              >
                {status}
              </span>
              <button
                aria-label="Next page"
                className={UTIL}
                disabled={!canNext || busy}
                type="button"
                onClick={() => press(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#0F55AB] ring-1 ring-[#5B9BEA]/50 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA] disabled:opacity-40"
                disabled={busy || cur === hereIdx}
                type="button"
                onClick={() => {
                  goTo(hereIdx);
                  groupRef.current?.focus({ preventScroll: true });
                }}
              >
                <Flag aria-hidden="true" className="h-3.5 w-3.5" />
                Jump to now
              </button>
            </>
          )}

          <span
            aria-hidden="true"
            className="mx-1 hidden h-5 w-px bg-slate-300 sm:block"
          />

          {opened && curSpread.kind === "ms" && (
            <button
              aria-label="Save this chapter as an image"
              className={UTIL}
              disabled={saving}
              title="Save chapter card"
              type="button"
              onClick={saveCard}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            aria-label={soundOn ? "Mute page sounds" : "Turn on page sounds"}
            aria-pressed={soundOn}
            className={UTIL}
            title={soundOn ? "Sounds on" : "Sounds off"}
            type="button"
            onClick={() => setSoundOn((v) => !v)}
          >
            {soundOn ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </>
  );
}

/* ── Profile photo (private file, same source as employee-media) ───────── */

// Profile photos are private: fetch with the admin session token once and
// share the blob URL with every avatar in the book and the share card.
function useProfileImage(
  employeeId: number | undefined,
  storagePath: string | null | undefined,
) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!employeeId || storagePath === null) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    (async () => {
      const token = localStorage.getItem("adminSessionActive");
      if (!token) return;
      const res = await fetch(
        `/api/employee-masterfile/${employeeId}/files/profile-image`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        },
      );
      if (!res.ok) return; // 404 = no photo uploaded
      const blob = await res.blob();
      if (controller.signal.aborted || !blob.type.startsWith("image/")) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    })().catch(() => {});

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [employeeId, storagePath]);

  return url;
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function MyMilestonesPage() {
  const { employee, manual, loaded, error } = useEmployeeAccount(true);
  const [history, setHistory] = useState<PositionHistoryEntry[]>([]);

  // Position history (promotion / demotion) of the logged-in employee.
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

  // Newest first (for stats) and oldest first (for the book).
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

  // Locked chapters shown at the end of the book.
  const upcoming = useMemo<Upcoming[]>(() => {
    if (!next) return [];
    const after = annivDate(hired, next.years + 1);
    return [
      { years: next.years, date: next.date, progress: next.progress },
      ...(after ? [{ years: next.years + 1, date: after }] : []),
    ];
  }, [next, hired]);

  const profileUrl = useProfileImage(
    (employee as any)?.id,
    (employee as any)?.profile_image_path,
  );

  const person = useMemo(() => {
    const e: any = employee ?? {};
    const name = String(
      e.full_name ??
        e.name ??
        [e.first_name, e.last_name].filter(Boolean).join(" ") ??
        "",
    ).trim();
    const photo = profileUrl ?? e.photo_url ?? e.avatar_url ?? undefined;
    return { name, photo: photo ? String(photo) : undefined };
  }, [employee, profileUrl]);

  const nextText = next
    ? `Next chapter: ${next.years} ${
        next.years === 1 ? "year" : "years"
      } work anniversary on ${fmtDate(next.date)}, ${next.days} ${
        next.days === 1 ? "day" : "days"
      } to go.`
    : undefined;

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
      color: "bg-gradient-to-br from-[#2E73CF] to-[#041E3E]",
    });
    return [
      {
        key: "onboard",
        label: "Onboard",
        hint: "Join the team",
        icon: Rocket,
        unlocked: Boolean(hired),
        color: "bg-gradient-to-br from-[#5B9BEA] to-[#2E73CF]",
      },
      {
        key: "regular",
        label: "Regular",
        hint: "Get regularized",
        icon: BadgeCheck,
        unlocked: has("Regularization"),
        color: "bg-gradient-to-br from-[#2E73CF] to-[#0F55AB]",
      },
      {
        key: "promo",
        label: "Rising Star",
        hint: "Get promoted",
        icon: TrendingUp,
        unlocked: has("Position change"),
        color: "bg-gradient-to-br from-[#0F55AB] to-[#0B2A5B]",
      },
      yr(1),
      yr(3),
      yr(5),
    ];
  }, [milestones, hired]);

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const employeeId = (employee as any)?.id;

  return (
    <MotionConfig reducedMotion="user">
      <div className={`${lora.variable} space-y-6 pb-8`}>
        {/* Hero */}
        <header className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#041E3E] via-[#0B2A5B] to-[#1260B8] px-6 py-8 text-white shadow-lg sm:px-9">
          <motion.div
            className="absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-white/10 blur-3xl"
            animate={{ x: [0, 30, 0], y: [0, 20, 0], scale: [1, 1.12, 1] }}
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute -bottom-24 left-1/3 -z-10 h-64 w-64 rounded-full bg-[#5B9BEA]/25 blur-3xl"
            animate={{ x: [0, -28, 0], y: [0, -18, 0], scale: [1, 1.15, 1] }}
            transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          />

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
                count={milestones.length}
                delay={0}
                icon={Trophy}
                label="Milestones"
              />
              <StatTile
                delay={0.1}
                icon={Hourglass}
                label="Time with us"
                valueNode={<TenureValue hired={hired} />}
              />
              <StatTile
                delay={0.2}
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
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#5B9BEA]/15 text-[#1260B8]">
              <Flag aria-hidden="true" className="h-7 w-7" />
            </span>
            <p className="mt-3 font-semibold text-slate-900">
              No milestones yet
            </p>
            <p className="text-sm text-slate-500">
              HR adds new ones as they happen.
            </p>
          </section>
        ) : (
          <>
            {/* The book */}
            <section className="rounded-3xl border border-slate-200 bg-[#eaf2fc] p-4 shadow-sm sm:p-8">
              <Book
                hired={hired}
                items={chrono}
                latestId={latest ? String(latest.id) : undefined}
                nextText={nextText}
                person={person}
                storageKey={`milestones-book:${employeeId ?? "me"}`}
                upcoming={upcoming}
              />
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
                          className="h-4 w-4 text-[#1260B8]"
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
                    No hire date on your record yet.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <Award
                      aria-hidden="true"
                      className="h-4 w-4 text-[#2E73CF]"
                    />
                    Badges
                  </p>
                  <span className="text-xs text-slate-500">
                    {unlockedCount} / {badges.length} unlocked
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
                  {badges.map((b, i) => (
                    <BadgeTile b={b} index={i} key={b.key} />
                  ))}
                </div>
              </section>
            </div>
          </>
        )}

        {/* Rough-edge filter used by the "Achieved" stamp */}
        <svg aria-hidden="true" className="absolute" height="0" width="0">
          <defs>
            <filter height="110%" id="stamp-rough" width="110%" x="-5%" y="-5%">
              <feTurbulence
                baseFrequency="0.05"
                numOctaves="2"
                result="noise"
                seed="3"
                type="fractalNoise"
              />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" />
            </filter>
          </defs>
        </svg>
      </div>
    </MotionConfig>
  );
}
