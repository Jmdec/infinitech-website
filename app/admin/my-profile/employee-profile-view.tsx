"use client";
// components/dashboard/EmployeeProfileView.tsx
//
// "Employee badge" profile. The hero is a lanyard ID badge you can tilt and
// flip, next to a greeting and live stats (time with us, next anniversary,
// profile completeness). Below it: a sliding tab switcher and bento cards.
//
// Same data and downloads as before: /api/admin/my-profile, my-documents,
// my-payslips. Only the UI changed.
//
// Requires: framer-motion (already used on the milestones page).

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Lora } from "next/font/google";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  AlertCircle,
  Banknote,
  BadgeCheck,
  Briefcase,
  Check,
  ClipboardCheck,
  ClipboardList,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Gift,
  Loader2,
  MapPin,
  Phone,
  Receipt,
  RotateCw,
  ShieldCheck,
  User,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import toast from "react-hot-toast";

import { type Employee, getFullName } from "@/components/admin/employee-types";
import {
  type AppraisalData,
  downloadAppraisalDocx,
} from "@/lib/generate-appraisal-docx";
import {
  downloadPayslip,
  payslipDataUrl,
  type PayrollCutoff,
  type PayrollEntryRecord,
  type PayslipData,
} from "@/lib/api";

/* ── Fonts ─────────────────────────────────────────────────────────────── */

const lora = Lora({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-lora",
});

// Full class string so Tailwind can see it.
const SERIF = "font-[family-name:var(--font-lora),Georgia,serif]";

/* ── Formatting helpers ────────────────────────────────────────────────── */

// "2024-03-14" (or an ISO string) as a local date, so there is no timezone drift.
function parseYMD(value?: string | null): Date | null {
  if (!value) return null;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

const formatDate = (value?: string | null) => {
  const d = parseYMD(value);
  if (!d) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatCurrency = (value?: string | number | null) => {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (isNaN(n)) return "—";
  return `₱${n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatMobileNumber = (value?: string | null) => {
  if (!value) return "";
  const digits = value.replace(/\D/g, "");
  const national = digits.startsWith("09")
    ? `63${digits.slice(1)}`
    : digits.startsWith("9") && digits.length === 10
      ? `63${digits}`
      : digits;
  if (national.startsWith("63") && national.length === 12) {
    return `+${national.slice(0, 5)} ${national.slice(5, 8)} ${national.slice(8)}`;
  }
  return value;
};

const PENDING_LABEL = "! Pending";

const startOfToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function tenureInfo(hiredValue?: string | null) {
  const hired = parseYMD(hiredValue);
  if (!hired) return null;
  const today = startOfToday();
  const days = Math.max(
    0,
    Math.round((today.getTime() - hired.getTime()) / 86_400_000),
  );
  let months =
    (today.getFullYear() - hired.getFullYear()) * 12 +
    (today.getMonth() - hired.getMonth());
  if (today.getDate() < hired.getDate()) months -= 1;
  months = Math.max(0, months);

  // Next anniversary (today counts as 0 days when it is the anniversary).
  let n = Math.max(1, today.getFullYear() - hired.getFullYear());
  const at = (y: number) =>
    new Date(
      y,
      hired.getMonth(),
      hired.getMonth() === 1 &&
      hired.getDate() === 29 &&
      !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))
        ? 28
        : hired.getDate(),
    );
  while (at(hired.getFullYear() + n).getTime() < today.getTime()) n++;
  const next = at(hired.getFullYear() + n);
  const toNext = Math.round((next.getTime() - today.getTime()) / 86_400_000);

  return {
    days,
    years: Math.floor(months / 12),
    months: months % 12,
    nextYears: n,
    toNext,
    nextDate: next,
    anniversaryToday: toNext === 0 && n >= 1,
  };
}

const isBirthdayToday = (birthday?: string | null) => {
  const b = parseYMD(birthday);
  if (!b) return false;
  const t = new Date();
  return b.getMonth() === t.getMonth() && b.getDate() === t.getDate();
};

/* ── Tabs / documents / payroll data (unchanged logic) ─────────────────── */

type ProfileTab = "profile" | "documents" | "payroll" | "thirteenth";

const PROFILE_TABS: { key: ProfileTab; label: string; icon: LucideIcon }[] = [
  { key: "profile", label: "Profile", icon: User },
  { key: "documents", label: "Documents", icon: FileText },
  { key: "payroll", label: "Payroll", icon: Receipt },
  { key: "thirteenth", label: "13th Month", icon: Gift },
];

// Mirrors the masterfile's footer actions (Employee ID, COE, Clearance Form,
// Clearance Cert) plus the Performance Appraisal. Employees can only DOWNLOAD
// what HR issued, never generate.
type DocumentKey =
  | "employee_id"
  | "coe"
  | "clearance_form"
  | "clearance_certificate"
  | "performance_appraisal";

interface DocumentItem {
  id: number;
  label: string | null;
  date: string | null;
  downloads: { label: string; url: string }[];
  /** Performance appraisal only: the saved evaluation, used to build the .docx here. */
  evaluation?: AppraisalData;
}

type DocumentsData = Partial<Record<DocumentKey, DocumentItem[]>>;

const DOCUMENTS: {
  key: DocumentKey;
  label: string;
  icon: LucideIcon;
  iconClass: string;
  bar: string;
  emptyText: string;
}[] = [
  {
    key: "employee_id",
    label: "Employee ID",
    icon: CreditCard,
    iconClass: "bg-indigo-50 text-indigo-600",
    bar: "bg-indigo-500",
    emptyText: "No ID issued yet.",
  },
  {
    key: "coe",
    label: "Certificate of Employment",
    icon: FilePlus2,
    iconClass: "bg-blue-50 text-blue-600",
    bar: "bg-blue-500",
    emptyText: "No COE issued yet.",
  },
  {
    key: "performance_appraisal",
    label: "Performance Appraisal",
    icon: ClipboardList,
    iconClass: "bg-amber-50 text-amber-600",
    bar: "bg-amber-500",
    emptyText: "No performance appraisal available yet.",
  },
  {
    key: "clearance_form",
    label: "Clearance Form",
    icon: ClipboardCheck,
    iconClass: "bg-violet-50 text-violet-600",
    bar: "bg-violet-500",
    emptyText: "No clearance form prepared.",
  },
  {
    key: "clearance_certificate",
    label: "Clearance Certificate",
    icon: BadgeCheck,
    iconClass: "bg-emerald-50 text-emerald-600",
    bar: "bg-emerald-500",
    emptyText: "No clearance certificate issued.",
  },
];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// One saved payroll period of the logged-in employee (from /api/admin/my-payslips).
type MyPayslip = {
  year: number;
  month: number;
  cutoff: PayrollCutoff;
  saved_at: string | null;
  entry: PayrollEntryRecord;
};

// One year of the logged-in employee (from /api/admin/my-13th-month).
type MyThirteenth = {
  year: number;
  slots: { month: number; cutoff: "1-15" | "16-30"; amount: number | string }[];
};

const toNum = (v: unknown): number => {
  const x = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(x) ? x : 0;
};
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;
const peso = (x: number) =>
  `₱${x.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// "1-15" or "16-<last day of the month>" (e.g. 16-31).
const periodLabel = (p: {
  year: number;
  month: number;
  cutoff: PayrollCutoff;
}) =>
  p.cutoff === "1-15" ? "1-15" : `16-${new Date(p.year, p.month, 0).getDate()}`;

// Rebuilds the payslip from the SAVED entry (nothing is recomputed).
function toPayslip(p: MyPayslip, idNumber: string, name: string): PayslipData {
  const e = p.entry;
  const days = toNum(e.days);
  const mealDays = Math.floor(days);
  const meal = toNum(e.meal_allowance);
  const load = toNum(e.load_allowance);
  const ot = toNum(e.overtime);
  const rest = toNum(e.rest_day);
  const perfect = toNum(e.perfect_attendance_amount);
  const adj = toNum(e.earnings_adjustment);
  const gross = toNum(e.gross_income);

  return {
    idNumber,
    name,
    month: p.month,
    year: p.year,
    cutoff: p.cutoff,
    days,
    mealDays,
    mealRate: mealDays > 0 ? round2(meal / mealDays) : 0,
    dailyRate: toNum(e.daily_rate),
    otHours: toNum(e.ot_hours),
    restDayHours: toNum(e.rest_day_hours),
    tardinessMinutes: toNum(e.tardiness_minutes),
    lwopDays: toNum(e.lwop_days),
    // Basic pay = gross minus the other earnings, so it always matches
    // what was saved.
    basicPay: round2(gross - meal - load - ot - rest - perfect - adj),
    deMinimis: 0,
    overtime: ot,
    restDay: rest,
    mealAllowance: meal,
    loadAllowance: load,
    perfectAttendance: perfect,
    earningsAdjustment: adj,
    grossIncome: gross,
    tardiness: toNum(e.tardiness),
    lwop: toNum(e.lwop),
    sss: toNum(e.sss),
    pagibig: toNum(e.pagibig),
    philhealth: toNum(e.philhealth),
    sssLoan: toNum(e.sss_loan),
    pagibigLoan: toNum(e.pagibig_loan),
    deductionAdjustment: toNum(e.deduction_adjustment),
    totalDeduction: toNum(e.total_deduction),
    netPay: toNum(e.net_pay),
  };
}

const joinName = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

/* ── Profile photo (private file, same source as employee-media) ───────── */

function useMyFile(fileType: "profile-image" | "signature", enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!enabled) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    (async () => {
      const token = localStorage.getItem("adminSessionActive");
      if (!token) return;
      const res = await fetch(`/api/admin/my-profile/files/${fileType}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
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
  }, [fileType, enabled]);

  return url;
}

/* ── Small animated pieces ─────────────────────────────────────────────── */

function AnimatedNumber({
  value,
  duration = 1,
}: {
  value: number;
  duration?: number;
}) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString("en-US"));
  useEffect(() => {
    const controls = animate(mv, value, { duration, ease: "easeOut" });
    return () => controls.stop();
  }, [value, duration, mv]);
  return <motion.span>{text}</motion.span>;
}

function ProgressRing({ value, size = 64 }: { value: number; size?: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden="true" className="-rotate-90" viewBox="0 0 64 64">
        <circle
          cx="32"
          cy="32"
          fill="none"
          r={r}
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="6"
        />
        <motion.circle
          cx="32"
          cy="32"
          fill="none"
          r={r}
          stroke="url(#profileRing)"
          strokeDasharray={c}
          strokeLinecap="round"
          strokeWidth="6"
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 1.3, ease: "easeOut", delay: 0.4 }}
        />
        <defs>
          <linearGradient id="profileRing" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#9CC4F5" />
            <stop offset="100%" stopColor="#F7C948" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums text-white">
        {value}%
      </span>
    </div>
  );
}

/* ── ID badge (hangs on a lanyard, tilts with the pointer, flips on click) ─ */

type BadgeData = {
  name: string;
  position?: string;
  department?: string;
  idNumber: string;
  photo?: string | null;
  signature?: string | null;
  address?: string;
  sss?: string;
  philhealth?: string;
  pagibig?: string;
  tin?: string;
  emergencyName?: string;
  emergencyMobile?: string;
  initials: string;
  hired: string;
  type: string;
  status?: string;
  email?: string;
};

const FACE = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
} as const;

function BadgePhoto({
  photo,
  initials,
  className,
}: {
  photo?: string | null;
  initials: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  return (
    <div
      className={`overflow-hidden bg-gradient-to-br from-[#2E73CF] to-[#041E3E] ${className}`}
    >
      {photo && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          className="h-full w-full object-cover"
          src={photo}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-3xl font-bold text-white">
          {initials}
        </span>
      )}
    </div>
  );
}

function hexPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

// Hexagon + circuit pattern like the printed ID. `flip` mirrors it for the right side.
function CircuitDecor({
  className,
  flip = false,
}: {
  className: string;
  flip?: boolean;
}) {
  const hexes: [number, number, number, "line" | "soft" | "solid"][] = [
    [14, 22, 12, "line"],
    [32, 32.4, 12, "soft"],
    [14, 43, 12, "line"],
    [32, 53.8, 12, "line"],
    [14, 64, 12, "soft"],
    [47, 12, 5, "solid"],
    [9, 92, 6, "solid"],
    [40, 80, 7, "line"],
  ];
  const lines = [
    "M 44 53.8 L 52 62 L 52 98",
    "M 14 76 L 14 104 L 24 114",
  ];
  const nodes: [number, number][] = [
    [52, 98],
    [24, 114],
  ];
  const dots: [number, number][] = [
    [4, 8],
    [50, 38],
    [26, 128],
    [44, 120],
  ];

  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
      style={{ transform: flip ? "scaleX(-1)" : undefined }}
      viewBox="0 0 56 150"
    >
      {hexes.map(([cx, cy, r, kind], i) => (
        <polygon
          fill={
            kind === "solid"
              ? "#1260B8"
              : kind === "soft"
                ? "#38A3D8"
                : "none"
          }
          fillOpacity={kind === "solid" ? 0.8 : kind === "soft" ? 0.18 : 0}
          key={i}
          points={hexPoints(cx, cy, r)}
          stroke="#38A3D8"
          strokeOpacity={kind === "solid" ? 0 : 0.7}
          strokeWidth="1.2"
        />
      ))}
      {lines.map((d) => (
        <path
          d={d}
          fill="none"
          key={d}
          stroke="#38A3D8"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.7"
          strokeWidth="1"
        />
      ))}
      {nodes.map(([cx, cy]) => (
        <circle
          cx={cx}
          cy={cy}
          fill="none"
          key={`${cx}-${cy}`}
          r="2.4"
          stroke="#38A3D8"
          strokeOpacity="0.8"
          strokeWidth="1"
        />
      ))}
      {dots.map(([cx, cy]) => (
        <circle
          cx={cx}
          cy={cy}
          fill="#38A3D8"
          fillOpacity="0.7"
          key={`d-${cx}-${cy}`}
          r="1.6"
        />
      ))}
    </svg>
  );
}

function IdBadge({ b }: { b: BadgeData }) {
  const reduce = useReducedMotion();
  const [flipped, setFlipped] = useState(false);

  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 150, damping: 18 });
  const sy = useSpring(py, { stiffness: 150, damping: 18 });
  const flipMV = useMotionValue(0);

  const rotX = useTransform(sy, [-0.5, 0.5], [10, -10]);
  const tiltY = useTransform(sx, [-0.5, 0.5], [-14, 14]);
  const rotY = useTransform(
    [tiltY, flipMV],
    (latest: number[]) => latest[0] + latest[1],
  );
  const gx = useTransform(sx, [-0.5, 0.5], [0, 100]);
  const gy = useTransform(sy, [-0.5, 0.5], [0, 100]);
  const glare = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,0.45), transparent 55%)`;
  const holoX = useTransform(sx, [-0.5, 0.5], ["0%", "100%"]);

  const toggle = () => {
    const next = !flipped;
    setFlipped(next);
    if (reduce) flipMV.set(next ? 180 : 0);
    else
      animate(flipMV, next ? 180 : 0, {
        duration: 0.8,
        ease: [0.45, 0.05, 0.25, 1],
      });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  };

  const nameSize = Math.max(
    10,
    Math.min(15, Math.floor((232 / (Math.max(b.name.length, 1) * 0.74)) * 2) / 2),
  );

  const overlays = (
    <>
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 mix-blend-soft-light"
        style={{
          backgroundImage:
            "linear-gradient(115deg, transparent 20%, rgba(91,155,234,0.55) 35%, rgba(247,201,72,0.5) 50%, rgba(167,139,250,0.5) 65%, transparent 80%)",
          backgroundSize: "260% 100%",
          backgroundPositionX: holoX,
        }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mix-blend-overlay"
        style={{ background: glare }}
      />
    </>
  );

  return (
    <div className="flex flex-col items-center">
      {/* Lanyard + badge sway together */}
      <motion.div
        className="flex flex-col items-center"
        style={{ transformOrigin: "50% 0%" }}
        animate={reduce ? undefined : { rotate: [-1.4, 1.4, -1.4] }}
        transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
      >
        {/* strap */}
        <div
          aria-hidden="true"
          className="relative h-16 w-6 bg-gradient-to-b from-[#5B9BEA] to-[#2E73CF] shadow-md"
        >
          <span className="absolute inset-y-0 left-1 w-px bg-white/30" />
          <span className="absolute inset-y-0 right-1 w-px bg-white/30" />
        </div>
        {/* clip */}
        <div
          aria-hidden="true"
          className="z-10 -mb-3 h-6 w-8 rounded-md bg-gradient-to-b from-slate-100 via-slate-300 to-slate-400 shadow-md ring-1 ring-black/10"
        />

        <div style={{ perspective: 1100 }}>
          <motion.div
            aria-label="Employee ID badge. Press to flip."
            aria-pressed={flipped}
            className="relative h-[480px] w-[264px] cursor-pointer select-none rounded-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9CC4F5] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B2A5B]"
            role="button"
            style={{
              rotateX: reduce ? 0 : rotX,
              rotateY: reduce ? flipMV : rotY,
              transformStyle: "preserve-3d",
            }}
            tabIndex={0}
            onClick={toggle}
            onKeyDown={onKey}
            onPointerLeave={() => {
              px.set(0);
              py.set(0);
            }}
            onPointerMove={(e) => {
              if (reduce) return;
              const r = e.currentTarget.getBoundingClientRect();
              px.set((e.clientX - r.left) / r.width - 0.5);
              py.set((e.clientY - r.top) / r.height - 0.5);
            }}
          >
            {/* Front */}
            <div
              className="absolute inset-0 overflow-hidden rounded-[28px] bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-black/5"
              style={FACE}
            >
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-1.5 z-20 h-2.5 w-14 -translate-x-1/2 rounded-full bg-slate-300 shadow-inner"
              />

              <CircuitDecor className="absolute left-0 top-[84px] h-[150px] w-14" />
              <CircuitDecor
                flip
                className="absolute right-0 top-[310px] h-[110px] w-10"
              />

              <div className="relative flex h-full flex-col items-center px-5 pb-[68px] pt-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt="Infinitech Advertising Corporation"
                  className="w-24"
                  src="/infinitech-logo.png"
                />

                <BadgePhoto
                  className="mt-3 h-[120px] w-[136px] border-2 border-black"
                  initials={b.initials}
                  photo={b.photo}
                />

                <h2
                  className={`mt-2.5 w-full truncate text-center font-bold uppercase leading-snug text-[#041E3E] ${SERIF}`}
                  style={{ fontSize: nameSize }}
                >
                  {b.name}
                </h2>
                {b.position && (
                  <p className="mt-0.5 line-clamp-1 text-center text-xs font-bold text-slate-700">
                    {b.position}
                  </p>
                )}
                <p className="mt-3 text-center font-mono text-base font-bold tracking-[0.14em] text-[#0B2A5B]">
                  ID NO. {b.idNumber || "—"}
                </p>

                <div className="mt-auto w-full px-5 pt-3">
                  <div className="flex h-10 items-end justify-center">
                    {b.signature && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        alt="Employee signature"
                        className="max-h-10 max-w-full object-contain mix-blend-multiply"
                        src={b.signature}
                      />
                    )}
                  </div>
                  <div className="border-t border-slate-800" />
                  <p className="mt-1 text-center text-[9px] font-semibold text-slate-700">
                    Employee&apos;s Signature
                  </p>
                </div>
              </div>

              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-[#1260B8] [clip-path:polygon(0_35%,65%_100%,0_100%)]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-[#0B2A5B] [clip-path:polygon(25%_100%,100%_20%,100%_100%)]"
              />
              {overlays}
            </div>

            {/* Back */}
            <div
              className="absolute inset-0 overflow-hidden rounded-[28px] bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-black/5"
              style={{ ...FACE, transform: "rotateY(180deg)" }}
            >
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-1.5 z-20 h-2.5 w-14 -translate-x-1/2 rounded-full bg-slate-300 shadow-inner"
              />

              <div className="flex h-full flex-col px-6 pb-[68px] pt-8 text-[#041E3E]">
                <p className="text-[10px] font-bold">Personal Details</p>
                <p className="mt-1 text-[9px] font-semibold">
                  Residential Address:
                </p>
                <p className="line-clamp-3 text-[9px] leading-[13px] text-slate-700">
                  {b.address || "—"}
                </p>

                <dl className="mt-3 space-y-0.5 text-[9px]">
                  {[
                    ["SSS No.", b.sss],
                    ["Philhealth No.", b.philhealth],
                    ["Pag-ibig No.", b.pagibig],
                    ["Tin No.", b.tin],
                  ].map(([k, v]) => (
                    <div className="flex" key={k}>
                      <dt className="w-[74px] shrink-0 font-bold">{k}</dt>
                      <dd className="min-w-0 break-words text-slate-700">
                        : {v || "—"}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-3 text-center">
                  <p className="text-[9px] font-semibold">
                    Contact Person in case of Emergency
                  </p>
                  <p className="mt-1.5 text-[9px] font-bold">
                    {b.emergencyName || "—"}
                  </p>
                  <p className="text-[9px] font-bold tracking-wide">
                    {b.emergencyMobile || "—"}
                  </p>
                </div>

                <p className="mt-3 text-[8px] leading-[11px] text-slate-700">
                  This is issued by this company form properly identification of
                  the employee hereon. This card remains the property of the
                  company and must be surrendered upon registration or
                  termination of service.
                </p>

                <div className="mt-auto pt-3 text-center">
                  <div className="h-6" />
                  <p className="text-[10px] font-extrabold uppercase">
                    Angelle S. Sarmiento
                  </p>
                  <div className="mx-auto mt-0.5 w-32 border-t border-slate-800" />
                  <p className="text-[9px] font-semibold">
                    Chief Executive Officer
                  </p>
                  <p className="mt-2 text-[9px] font-extrabold uppercase text-[#1260B8]">
                    Infinitech Advertising Corporation
                  </p>
                  <p className="text-[8px] text-slate-700">
                    Unit 311, Campos Rueda Bldg., Urban Ave., Makati City
                  </p>
                  <p className="text-[8px] text-slate-700">(02) 7001-6157</p>
                </div>
              </div>

              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-[#1260B8] [clip-path:polygon(0_35%,65%_100%,0_100%)]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-16 bg-[#0B2A5B] [clip-path:polygon(25%_100%,100%_20%,100%_100%)]"
              />
              {overlays}
            </div>
          </motion.div>
        </div>
      </motion.div>

      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-[#9CC4F5]/80">
        <RotateCw aria-hidden="true" className="h-3 w-3" />
        Tilt it. Click to flip.
      </p>
    </div>
  );
}

/* ── Cards & rows ──────────────────────────────────────────────────────── */

const TONE = {
  blue: { bar: "bg-blue-500", icon: "bg-blue-50 text-blue-600" },
  violet: { bar: "bg-violet-500", icon: "bg-violet-50 text-violet-600" },
  emerald: { bar: "bg-emerald-500", icon: "bg-emerald-50 text-emerald-600" },
  amber: { bar: "bg-amber-500", icon: "bg-amber-50 text-amber-600" },
  rose: { bar: "bg-rose-500", icon: "bg-rose-50 text-rose-600" },
  cyan: { bar: "bg-cyan-500", icon: "bg-cyan-50 text-cyan-600" },
} as const;

function Panel({
  title,
  icon: Icon,
  bar,
  iconClass,
  children,
  className = "",
  index = 0,
  action,
}: {
  title: string;
  icon: LucideIcon;
  bar: string;
  iconClass: string;
  children: ReactNode;
  className?: string;
  index?: number;
  action?: ReactNode;
}) {
  return (
    <motion.section
      className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md ${className}`}
      initial={{ opacity: 0, y: 18 }}
      transition={{ duration: 0.45, delay: index * 0.06, ease: "easeOut" }}
      viewport={{ once: true, margin: "-40px" }}
      whileInView={{ opacity: 1, y: 0 }}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1 ${bar}`}
      />
      <div className="mb-4 flex items-center gap-2.5">
        <span
          className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconClass}`}
        >
          <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
        </span>
        <h3 className={`flex-1 text-base font-bold text-[#041E3E] ${SERIF}`}>
          {title}
        </h3>
        {action}
      </div>
      {children}
    </motion.section>
  );
}

function InfoRow({
  label,
  value,
  href,
  copy = false,
  masked = false,
}: {
  label: string;
  value?: string | null;
  href?: string;
  copy?: boolean;
  masked?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const content = value && value.trim() !== "" ? value : "—";
  const isPending = content === PENDING_LABEL;

  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Unable to copy.");
    }
  };

  return (
    <div className="group/row min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
        {label}
      </p>
      <div className="mt-0.5 flex items-center gap-1.5">
        {isPending ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600 ring-1 ring-red-200">
            <AlertCircle aria-hidden="true" className="h-3 w-3" />
            Pending
          </span>
        ) : masked ? (
          <span
            aria-label="Hidden"
            className="select-none text-sm font-semibold tracking-widest text-slate-400"
          >
            ₱ ••••••
          </span>
        ) : href && content !== "—" ? (
          <a
            className="truncate text-sm font-medium text-[#0F55AB] hover:underline"
            href={href}
          >
            {content}
          </a>
        ) : (
          <p className="break-words text-sm font-medium text-slate-800">
            {content}
          </p>
        )}
        {copy && !isPending && content !== "—" && (
          <button
            aria-label={`Copy ${label}`}
            className="rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 group-hover/row:opacity-100"
            type="button"
            onClick={doCopy}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
      <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {children}
    </p>
  );
}

function GlassTile({
  label,
  children,
  delay = 0,
}: {
  label: string;
  children: ReactNode;
  delay?: number;
}) {
  return (
    <motion.div
      className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.5, ease: "easeOut" }}
      whileHover={{ y: -3, backgroundColor: "rgba(255,255,255,0.16)" }}
    >
      <p className="text-[10px] font-semibold uppercase tracking-widest text-[#9CC4F5]">
        {label}
      </p>
      {children}
    </motion.div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function EmployeeProfileView() {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ProfileTab>("profile");
  const [showSalary, setShowSalary] = useState(false);

  const [documents, setDocuments] = useState<DocumentsData | null>(null);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [downloadingUrl, setDownloadingUrl] = useState<string | null>(null);
  const documentsRequestedRef = useRef(false);

  // Payroll tab
  const [payslips, setPayslips] = useState<MyPayslip[] | null>(null);
  const [payslipsLoading, setPayslipsLoading] = useState(false);
  const [openSlip, setOpenSlip] = useState<PayslipData | null>(null);
  const payslipsRequestedRef = useRef(false);

  // 13th month tab
  const [thirteenth, setThirteenth] = useState<MyThirteenth[] | null>(null);
  const thirteenthRequestedRef = useRef(false);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const token = localStorage.getItem("adminSessionActive");
        const response = await fetch("/api/admin/my-profile", {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            data?.message || "Unable to load your employee record.",
          );
        }
        if (active) setEmployee((data?.data ?? data) as Employee);
      } catch (e) {
        const message =
          e instanceof Error ? e.message : "Unable to load your profile.";
        if (active) setError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Documents load once, the first time the Documents tab is opened.
  // A ref (not state) guards against double fetching, so the request is
  // never cancelled by an effect re-run.
  useEffect(() => {
    if (tab !== "documents" || documentsRequestedRef.current) return;
    documentsRequestedRef.current = true;

    void (async () => {
      setDocumentsLoading(true);
      try {
        const token = localStorage.getItem("adminSessionActive");
        const response = await fetch("/api/admin/my-documents", {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data?.message || "Unable to load your documents.");
        }
        setDocuments((data?.data ?? {}) as DocumentsData);
      } catch (e) {
        setDocuments({});
        toast.error(
          e instanceof Error ? e.message : "Unable to load your documents.",
        );
      } finally {
        setDocumentsLoading(false);
      }
    })();
  }, [tab]);

  // Payslips load once, the first time the Payroll tab is opened.
  useEffect(() => {
    if (tab !== "payroll" || payslipsRequestedRef.current) return;
    payslipsRequestedRef.current = true;

    void (async () => {
      setPayslipsLoading(true);
      try {
        const token = localStorage.getItem("adminSessionActive");
        const response = await fetch("/api/admin/my-payslips", {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data?.message || "Unable to load your payslips.");
        }
        setPayslips((data?.data ?? []) as MyPayslip[]);
      } catch (e) {
        setPayslips([]);
        toast.error(
          e instanceof Error ? e.message : "Unable to load your payslips.",
        );
      } finally {
        setPayslipsLoading(false);
      }
    })();
  }, [tab]);

  // 13th month loads once, the first time its tab is opened.
  useEffect(() => {
    if (tab !== "thirteenth" || thirteenthRequestedRef.current) return;
    thirteenthRequestedRef.current = true;

    void (async () => {
      try {
        const token = localStorage.getItem("adminSessionActive");
        const response = await fetch("/api/admin/my-13th-month", {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data?.message || "Unable to load your 13th month.");
        }
        setThirteenth((data?.data ?? []) as MyThirteenth[]);
      } catch (e) {
        setThirteenth([]);
        toast.error(
          e instanceof Error ? e.message : "Unable to load your 13th month.",
        );
      }
    })();
  }, [tab]);

  // Close the payslip preview with Escape.
  useEffect(() => {
    if (!openSlip) return;
    const onKey = (ev: globalThis.KeyboardEvent) => {
      if (ev.key === "Escape") setOpenSlip(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSlip]);

  const photoUrl = useMyFile("profile-image", !!employee);
  const signatureUrl = useMyFile("signature", !!employee);

  // Saved payslips as ready-to-render slips, newest first.
  const slips = useMemo(() => {
    if (!employee || !payslips) return [];
    const e = employee as any;
    const name = getFullName(employee);
    return payslips
      .map((p) => ({ p, slip: toPayslip(p, String(e.id_number ?? ""), name) }))
      .sort(
        (a, b) =>
          b.p.year - a.p.year ||
          b.p.month - a.p.month ||
          (b.p.cutoff === "1-15" ? 0 : 1) - (a.p.cutoff === "1-15" ? 0 : 1),
      );
  }, [employee, payslips]);

  // Downloads straight from the tab: no redirect to another page.
  const handleDownload = async (url: string, fallbackName: string) => {
    setDownloadingUrl(url);
    try {
      const token = localStorage.getItem("adminSessionActive");
      const response = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => null);
        throw new Error(err?.message || "Failed to download the document.");
      }

      const disposition = response.headers.get("Content-Disposition") ?? "";
      const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
      const plain = /filename="?([^";]+)"?/i.exec(disposition);
      const filename = match
        ? decodeURIComponent(match[1])
        : (plain?.[1] ?? fallbackName);

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");

      a.href = objectUrl;
      a.download = filename;
      a.click();
      window.URL.revokeObjectURL(objectUrl);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Failed to download the document.",
      );
    } finally {
      setDownloadingUrl(null);
    }
  };

  // Performance appraisal: built in the browser from the saved evaluation.
  const handleAppraisalDownload = async (item: DocumentItem) => {
    if (!item.evaluation) return;
    const key = `appraisal-${item.id}`;
    setDownloadingUrl(key);
    try {
      await downloadAppraisalDocx(item.evaluation);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Failed to generate the document.",
      );
    } finally {
      setDownloadingUrl(null);
    }
  };

  const countOf = useCallback(
    (t: ProfileTab): number | null => {
      if (t === "documents")
        return documents
          ? Object.values(documents).reduce(
              (n, list) => n + (list?.length ?? 0),
              0,
            )
          : null;
      if (t === "payroll") return payslips ? payslips.length : null;
      if (t === "thirteenth") return thirteenth ? thirteenth.length : null;
      return null;
    },
    [documents, payslips, thirteenth],
  );

  /* ── Loading / error ── */

  if (loading) {
    return (
      <div className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="h-[520px] animate-pulse rounded-3xl bg-gradient-to-br from-[#0B2A5B]/80 to-[#1260B8]/60 lg:h-[500px]" />
        <div className="h-12 w-72 animate-pulse rounded-full bg-slate-200" />
        <div className="grid gap-4 md:grid-cols-6">
          <div className="h-44 animate-pulse rounded-2xl bg-slate-100 md:col-span-4" />
          <div className="h-44 animate-pulse rounded-2xl bg-slate-100 md:col-span-2" />
        </div>
      </div>
    );
  }

  if (error || !employee) {
    return (
      <div className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          {error ??
            "Your account isn't linked to an employee record yet. Please contact HR."}
        </div>
      </div>
    );
  }

  /* ── Derived values ── */

  const e = employee as any;
  const fullName = getFullName(employee);
  const firstName = String(e.first_name ?? "").trim();
  const initials =
    `${(e.first_name ?? "").charAt(0)}${(e.last_name ?? "").charAt(0)}`.toUpperCase() ||
    "?";
  const address = [
    e.house_number,
    e.street,
    e.village || e.subdivision,
    e.barangay,
    e.city_municipality,
    e.province,
    e.region,
    e.zip_code,
  ]
    .filter(Boolean)
    .join(", ");

  const tenure = tenureInfo(e.date_hired);
  const birthdayToday = isBirthdayToday(e.birthday);
  const typeLabel = e.is_regular ? "Regular" : "Probationary";

  // Profile completeness: IDs and contact details HR still needs.
  const idChecks = [
    e.sss_number,
    e.philhealth_number,
    e.pagibig_number,
    e.tin_number,
  ];
  const checks = [
    ...idChecks,
    e.mobile_number,
    e.email_address,
    e.emergency_contact_name,
    e.emergency_contact_mobile_number,
    e.birthday,
    address,
  ];
  const completeness = Math.round(
    (checks.filter(Boolean).length / checks.length) * 100,
  );
  const pendingIds = idChecks.filter((v) => !v).length;

  const badge: BadgeData = {
    name: fullName,
    position: e.position,
    department: e.department,
    idNumber: String(e.id_number ?? ""),
    photo: photoUrl,
    signature: signatureUrl,
    address,
    sss: e.sss_number,
    philhealth: e.philhealth_number,
    pagibig: e.pagibig_number,
    tin: e.tin_number,
    emergencyName: e.emergency_contact_name,
    emergencyMobile: formatMobileNumber(e.emergency_contact_mobile_number),
    initials,
    hired: formatDate(e.date_hired),
    type: typeLabel,
    status: e.status,
    email: e.email_address,
  };

  const latestSlip = slips[0];
  const sparkSlips = slips.slice(0, 8).reverse();
  const sparkMax = Math.max(1, ...sparkSlips.map((s) => s.slip.netPay));
  const years = Array.from(new Set(slips.map((s) => s.p.year)));

  /* ── Tab content ── */

  const thirteenthTab = (
    <div className="space-y-4">
      {thirteenth === null ? (
        <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />
      ) : thirteenth.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No 13th month data available yet.
        </div>
      ) : (
        [...thirteenth]
          .sort((a, b) => b.year - a.year)
          .map(({ year, slots: cutoffs }) => {
            const amountOf = (month: number, cutoff: "1-15" | "16-30") =>
              toNum(
                cutoffs.find((s) => s.month === month && s.cutoff === cutoff)
                  ?.amount,
              );
            const total = round2(
              cutoffs.reduce((sum, s) => sum + toNum(s.amount), 0),
            );

            return (
              <Panel
                bar={TONE.amber.bar}
                icon={Gift}
                iconClass={TONE.amber.icon}
                key={year}
                title={`13th Month ${year}`}
              >
                <div className="mb-4 rounded-xl bg-gradient-to-br from-[#041E3E] to-[#1260B8] p-4 text-white">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-[#9CC4F5]">
                    Pro-rated 13th month so far
                  </p>
                  <p className={`text-3xl font-bold tabular-nums ${SERIF}`}>
                    {peso(round2(total / 12))}
                  </p>
                  <p className="text-xs text-white/70">{peso(total)} ÷ 12</p>
                </div>

                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-xs text-slate-500">
                      <th className="py-1 text-left">Month</th>
                      <th className="py-1 text-right">1-15</th>
                      <th className="py-1 text-right">16-end</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MONTHS.map((m, i) => (
                      <tr className="border-t border-slate-100" key={m}>
                        <td className="py-1.5 text-slate-700">{m.slice(0, 3)}</td>
                        {(["1-15", "16-30"] as const).map((cutoff) => {
                          const amount = amountOf(i + 1, cutoff);
                          return (
                            <td className="py-1.5 text-right" key={cutoff}>
                              {amount === 0 ? "—" : peso(amount)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            );
          })
      )}

      <Note>
        Amounts may change until HR/Accounting finalizes them. If something looks
        wrong, please contact HR.
      </Note>
    </div>
  );

  const profileTab = (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
      <Panel
        bar={TONE.blue.bar}
        className="md:col-span-4"
        icon={Briefcase}
        iconClass={TONE.blue.icon}
        index={0}
        title="Employment"
      >
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
          <InfoRow label="Department" value={e.department} />
          <InfoRow label="Position" value={e.position} />
          <InfoRow label="Date Hired" value={formatDate(e.date_hired)} />
          <InfoRow label="Type" value={typeLabel} />
          {e.is_regular ? (
            <InfoRow
              label="Date Regularized"
              value={formatDate(e.regularization_date)}
            />
          ) : null}
          <InfoRow label="Status" value={e.status} />
        </div>
      </Panel>

      <Panel
        action={
          <button
            aria-label={showSalary ? "Hide salary" : "Show salary"}
            aria-pressed={showSalary}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            type="button"
            onClick={() => setShowSalary((v) => !v)}
          >
            {showSalary ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        }
        bar={TONE.emerald.bar}
        className="md:col-span-2"
        icon={Banknote}
        iconClass={TONE.emerald.icon}
        index={1}
        title="Salary"
      >
        <div className="space-y-3">
          <InfoRow
            label="Basic Salary"
            masked={!showSalary}
            value={formatCurrency(e.salary)}
          />
          <InfoRow
            label="De Minimis"
            masked={!showSalary}
            value={formatCurrency(e.de_minimis)}
          />
          {Array.isArray(e.allowances) &&
            e.allowances.map(
              (a: { label: string; amount: unknown }, i: number) => (
                <InfoRow
                  key={`${a.label}-${i}`}
                  label={a.label}
                  masked={!showSalary}
                  value={formatCurrency(a.amount as string | number)}
                />
              ),
            )}
          {!showSalary && (
            <p className="text-[11px] text-slate-400">
              Hidden for privacy. Tap the eye to show.
            </p>
          )}
        </div>
      </Panel>

      <Panel
        bar={TONE.violet.bar}
        className="md:col-span-3"
        icon={CreditCard}
        iconClass={TONE.violet.icon}
        index={2}
        title="Government IDs"
      >
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <InfoRow copy label="SSS" value={e.sss_number || PENDING_LABEL} />
          <InfoRow
            copy
            label="PhilHealth"
            value={e.philhealth_number || PENDING_LABEL}
          />
          <InfoRow
            copy
            label="Pag-IBIG"
            value={e.pagibig_number || PENDING_LABEL}
          />
          <InfoRow copy label="TIN" value={e.tin_number || PENDING_LABEL} />
        </div>
      </Panel>

      <Panel
        bar={TONE.cyan.bar}
        className="md:col-span-3"
        icon={Phone}
        iconClass={TONE.cyan.icon}
        index={3}
        title="Contact"
      >
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
          <InfoRow
            href={
              e.mobile_number
                ? `tel:${String(e.mobile_number).replace(/[^\d+]/g, "")}`
                : undefined
            }
            label="Mobile"
            value={formatMobileNumber(e.mobile_number)}
          />
          <InfoRow
            href={e.email_address ? `mailto:${e.email_address}` : undefined}
            label="Email"
            value={e.email_address}
          />
          <InfoRow label="Emergency Contact" value={e.emergency_contact_name} />
          <InfoRow
            href={
              e.emergency_contact_mobile_number
                ? `tel:${String(e.emergency_contact_mobile_number).replace(/[^\d+]/g, "")}`
                : undefined
            }
            label="Emergency Mobile"
            value={formatMobileNumber(e.emergency_contact_mobile_number)}
          />
        </div>
      </Panel>

      <Panel
        bar={TONE.rose.bar}
        className="md:col-span-2"
        icon={UserRound}
        iconClass={TONE.rose.icon}
        index={4}
        title="Personal"
      >
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <InfoRow label="Birthday" value={formatDate(e.birthday)} />
          <InfoRow label="Gender" value={e.gender} />
          <InfoRow label="Civil Status" value={e.civil_status} />
          <InfoRow label="Birthplace" value={e.birthplace} />
        </div>
      </Panel>

      <Panel
        bar={TONE.amber.bar}
        className="md:col-span-2"
        icon={Users}
        iconClass={TONE.amber.icon}
        index={5}
        title="Family"
      >
        <div className="space-y-4">
          <InfoRow
            label="Mother's Name"
            value={joinName(
              e.m_first_name,
              e.m_middle_name,
              e.m_last_name,
              e.m_suffix,
            )}
          />
          <InfoRow
            label="Father's Name"
            value={joinName(
              e.f_first_name,
              e.f_middle_name,
              e.f_last_name,
              e.f_suffix,
            )}
          />
        </div>
      </Panel>

      <Panel
        bar={TONE.blue.bar}
        className="md:col-span-2"
        icon={MapPin}
        iconClass={TONE.blue.icon}
        index={6}
        title="Address"
      >
        <InfoRow label="Home address" value={address} />
      </Panel>

      <div className="md:col-span-6">
        <Note>
          This page is view only. To update your information, please contact HR.
        </Note>
      </div>
    </div>
  );

  const documentsTab = (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {DOCUMENTS.map(
          ({ key, label, icon, iconClass, bar, emptyText }, index) => {
            const items = documents?.[key] ?? [];

            return (
              <Panel
                action={
                  !documentsLoading && documents !== null ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
                      {items.length}
                    </span>
                  ) : null
                }
                bar={bar}
                icon={icon}
                iconClass={iconClass}
                index={index}
                key={key}
                title={label}
              >
                {documentsLoading || documents === null ? (
                  <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ) : items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
                    {emptyText}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5 transition hover:border-slate-200 hover:bg-white"
                        key={item.id}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="flex h-9 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400"
                          >
                            <FileText className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-800">
                              {item.label || `#${item.id}`}
                            </p>
                            {item.date && (
                              <p className="text-xs text-slate-500">
                                {formatDate(item.date)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {item.evaluation ? (
                            /* Performance appraisal: generated in the browser */
                            <button
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
                              disabled={downloadingUrl !== null}
                              type="button"
                              onClick={() => void handleAppraisalDownload(item)}
                            >
                              {downloadingUrl === `appraisal-${item.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              DOCX
                            </button>
                          ) : item.downloads.length === 0 ? (
                            <span className="text-[11px] text-slate-400">
                              Ask HR for a copy
                            </span>
                          ) : (
                            item.downloads.map((d) => (
                              <button
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 disabled:opacity-50"
                                disabled={downloadingUrl !== null}
                                key={d.url}
                                type="button"
                                onClick={() =>
                                  handleDownload(
                                    d.url,
                                    `${item.label || label}.${d.label === "PDF" ? "pdf" : "docx"}`,
                                  )
                                }
                              >
                                {downloadingUrl === d.url ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                {d.label}
                              </button>
                            ))
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            );
          },
        )}
      </div>

      <Note>
        Documents are prepared by HR. If something is missing or needs updating,
        please contact HR.
      </Note>
    </div>
  );

  const payrollTab = (
    <div className="space-y-4">
      {payslipsLoading || payslips === null ? (
        <div className="space-y-3">
          <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : slips.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Receipt aria-hidden="true" className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-800">
            No payslips available yet
          </p>
          <p className="text-xs text-slate-500">
            They show up here once HR/Accounting issues them.
          </p>
        </div>
      ) : (
        <>
          {/* Latest net pay + recent trend */}
          <motion.div
            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#041E3E] via-[#0B2A5B] to-[#1260B8] p-5 text-white shadow-lg sm:p-6"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.16)_1px,transparent_1px)] [background-size:10px_10px]"
            />
            <div className="relative flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#9CC4F5]">
                  Latest net pay
                </p>
                <p
                  className={`mt-1 text-3xl font-bold tabular-nums sm:text-4xl ${SERIF}`}
                >
                  {peso(latestSlip.slip.netPay)}
                </p>
                <p className="mt-1 text-xs text-white/70">
                  {MONTHS[latestSlip.p.month - 1]} {periodLabel(latestSlip.p)},{" "}
                  {latestSlip.p.year}
                </p>
              </div>

              <div
                aria-label="Net pay of your recent payslips"
                className="flex h-16 items-end gap-1.5"
                role="img"
              >
                {sparkSlips.map((s, i) => {
                  const last = i === sparkSlips.length - 1;
                  return (
                    <motion.span
                      className={`w-3 rounded-t-md ${
                        last ? "bg-[#F7C948]" : "bg-white/35"
                      }`}
                      initial={{ height: 0 }}
                      animate={{
                        height: `${Math.max(12, (s.slip.netPay / sparkMax) * 100)}%`,
                      }}
                      key={`${s.p.year}-${s.p.month}-${s.p.cutoff}`}
                      title={`${MONTHS[s.p.month - 1]} ${periodLabel(s.p)}: ${peso(s.slip.netPay)}`}
                      transition={{ duration: 0.6, delay: 0.2 + i * 0.05 }}
                    />
                  );
                })}
              </div>
            </div>
          </motion.div>

          {years.map((year) => (
            <div key={year}>
              <h3
                className={`mb-2 flex items-center gap-3 text-sm font-bold text-[#041E3E] ${SERIF}`}
              >
                {year}
                <span className="h-px flex-1 bg-slate-200" />
              </h3>
              <ul className="space-y-2">
                {slips
                  .filter((s) => s.p.year === year)
                  .map(({ p, slip }, i) => (
                    <motion.li
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:shadow-md"
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      key={`${p.year}-${p.month}-${p.cutoff}`}
                      transition={{ duration: 0.35, delay: i * 0.04 }}
                    >
                      <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-[#1260B8]/10 text-[#0F55AB]">
                        <span className="text-[10px] font-bold uppercase leading-none">
                          {MONTHS[p.month - 1].slice(0, 3)}
                        </span>
                        <span className="mt-0.5 text-[11px] font-semibold leading-none">
                          {periodLabel(p)}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {MONTHS[p.month - 1]} {periodLabel(p)}, {p.year}
                        </p>
                        <p className="text-xs text-slate-500">
                          Net pay{" "}
                          <span className="font-semibold tabular-nums text-slate-800">
                            {peso(slip.netPay)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                          type="button"
                          onClick={() => setOpenSlip(slip)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                          type="button"
                          onClick={() => downloadPayslip(slip)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          PNG
                        </button>
                      </div>
                    </motion.li>
                  ))}
              </ul>
            </div>
          ))}
        </>
      )}

      <Note>
        Payslips are issued by HR/Accounting. If something looks wrong, please
        contact HR.
      </Note>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <section
        className={`${lora.variable} w-full min-w-0 space-y-6 px-4 py-5 sm:px-6 sm:py-8 lg:px-8`}
      >
        {/* Hero: badge + greeting + live stats */}
        <header className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#041E3E] via-[#0B2A5B] to-[#1260B8] text-white shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(rgba(156,196,245,0.09)_1px,transparent_1px),linear-gradient(90deg,rgba(156,196,245,0.09)_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(ellipse_at_30%_40%,black_20%,transparent_75%)]"
          />
          <motion.div
            aria-hidden="true"
            className="absolute -right-20 -top-24 -z-10 h-80 w-80 rounded-full bg-[#5B9BEA]/25 blur-3xl"
            animate={{ x: [0, 30, 0], y: [0, 20, 0], scale: [1, 1.12, 1] }}
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute -bottom-28 left-1/3 -z-10 h-72 w-72 rounded-full bg-[#F7C948]/10 blur-3xl"
            animate={{ x: [0, -26, 0], y: [0, -16, 0], scale: [1, 1.15, 1] }}
            transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
          />

          <div className="flex flex-col items-center gap-2 lg:flex-row lg:items-stretch lg:gap-10 lg:px-12">
            <div className="shrink-0 pb-6 lg:pb-8">
              <IdBadge b={badge} />
            </div>

            <div className="flex min-w-0 flex-1 flex-col justify-center gap-5 px-6 pb-8 sm:px-8 lg:px-0 lg:py-10">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
              >
                <p className="text-sm text-[#9CC4F5]">
                  {greeting()}
                  {firstName ? `, ${firstName}` : ""}
                </p>
                <h1
                  className={`mt-1 break-words text-3xl font-bold leading-tight tracking-tight sm:text-4xl ${SERIF}`}
                >
                  {fullName}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-medium">
                  {e.position && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 ring-1 ring-white/20">
                      <Briefcase aria-hidden="true" className="h-3.5 w-3.5" />
                      {e.position}
                    </span>
                  )}
                  {e.department && (
                    <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
                      {e.department}
                    </span>
                  )}
                  <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
                    {typeLabel}
                  </span>
                  {e.status && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-emerald-200 ring-1 ring-emerald-300/30">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                      {e.status}
                    </span>
                  )}
                </div>
              </motion.div>

              {(birthdayToday || tenure?.anniversaryToday) && (
                <motion.p
                  className="inline-flex w-fit items-center gap-2 rounded-full bg-gradient-to-r from-[#F7C948]/30 to-[#F7C948]/10 px-4 py-2 text-sm font-semibold text-[#FFE9A6] ring-1 ring-[#F7C948]/40"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    type: "spring",
                    stiffness: 260,
                    damping: 16,
                    delay: 0.3,
                  }}
                >
                  {birthdayToday
                    ? `🥳 Happy birthday${firstName ? `, ${firstName}` : ""}!`
                    : `🏅 Happy ${tenure?.nextYears}-year work anniversary!`}
                </motion.p>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <GlassTile delay={0.1} label="With us">
                  {tenure ? (
                    <>
                      <p
                        className={`mt-1.5 text-3xl font-bold tabular-nums ${SERIF}`}
                      >
                        <AnimatedNumber value={tenure.days} />
                      </p>
                      <p className="text-xs text-white/70">
                        days
                        {tenure.years > 0 &&
                          ` · ${tenure.years} ${tenure.years === 1 ? "yr" : "yrs"}`}
                        {` ${tenure.months} ${tenure.months === 1 ? "mo" : "mos"}`}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-2xl font-bold">—</p>
                  )}
                </GlassTile>

                <GlassTile delay={0.2} label="Next anniversary">
                  {tenure ? (
                    <>
                      <p
                        className={`mt-1.5 text-3xl font-bold tabular-nums ${SERIF}`}
                      >
                        {tenure.toNext === 0 ? (
                          "Today"
                        ) : (
                          <AnimatedNumber value={tenure.toNext} />
                        )}
                      </p>
                      <p className="text-xs text-white/70">
                        {tenure.toNext === 0 ? "🎉" : "days · "}
                        {tenure.nextDate.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                        })}{" "}
                        ({tenure.nextYears}{" "}
                        {tenure.nextYears === 1 ? "yr" : "yrs"})
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-2xl font-bold">—</p>
                  )}
                </GlassTile>

                <GlassTile delay={0.3} label="Profile">
                  <div className="mt-1.5 flex items-center gap-3">
                    <ProgressRing value={completeness} />
                    <p className="text-xs leading-5 text-white/75">
                      {pendingIds > 0
                        ? `${pendingIds} government ${pendingIds === 1 ? "ID" : "IDs"} pending`
                        : completeness === 100
                          ? "All set!"
                          : "Almost complete"}
                    </p>
                  </div>
                </GlassTile>
              </div>
            </div>
          </div>
        </header>

        {/* Tabs */}
        <div
          aria-label="Profile sections"
          className="relative inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200"
          role="tablist"
        >
          {PROFILE_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            const count = countOf(t.key);
            return (
              <button
                aria-selected={active}
                className={`relative inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                  active ? "text-white" : "text-slate-500 hover:text-slate-800"
                }`}
                key={t.key}
                role="tab"
                type="button"
                onClick={() => setTab(t.key)}
              >
                {active && (
                  <motion.span
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#0F55AB] to-[#1260B8] shadow"
                    layoutId="profile-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                  {t.label}
                  {count !== null && (
                    <span
                      className={`rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums ${
                        active
                          ? "bg-white/25 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            initial={{ opacity: 0, y: 10 }}
            key={tab}
            role="tabpanel"
            transition={{ duration: 0.2 }}
          >
            {tab === "profile"
              ? profileTab
              : tab === "documents"
                ? documentsTab
                : tab === "payroll"
                  ? payrollTab
                  : thirteenthTab}
          </motion.div>
        </AnimatePresence>

        {/* Payslip preview */}
        <AnimatePresence>
          {openSlip && (
            <motion.div
              animate={{ opacity: 1 }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
              exit={{ opacity: 0 }}
              initial={{ opacity: 0 }}
              onClick={() => setOpenSlip(null)}
            >
              <motion.div
                animate={{ opacity: 1, y: 0, scale: 1 }}
                aria-label="Payslip preview"
                aria-modal="true"
                className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
                exit={{ opacity: 0, y: 16, scale: 0.97 }}
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                role="dialog"
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                onClick={(ev) => ev.stopPropagation()}
              >
                <div className="flex items-start justify-between border-b border-slate-200 px-5 py-3">
                  <div className="min-w-0">
                    <h2
                      className={`truncate text-base font-bold text-[#041E3E] ${SERIF}`}
                    >
                      {MONTHS[openSlip.month - 1]} {periodLabel(openSlip)},{" "}
                      {openSlip.year}
                    </h2>
                    <p className="text-sm text-slate-500">{openSlip.name}</p>
                  </div>
                  <button
                    aria-label="Close"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    type="button"
                    onClick={() => setOpenSlip(null)}
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt="Payslip"
                    className="mx-auto w-full border border-slate-200 bg-white shadow-sm"
                    src={payslipDataUrl(openSlip)}
                  />
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
                  <button
                    className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
                    type="button"
                    onClick={() => setOpenSlip(null)}
                  >
                    Close
                  </button>
                  <button
                    className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#0F55AB] to-[#1260B8] px-3 py-2 text-sm font-semibold text-white shadow"
                    type="button"
                    onClick={() => downloadPayslip(openSlip)}
                  >
                    <Download className="h-4 w-4" />
                    Download PNG
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </MotionConfig>
  );
}
