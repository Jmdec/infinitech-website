"use client";
// components/dashboard/MyMilestonesPage.tsx
//
// "Book" layout: milestones are chapters in a book. Cover + contents first,
// then one spread per milestone (oldest first), then a "You are here" page.
// Pages flip in 3D (Framer Motion). On mobile it shows one page at a time.
//
// npm i framer-motion

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import {
  Award,
  BadgeCheck,
  BookOpen,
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
    node: "bg-[#5B9BEA] text-white",
    chip: "bg-[#5B9BEA]/15 text-[#0F55AB]",
    bar: "bg-[#5B9BEA]",
  },
  regular: {
    icon: BadgeCheck,
    node: "bg-[#1260B8] text-white",
    chip: "bg-[#1260B8]/10 text-[#0F55AB]",
    bar: "bg-[#1260B8]",
  },
  promotion: {
    icon: TrendingUp,
    node: "bg-[#0F55AB] text-white",
    chip: "bg-[#0F55AB]/10 text-[#0B2A5B]",
    bar: "bg-[#0F55AB]",
  },
  anniversary: {
    icon: Award,
    node: "bg-[#0B2A5B] text-white",
    chip: "bg-[#0B2A5B]/10 text-[#0B2A5B]",
    bar: "bg-[#0B2A5B]",
  },
  evaluation: {
    icon: ClipboardCheck,
    node: "bg-[#2E73CF] text-white",
    chip: "bg-[#2E73CF]/10 text-[#0F55AB]",
    bar: "bg-[#2E73CF]",
  },
  request: {
    icon: Sparkles,
    node: "bg-[#2A9BD8] text-white",
    chip: "bg-[#2A9BD8]/10 text-[#0F55AB]",
    bar: "bg-[#2A9BD8]",
  },
  other: {
    icon: Flag,
    node: "bg-[#041E3E] text-white",
    chip: "bg-[#041E3E]/10 text-[#041E3E]",
    bar: "bg-[#041E3E]",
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

function StatTile({
  icon: Icon,
  label,
  value,
  count,
  delay = 0,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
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
        {count !== undefined ? <AnimatedNumber value={count} /> : value}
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
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 16,
        delay: index * 0.08,
      }}
      whileHover={{ y: -4 }}
    >
      <motion.span
        className={`flex h-11 w-11 items-center justify-center rounded-full ${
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
      </motion.span>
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

/* ── The book ──────────────────────────────────────────────────────────── */

type Person = { name: string; photo?: string };

type Spread =
  | { kind: "cover" }
  | { kind: "ms"; m: Milestone; no: number }
  | { kind: "here" };

const FLIP_S = 1.0; // page flip duration (seconds)
const OPEN_S = 1.1; // cover opening duration (seconds)
const EASE_FLIP = [0.45, 0.05, 0.25, 1] as [number, number, number, number];

// One page per screen on small devices.
function useSingle() {
  const [single, setSingle] = useState(false);
  useEffect(() => {
    const update = () => setSingle(window.innerWidth < 768);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return single;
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
  const initials =
    person.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  if (person.photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        alt={person.name}
        className="rounded-full object-cover shadow-md ring-4 ring-white"
        src={person.photo}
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

// One sheet of paper. The gradient near the spine fakes the page curve.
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
    <div
      className={`relative h-full w-full overflow-hidden bg-[#f7faff] shadow-[inset_0_0_36px_rgba(11,42,91,0.07)] ${round}`}
    >
      {children}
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

// Front of the closed book: leather, embossed logo, foil title.
function CoverArt({ person, full }: { person: Person; full?: boolean }) {
  return (
    <div className="relative h-full w-full">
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-4 rounded-xl border border-[#9CC4F5]/40 sm:inset-5"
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
          <h3 className="font-serif text-3xl font-bold text-[#9CC4F5] [text-shadow:0_1px_0_rgba(255,255,255,0.25),0_-1px_1px_rgba(0,0,0,0.7)]">
            My Milestones
          </h3>
          {person.name && (
            <p className="font-serif text-sm italic text-[#9CC4F5]/80">
              {person.name}
            </p>
          )}
        </div>
        <p className="relative text-xs text-[#9CC4F5]/80">Tap to open</p>
      </div>
      <Ribbon className="absolute -bottom-6 right-12" />
    </div>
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
}: {
  s: Spread;
  total: number;
  person: Person;
}) {
  if (s.kind === "cover") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt="Infinitech Advertising Corporation"
          className="w-44 max-w-full"
          src="/infinitech-logo.png"
        />
        <div className="mt-3 flex flex-col items-center gap-2">
          <Avatar person={person} size={72} />
          <p className="font-serif text-xs italic text-slate-500">
            This journey belongs to
          </p>
          <h3 className="font-serif text-2xl font-bold text-[#041E3E]">
            {person.name || "You"}
          </h3>
        </div>
        <p className="mt-1 max-w-[240px] text-xs leading-5 text-slate-500">
          Every chapter here is something you earned. Congratulations on each
          step you have taken.
        </p>
        <p className="text-xs text-slate-400">
          {total} {total === 1 ? "chapter" : "chapters"}. Turn the page to
          start.
        </p>
      </div>
    );
  }

  if (s.kind === "here") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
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
        <span className="rounded-full bg-[#1260B8] px-3 py-0.5 text-xs font-bold text-white shadow">
          You are here
        </span>
        <p className="font-serif text-sm text-slate-500">
          {shortDate(toYMD(startOfToday()))}
        </p>
      </div>
    );
  }

  const { tone, label } = toneFor(s.m.particulars);
  const Icon = tone.icon;
  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-3 overflow-hidden p-6 text-center">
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

      <span
        className={`flex h-24 w-24 items-center justify-center rounded-3xl shadow-lg ring-8 ring-white/70 ${tone.node}`}
      >
        <Icon aria-hidden="true" className="h-12 w-12" />
      </span>
      <span
        className={`rounded-full px-3 py-0.5 text-xs font-semibold ${tone.chip}`}
      >
        {label}
      </span>
      <p className="font-serif text-lg font-semibold text-slate-800">
        {fmtDate(s.m.date)}
      </p>
      <p className="text-xs text-slate-500">{relativeTime(s.m.date)}</p>
      <p className="mt-1 max-w-[230px] font-serif text-sm italic leading-6 text-slate-600">
        “{quoteFor(label, s.no)}”
      </p>
    </div>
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
}: {
  s: Spread;
  spreads: Spread[];
  latestId?: string;
  nextText?: string;
  hired: string;
  person: Person;
  onJump: (i: number) => void;
}) {
  if (s.kind === "cover") {
    return (
      <div className="flex h-full flex-col p-6 sm:p-8">
        <h4 className="font-serif text-lg font-bold text-[#041E3E]">
          Contents
        </h4>
        <div className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-hidden">
          {spreads.map((sp, k) =>
            sp.kind === "ms" && sp.no > spreads.length - 2 - 14 ? (
              <button
                className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[#5B9BEA]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B9BEA]"
                key={String(sp.m.id)}
                type="button"
                onClick={() => onJump(k)}
              >
                <span className="w-6 shrink-0 font-serif text-xs text-slate-400">
                  {sp.no}.
                </span>
                <span className="line-clamp-1 flex-1 font-medium text-slate-800">
                  {sp.m.particulars}
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">
                  {shortDate(sp.m.date)}
                </span>
              </button>
            ) : null,
          )}
        </div>
        {spreads.length - 2 > 14 && (
          <p className="mt-2 text-[11px] text-slate-400">
            Showing the latest 14 chapters. Turn the pages to see earlier ones.
          </p>
        )}
      </div>
    );
  }

  if (s.kind === "here") {
    const first = person.name.split(/\s+/)[0];
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
        <Target aria-hidden="true" className="h-8 w-8 text-[#1260B8]" />
        <h4 className="font-serif text-xl font-bold text-[#041E3E]">
          {first ? `Your story continues, ${first}!` : "The story continues"}
        </h4>
        <p className="max-w-xs text-sm leading-6 text-slate-600">
          {nextText ?? "New chapters are added as they happen."}
        </p>
      </div>
    );
  }

  const { tone } = toneFor(s.m.particulars);
  const story = storyFor(s.m);
  const nextSp = spreads[s.no + 1];
  const dayN = hired ? daysBetween(hired, s.m.date) : -1;

  // Timeline strip: a window of up to 9 chapters around this one.
  const msList = spreads.filter(
    (sp): sp is Extract<Spread, { kind: "ms" }> => sp.kind === "ms",
  );
  const from = Math.max(0, Math.min(s.no - 1 - 4, msList.length - 9));
  const win = msList.slice(from, from + 9);

  return (
    <div className="relative flex h-full flex-col p-6 sm:p-8">
      <span
        aria-hidden="true"
        className={`absolute right-5 top-5 -rotate-12 rounded-md border-2 border-dashed border-current px-2 py-0.5 text-[10px] font-bold opacity-70 ${tone.chip}`}
      >
        Achieved
      </span>

      <div className="flex flex-wrap items-center gap-1.5 pr-20">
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
      </div>

      <h4 className="mt-3 line-clamp-2 font-serif text-xl font-bold leading-snug text-[#041E3E] sm:text-2xl">
        {s.m.particulars}
      </h4>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
        <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
        {fmtDate(s.m.date)}
      </p>

      <div className="mt-3 min-h-0 flex-1 space-y-2.5 overflow-hidden">
        <div className="rounded-xl bg-white/70 p-3.5 ring-1 ring-[#5B9BEA]/30">
          <p className="flex items-center gap-1.5 font-serif text-sm font-bold text-[#041E3E]">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-[#F7C948]" />
            {story.headline}
          </p>
          <p className="mt-1 font-serif text-sm italic leading-6 text-slate-700">
            {story.message}
          </p>
        </div>

        {s.m.notes ? (
          <div className="border-l-4 border-[#2E73CF] pl-3">
            <p className="text-[11px] font-semibold text-slate-400">Details</p>
            <p className="mt-0.5 line-clamp-3 whitespace-pre-line font-serif text-sm leading-6 text-slate-700">
              {s.m.notes}
            </p>
          </div>
        ) : null}

        {dayN >= 0 && (
          <div className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl bg-white/70 py-2 ring-1 ring-slate-200">
            <div className="px-3">
              <p className="text-[10px] text-slate-400">Day of your journey</p>
              <p className="font-serif text-base font-bold tabular-nums text-[#041E3E]">
                {(dayN + 1).toLocaleString()}
              </p>
            </div>
            <div className="px-3">
              <p className="text-[10px] text-slate-400">With us for</p>
              <p className="font-serif text-base font-bold text-[#041E3E]">
                {spanText(hired, s.m.date)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Timeline strip */}
      <div className="mt-3 flex items-center justify-center">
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
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#0B2A5B]/10 pt-2 text-xs text-slate-500">
        <span className="line-clamp-1">
          Up next:{" "}
          {nextSp?.kind === "ms" ? nextSp.m.particulars : "You are here"}
        </span>
        <span className="shrink-0 font-serif text-slate-400">{s.no}</span>
      </div>
    </div>
  );
}

const CONFETTI = [
  "#5B9BEA",
  "#1260B8",
  "#0B2A5B",
  "#2E73CF",
  "#9CC4F5",
  "#F7C948",
];

// Burst of paper bits that fires when the book opens or a chapter opens.
function Confetti({ x }: { x: string }) {
  const bits = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => {
        const a = Math.random() * Math.PI * 2;
        const d = 90 + Math.random() * 170;
        return {
          dx: Math.cos(a) * d,
          dy: Math.sin(a) * d - 50,
          r: Math.random() * 600 - 300,
          c: CONFETTI[i % CONFETTI.length],
          w: 6 + Math.random() * 6,
          h: 8 + Math.random() * 9,
          delay: Math.random() * 0.1,
          round: i % 3 === 0,
        };
      }),
    [],
  );
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-20"
      style={{ left: x, top: "50%" }}
    >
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
    </div>
  );
}

const faceStyle = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
} as const;

const pageVariants = {
  enter: (d: 1 | -1) => ({ opacity: 0, rotateY: d * 60 }),
  center: { opacity: 1, rotateY: 0 },
  exit: (d: 1 | -1) => ({ opacity: 0, rotateY: d * -60 }),
};

// The turning page. Rotation drives every effect: the shade on each face,
// a moving sheen, a slight bend, and the shadow cast on the pages below.
function FlipLeaf({
  dir,
  front,
  back,
  play = true,
  onDone,
  onClick,
  label,
}: {
  dir: 1 | -1;
  front: ReactNode;
  back: ReactNode;
  play?: boolean;
  onDone?: () => void;
  onClick?: () => void;
  label?: string;
}) {
  const rot = useMotionValue(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!play) return;
    const c = animate(rot, dir === 1 ? -180 : 180, {
      duration: FLIP_S,
      ease: EASE_FLIP,
      onComplete: () => doneRef.current?.(),
    });
    return () => c.stop();
  }, [play, dir, rot]);

  const p = useTransform(rot, (v) => Math.abs(v) / 180);
  const frontShade = useTransform(p, (v) => (v < 0.5 ? v : 0));
  const backShade = useTransform(p, (v) => (v > 0.5 ? 1 - v : 0.5));
  const sheen = useTransform(p, (v) => Math.sin(v * Math.PI) * 0.3);
  const revealed = useTransform(p, (v) => (1 - v) * 0.4);
  const landing = useTransform(p, (v) => v * 0.35);
  const skew = useTransform(p, (v) => Math.sin(v * Math.PI) * 2.5 * -dir);

  const clickable = Boolean(onClick) && !play;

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

function Book({
  items,
  latestId,
  nextText,
  hired,
  person,
}: {
  items: Milestone[]; // oldest first
  latestId?: string;
  nextText?: string;
  hired: string;
  person: Person;
}) {
  const reduce = useReducedMotion();
  const single = useSingle();

  const spreads = useMemo<Spread[]>(
    () => [
      { kind: "cover" },
      ...items.map((m, i) => ({ kind: "ms" as const, m, no: i + 1 })),
      { kind: "here" },
    ],
    [items],
  );
  const last = spreads.length - 1;

  const [opened, setOpened] = useState(false);
  const [opening, setOpening] = useState(false);
  const [idx, setIdx] = useState(0);
  const [side, setSide] = useState<0 | 1>(0); // single-page mode only
  const [flip, setFlip] = useState<{ to: number; dir: 1 | -1 } | null>(null);
  const [pageDir, setPageDir] = useState<1 | -1>(1);

  const cur = Math.min(idx, last);

  // Confetti when the book opens, and each time a chapter opens.
  const [burst, setBurst] = useState({ n: 0, x: "25%" });
  useEffect(() => {
    if (!reduce && opened) setBurst((b) => ({ n: b.n + 1, x: "50%" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);
  useEffect(() => {
    if (!reduce && opened && spreads[cur]?.kind === "ms") {
      setBurst((b) => ({ n: b.n + 1, x: single ? "50%" : "25%" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  const openBook = useCallback(() => {
    if (opened || opening) return;
    if (reduce || single) {
      setOpened(true);
      return;
    }
    setOpening(true);
  }, [opened, opening, reduce, single]);

  const goTo = useCallback(
    (to: number) => {
      if (!opened || flip || to === cur || to < 0 || to > last) return;
      const dir: 1 | -1 = to > cur ? 1 : -1;
      if (reduce || single) {
        setPageDir(dir);
        setIdx(to);
        setSide(0);
        return;
      }
      setFlip({ to, dir });
    },
    [opened, flip, cur, last, reduce, single],
  );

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

  const canPrev = single ? !(cur === 0 && side === 0) : cur > 0;
  const canNext = single ? !(cur === last && side === 1) : cur < last;
  const busy = Boolean(flip) || opening;

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (busy) return;
    if (e.key === "ArrowRight" && (canNext || !opened)) step(1);
    if (e.key === "ArrowLeft" && opened && canPrev) step(-1);
  };

  const left = (i: number) => (
    <LeftPage person={person} s={spreads[i]} total={items.length} />
  );
  const right = (i: number) => (
    <RightPage
      hired={hired}
      latestId={latestId}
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

  const status = !opened
    ? "Closed"
    : cur === 0
      ? "Cover"
      : cur === last
        ? "You are here"
        : `Chapter ${cur} of ${items.length}`;

  const isOpen = opened || opening;

  return (
    <div
      aria-label="Milestones book. Use the left and right arrow keys to turn pages."
      className="outline-none"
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
                  <CoverArt full person={person} />
                </button>
              ) : (
                <AnimatePresence custom={pageDir} initial={false} mode="wait">
                  <motion.div
                    animate="center"
                    className="absolute inset-0"
                    custom={pageDir}
                    exit="exit"
                    initial="enter"
                    key={`${cur}-${side}`}
                    style={{ transformOrigin: "left center" }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    variants={pageVariants}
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
                    back={<Paper side="left">{left(0)}</Paper>}
                    dir={1}
                    front={<CoverArt person={person} />}
                    key="open"
                    label="Open book"
                    play={opening}
                    onClick={openBook}
                    onDone={() => {
                      setOpened(true);
                      setOpening(false);
                    }}
                  />
                )}

                {/* Turning page */}
                {opened && flip && (
                  <FlipLeaf
                    back={
                      <Paper side={flip.dir === 1 ? "left" : "right"}>
                        {flip.dir === 1 ? left(flip.to) : right(flip.to)}
                      </Paper>
                    }
                    dir={flip.dir}
                    front={
                      <Paper side={flip.dir === 1 ? "right" : "left"}>
                        {flip.dir === 1 ? right(cur) : left(cur)}
                      </Paper>
                    }
                    key={`${cur}-${flip.to}`}
                    onDone={() => {
                      setIdx(flip.to);
                      setFlip(null);
                    }}
                  />
                )}

                {opened && (
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-black/20" />
                )}
              </>
            )}

            {opened && <Ribbon className="absolute -bottom-5 right-10 z-10" />}
            {burst.n > 0 && !reduce && <Confetti key={burst.n} x={burst.x} />}
          </motion.div>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-6 flex items-center justify-center gap-3">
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
              className="rounded-full p-2 ring-1 ring-slate-300 hover:bg-white disabled:opacity-40"
              disabled={!canPrev || busy}
              type="button"
              onClick={() => step(-1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[120px] text-center text-xs font-medium tabular-nums text-slate-500">
              {status}
            </span>
            <button
              aria-label="Next page"
              className="rounded-full p-2 ring-1 ring-slate-300 hover:bg-white disabled:opacity-40"
              disabled={!canNext || busy}
              type="button"
              onClick={() => step(1)}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function MyMilestonesPage() {
  const { employee, manual, loaded, error } = useEmployeeAccount(true);
  const [history, setHistory] = useState<PositionHistoryEntry[]>([]);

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

  // Adjust these field names to match your employee record.
  const person = useMemo(() => {
    const e: any = employee ?? {};
    const name = String(
      e.full_name ??
        e.name ??
        [e.first_name, e.last_name].filter(Boolean).join(" ") ??
        "",
    ).trim();
    const photo =
      e.photo_url ?? e.avatar_url ?? e.photo ?? e.image ?? undefined;
    return { name, photo: photo ? String(photo) : undefined };
  }, [employee]);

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

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6 pb-8">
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
                value=""
              />
              <StatTile
                delay={0.1}
                icon={Hourglass}
                label="Time with us"
                value={tenureText(hired)}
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
                person={person}
                items={chrono}
                latestId={latest ? String(latest.id) : undefined}
                nextText={nextText}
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
                    Walang date hired sa record mo.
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
      </div>
    </MotionConfig>
  );
}
