"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Loader,
  Save,
  Search,
  Trash2,
  Undo2,
  Unlock,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type Employee } from "@/components/admin/employee-types";
import FinalPayHistory from "@/components/admin/final-pay-history";
import FinalPayLogs from "@/components/admin/final-pay-logs";
import { fetchPayrollEmployees } from "@/lib/api";
import {
  PAGIBIG_AMOUNT,
  philhealthEmployeeShare,
  sssEmployeeShare,
} from "@/lib/contributions";

/* ────────────────────────────────────────────────────────────────────────────
 * FINAL PAY RULES
 *   Final pay = salary computation of the LAST cut-off (up to the last working
 *               day) + pro-rated 13th month + unused leave credits.
 *
 *   Last working day   = saved on the final pay record (and synced to the END
 *                        DATE of the 13th month sheet by the backend).
 *   Last cut-off       = 1-15 if the last day is on the 1st-15th,
 *                        16-end if it is on the 16th or later.
 *
 *   Salary computation (same as the final pay sheet: the WHOLE last cut-off)
 *     Basic pay        = monthly rate / 2 (full cut-off)
 *     De minimis       = de minimis / 2 (full cut-off)
 *     Daily rate       = (monthly rate + de minimis) / working days of month
 *     Meal allowance   = (working days of the cut-off - LWOP days, whole days)
 *                        x meal rate
 *     Communication    = "load" allowance, 2nd cut-off (16-30) only
 *     Overtime         = hourly x 125% x hours
 *     Rest day         = same formula as Payroll
 *     Tardiness        = hourly x minutes / 60
 *     LWOP             = daily rate x LWOP days
 *     OT / tardiness / LWOP are AUTO from the submitted Timekeeping (editable).
 *
 *   Contributions
 *     Last day in 1-15  -> PhilHealth + Pag-IBIG (normal 1st cut-off) and the
 *                          SSS is ADDED (it is normally taken on the 16-30).
 *     Last day in 16-30 -> SSS only (PhilHealth + Pag-IBIG were already taken
 *                          on the 1st cut-off).
 *     Each one has an on/off checkbox.
 *
 *   Pro-rated 13th month = (every cut-off of the year up to the last cut-off) / 12
 *     manual amount > saved payroll amount > computed from this final pay.
 *
 *   Unused leave credits = daily rate (not rounded) x unused leave days
 *     Days are AUTO from the Leave Credits page (remaining credits of the
 *     year) when the field is blank. 0 if already converted to cash, or if
 *     not yet eligible on the last working day. Type a number to override.
 *
 *   SAVING
 *     Save draft = stored in the database, still editable.
 *     Finalize   = locked (view only). Unlock needs a reason. All actions are
 *                  recorded in History (snapshots) and in Logs (who changed
 *                  what: before -> after).
 * ──────────────────────────────────────────────────────────────────────────── */

const API = "/api/admin/thirteenth-month";
const FINAL_API = "/api/admin/final-pay";
const TIMEKEEPING_URL = "/api/admin/timekeeping";
const LEAVE_CREDITS_URL = "/api/admin/leave-credits";

const COMPANY_NAME = "ABIC REALTY CORPORATION";
const COMPANY_ADDRESS =
  "Unit 202, Campos Rueda Building, Urban Ave. Makati City";

const HOURS_PER_DAY = 8;
const OT_MULTIPLIER = 1.25;
const REST_DAY_MULTIPLIER = 1.3;
const REST_DAY_EXCESS_MULTIPLIER = 1.69;
const BASE_WORKING_DAYS = 22;

type Cutoff = "1-15" | "16-30";
type View = "form" | "slip";
type Tab = "final" | "history" | "logs";
type StatusMode = "all" | "inactive" | "active";
type ThirteenthSource = "manual" | "payroll" | "computed";

// True while the selected final pay is finalized (read-only look).
const LockedContext = createContext(false);

type PayrollSlot = {
  employee_id: number;
  month: number;
  cutoff: Cutoff;
  amount: number;
};
type ManualSlot = PayrollSlot;
type MetaRow = {
  employee_id: number;
  start_date: string | null;
  end_date: string | null;
  remarks: string | null;
};
type ServerData = {
  payroll: PayrollSlot[];
  manual: ManualSlot[];
  meta: MetaRow[];
};
const EMPTY_DATA: ServerData = { payroll: [], manual: [], meta: [] };

// Typed by hand. Blank OT / tardiness / LWOP = automatic from timekeeping.
type FinalInput = {
  otHours: string;
  restDayHours: string;
  tardinessMinutes: string;
  lwopDays: string;
  unusedLeaveDays: string;
  sssLoan: string;
  pagibigLoan: string;
  liabilities: string;
  thirteenthOverride: string;
  // Blank = automatic from the contribution tables.
  sssAmount: string;
  philhealthAmount: string;
  sssOff: boolean;
  philhealthOff: boolean;
  pagibigOff: boolean;
};

const emptyInput = (): FinalInput => ({
  otHours: "",
  restDayHours: "",
  tardinessMinutes: "",
  lwopDays: "",
  unusedLeaveDays: "",
  sssLoan: "",
  pagibigLoan: "",
  liabilities: "",
  thirteenthOverride: "",
  sssAmount: "",
  philhealthAmount: "",
  sssOff: false,
  philhealthOff: false,
  pagibigOff: false,
});

// A final pay row as the backend returns it.
type SavedFinalPay = {
  id: number;
  employee_id: number;
  status: "draft" | "final";
  last_working_day: string;
  ot_hours: number;
  rest_day_hours: number;
  tardiness_minutes: number;
  lwop_days: number;
  unused_leave_days: number;
  sss_loan: number;
  pagibig_loan: number;
  liabilities: number;
  thirteenth_override: number | null;
  sss_off: boolean;
  philhealth_off: boolean;
  pagibig_off: boolean;
  basic_pay: number;
  de_minimis: number;
  overtime: number;
  rest_day: number;
  meal_allowance: number;
  communication_allowance: number;
  prorated_13th: number;
  unused_leave: number;
  gross_pay: number;
  tardiness: number;
  lwop: number;
  sss: number;
  pagibig: number;
  philhealth: number;
  total_deduction: number;
  net_pay: number;
};

const blank = (v: number) => (v ? String(v) : "");

// A saved 0 for OT / tardiness / LWOP stays "0" so it does not fall back to auto.
const fromSaved = (s: SavedFinalPay): FinalInput => ({
  otHours: String(s.ot_hours),
  restDayHours: blank(s.rest_day_hours),
  tardinessMinutes: String(s.tardiness_minutes),
  lwopDays: String(s.lwop_days),
  unusedLeaveDays: blank(s.unused_leave_days),
  sssLoan: blank(s.sss_loan),
  pagibigLoan: blank(s.pagibig_loan),
  liabilities: blank(s.liabilities),
  thirteenthOverride:
    s.thirteenth_override === null ? "" : String(s.thirteenth_override),
  // Keep the saved contribution (e.g. a typed 900) when the draft is reopened.
  sssAmount: blank(s.sss),
  philhealthAmount: blank(s.philhealth),
  sssOff: s.sss_off,
  philhealthOff: s.philhealth_off,
  pagibigOff: s.pagibig_off,
});

// ── Timekeeping (read-only) ──
type TkBatchLite = { id: number; start_date: string; end_date: string };
type TkRecord = {
  employee_number: string;
  date: string;
  overtime_minutes?: number | string;
  no_of_days: number | string;
  grace_deduction: number | string;
  is_leave: boolean | number | string;
};
type TkState = {
  status: "loading" | "ready" | "none" | "error";
  records: TkRecord[];
};

// ── Leave credits (read-only, from the Leave Credits page) ──
type LeaveCreditRow = {
  id: number;
  eligible: boolean;
  eligible_on: string;
  credits: number;
  used: number;
  remaining: number;
  conversion: { amount: number; converted_at: string | null } | null;
};
type LeaveCreditState = {
  status: "loading" | "ready" | "none" | "error";
  row: LeaveCreditRow | null;
};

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

// The 24 cut-offs of the year, in order.
const SLOTS: { month: number; cutoff: Cutoff }[] = Array.from(
  { length: 12 },
  (_, i) => [
    { month: i + 1, cutoff: "1-15" as Cutoff },
    { month: i + 1, cutoff: "16-30" as Cutoff },
  ],
).flat();

// ── helpers ──
const num = (value: unknown): number => {
  const n = parseFloat(String(value ?? "").replace(/,/g, ""));

  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const money = (n: number, blankZero = false) =>
  blankZero && n === 0
    ? "—"
    : n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const pad2 = (n: number) => String(n).padStart(2, "0");
const dateOnly = (v: string | null | undefined) => String(v ?? "").slice(0, 10);
const truthy = (v: unknown) =>
  v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true";

const isActive = (e: Employee) =>
  String(e.status).trim().toLowerCase() === "active";

const getPayrollName = (e: Employee) => {
  const x = e as any;
  const given = [x.first_name, x.middle_name, x.suffix]
    .filter(Boolean)
    .join(" ");

  return [x.last_name, given].filter(Boolean).join(", ") || "—";
};

// Same hidden list as the payroll page (the owner).
const HIDDEN_EMPLOYEES = ["sarmiento, angelle samson"];
const isHidden = (e: Employee) =>
  HIDDEN_EMPLOYEES.includes(getPayrollName(e).trim().toLowerCase());

// Same "fixed" rule as the payroll page (no timekeeping deductions).
const LEGACY_FIXED_EMPLOYEES = ["hanna kaye", "de guia"];
const isFixed = (e: Employee): boolean => {
  const flag = (e as any).is_fixed;

  if (flag !== null && flag !== undefined) return truthy(flag);

  const name = getPayrollName(e).toLowerCase();

  return LEGACY_FIXED_EMPLOYEES.every((part) => name.includes(part));
};

const findAllowance = (e: Employee, keyword: string): number => {
  const list = (e.allowances ?? []) as { label: string; amount: unknown }[];
  const match = list.find((a) =>
    String(a.label ?? "")
      .toLowerCase()
      .includes(keyword),
  );

  return match ? num(match.amount) : 0;
};

const lastDayOfMonth = (year: number, month: number) =>
  new Date(year, month, 0).getDate();

const cutoffLabel = (year: number, month: number, c: Cutoff): string =>
  c === "1-15" ? "1-15" : `16-${lastDayOfMonth(year, month)}`;

const slotKey = (id: number, month: number, cutoff: Cutoff) =>
  `${id}|${month}|${cutoff}`;

// Working days of a month: 22 for every month, only February is reduced.
const workingDaysInMonth = (year: number, month: number): number => {
  if (month !== 2) return BASE_WORKING_DAYS;

  const last = new Date(year, 2, 0).getDate();
  let count = 0;

  for (let d = 1; d <= last; d++) {
    const dow = new Date(year, 1, d).getDay();

    if (dow !== 0 && dow !== 6) count++;
  }

  return count;
};

// Mon–Fri between two days of the same month (inclusive).
const countWeekdays = (
  year: number,
  month: number,
  fromDay: number,
  toDay: number,
): number => {
  let count = 0;

  for (let d = fromDay; d <= toDay; d++) {
    const dow = new Date(year, month - 1, d).getDay();

    if (dow !== 0 && dow !== 6) count++;
  }

  return count;
};

// Everything we need to know about the last cut-off of an employee.
type Period = {
  year: number;
  month: number;
  day: number;
  cutoff: Cutoff;
  fromIso: string;
  toIso: string;
  cutoffDays: number; // Mon–Fri of the whole cut-off
  coveredDays: number; // Mon–Fri from the cut-off start up to the last day
  label: string; // "October 16-31, 2026"
};

const periodOf = (iso: string): Period | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);

  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);

  if (month < 1 || month > 12 || day < 1 || day > lastDayOfMonth(year, month)) {
    return null;
  }

  const cutoff: Cutoff = day <= 15 ? "1-15" : "16-30";
  const fromDay = cutoff === "1-15" ? 1 : 16;
  const toDayOfCutoff = cutoff === "1-15" ? 15 : lastDayOfMonth(year, month);
  const ym = `${year}-${pad2(month)}`;

  return {
    year,
    month,
    day,
    cutoff,
    fromIso: `${ym}-${pad2(fromDay)}`,
    toIso: iso,
    cutoffDays: countWeekdays(year, month, fromDay, toDayOfCutoff),
    coveredDays: countWeekdays(year, month, fromDay, day),
    label: `${MONTHS[month - 1]} ${cutoffLabel(year, month, cutoff)}, ${year}`,
  };
};

// "2025-11-10" -> "November 10, 2025"
const prettyDate = (iso: string): string => {
  if (!iso) return "";

  const d = new Date(`${iso}T00:00:00`);

  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
};

const shortDate = (iso: string): string => {
  if (!iso) return "";

  const d = new Date(`${iso}T00:00:00`);

  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
};

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  const headers = new Headers(init?.headers);

  headers.set("Accept", "application/json");
  if (init?.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, { cache: "no-store", ...init, headers });
  const raw = await response.text();
  let data: any = null;

  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    throw new Error("The server returned an unexpected response.");
  }

  if (!response.ok) {
    const firstError = data?.errors
      ? (Object.values(data.errors)[0] as string[] | undefined)?.[0]
      : null;

    throw new Error(
      firstError || data?.message || `Request failed (${response.status}).`,
    );
  }

  return data as T;
}

// ── timekeeping summary of ONE employee inside [from, to] ──
// Latest record per date (a later batch replaces an earlier one), Mon–Fri only.
//   leave           -> leaveDays
//   no_of_days <= 0 -> absentDays (no punches / incomplete)
//   0 < days < 1    -> halfDays
function summarizeTk(
  records: TkRecord[],
  emp: string,
  from: string,
  to: string,
) {
  const latest = new Map<string, TkRecord>();

  records.forEach((r) => {
    if (String(r.employee_number ?? "").trim() === emp) {
      latest.set(dateOnly(r.date), r);
    }
  });

  const out = {
    otMins: 0,
    tardyMins: 0,
    absentDays: 0,
    leaveDays: 0,
    halfDays: 0,
    recordCount: latest.size,
  };

  latest.forEach((r, date) => {
    if (date < from || date > to) return;

    const dow = new Date(`${date}T00:00:00`).getDay();

    if (dow === 0 || dow === 6) return;

    if (truthy(r.is_leave)) {
      out.leaveDays += 1;

      return;
    }

    out.tardyMins += Math.max(0, num(r.grace_deduction));
    out.otMins += Math.max(0, num(r.overtime_minutes));

    const d = num(r.no_of_days);

    if (d <= 0) out.absentDays += 1;
    else if (d < 1) out.halfDays += 1;
  });

  return out;
}

// rendered OT = hours + (minutes / 60)
const renderedOtHours = (totalMins: number): number =>
  round2(Math.floor(totalMins / 60) + (totalMins % 60) / 60);

// ── the whole computation ──
type Thirteenth = {
  sum: number;
  thisCutoff: number;
  thisSource: ThirteenthSource;
  prorated: number;
};

function computeFinal(
  employee: Employee,
  p: Period,
  input: FinalInput,
  calc13: (finalBase: number) => Thirteenth,
) {
  const monthlyRate = num(employee.salary);
  const deMinimisMonthly = num((employee as any).de_minimis);
  const sssBase = monthlyRate + deMinimisMonthly;

  const divisor = workingDaysInMonth(p.year, p.month);
  const dailyRaw = divisor > 0 ? sssBase / divisor : 0;
  const dailyRate = round2(dailyRaw);
  const hourlyRate = dailyRate / HOURS_PER_DAY;

  // Full semi-monthly pay (whole cut-off, like the final pay sheet).
  // Absences are deducted through LWOP, not by cutting the basic pay.
  const basicPay = round2(monthlyRate / 2);
  const basicRate = basicPay;
  const deMinimis = round2(deMinimisMonthly / 2);

  // Meal allowance for the whole cut-off, minus LWOP days.
  const lwopDays = num(input.lwopDays);
  const mealRate = findAllowance(employee, "meal");
  const mealDays = Math.max(0, Math.floor(p.cutoffDays - lwopDays));
  const mealAllowance = round2(mealDays * mealRate);

  // Communication (load) allowance is given on the 2nd cut-off (16-30) only.
  const commAllowance =
    p.cutoff === "16-30"
      ? round2(
          findAllowance(employee, "load") ||
            findAllowance(employee, "communication"),
        )
      : 0;

  const otHours = num(input.otHours);
  const otRate = round2(hourlyRate * OT_MULTIPLIER);
  const overtime = round2(hourlyRate * OT_MULTIPLIER * otHours);

  const rdHours = num(input.restDayHours);
  const restDay = round2(
    rdHours <= HOURS_PER_DAY
      ? rdHours * hourlyRate * REST_DAY_MULTIPLIER
      : HOURS_PER_DAY * hourlyRate * REST_DAY_MULTIPLIER +
          (rdHours - HOURS_PER_DAY) * hourlyRate * REST_DAY_EXCESS_MULTIPLIER,
  );

  const tardinessMins = num(input.tardinessMinutes);
  const tardiness = round2(hourlyRate * (tardinessMins / 60));
  const lwop = round2(dailyRate * lwopDays);

  // Pro-rated 13th month (uses this cut-off's Basic - LWOP - Tardiness).
  const th = calc13(round2(basicPay + deMinimis - lwop - tardiness));
  const thirteenth =
    input.thirteenthOverride.trim() !== ""
      ? round2(num(input.thirteenthOverride))
      : th.prorated;

  // Unused leave credits: daily rate (not rounded) x days.
  const unusedDays = num(input.unusedLeaveDays);
  const unusedLeave = round2(dailyRaw * unusedDays);

  // Contributions. SSS is always taken in the final pay (1-15: added,
  // 16-30: the normal one). PhilHealth + Pag-IBIG only if the last day is in 1-15.
  // A typed amount (the employee's actual contribution) replaces the table.
  const sssAuto = sssEmployeeShare(sssBase);
  const philhealthAuto = philhealthEmployeeShare(sssBase);
  const sss = input.sssOff
    ? 0
    : input.sssAmount.trim() !== ""
      ? round2(num(input.sssAmount))
      : sssAuto;
  const philhealth =
    p.cutoff === "1-15" && !input.philhealthOff
      ? input.philhealthAmount.trim() !== ""
        ? round2(num(input.philhealthAmount))
        : philhealthAuto
      : 0;
  const pagibig =
    p.cutoff === "1-15" && !input.pagibigOff && monthlyRate > 0
      ? PAGIBIG_AMOUNT
      : 0;

  const sssLoan = num(input.sssLoan);
  const pagibigLoan = num(input.pagibigLoan);
  const liabilities = num(input.liabilities);

  const gross = round2(
    basicPay +
      deMinimis +
      overtime +
      restDay +
      mealAllowance +
      commAllowance +
      thirteenth +
      unusedLeave,
  );
  const totalDeduction = round2(
    tardiness +
      lwop +
      sss +
      pagibig +
      philhealth +
      sssLoan +
      pagibigLoan +
      liabilities,
  );

  return {
    monthlyRate,
    deMinimisMonthly,
    sssBase,
    dailyRate,
    hourlyRate,
    basicPay,
    basicRate,
    deMinimis,
    mealDays,
    mealRate,
    mealAllowance,
    commAllowance,
    otHours,
    otRate,
    overtime,
    rdHours,
    restDay,
    thirteenth,
    th,
    unusedDays,
    unusedLeave,
    gross,
    tardinessMins,
    tardiness,
    lwopDays,
    lwop,
    sssAuto,
    philhealthAuto,
    sss,
    pagibig,
    philhealth,
    sssLoan,
    pagibigLoan,
    liabilities,
    totalDeduction,
    net: round2(gross - totalDeduction),
  };
}

type Computed = ReturnType<typeof computeFinal>;

// ── Final pay slip (same layout as the sample) ──
type SlipLine = {
  label: string;
  units?: string;
  rate?: number;
  amount: number;
};
type FinalSlip = {
  idNumber: string;
  name: string;
  periodCovered: string;
  lastWorkingDay: string;
  earnings: SlipLine[];
  gross: number;
  deductions: SlipLine[];
  totalDeduction: number;
  net: number;
};

const units = (n: number) => String(round2(n));

const buildSlip = (
  employee: Employee,
  p: Period,
  lastDayIso: string,
  r: Computed,
): FinalSlip => ({
  idNumber: String(employee.id_number ?? ""),
  name: getPayrollName(employee),
  periodCovered: p.label,
  lastWorkingDay: prettyDate(lastDayIso),
  earnings: [
    {
      label: "Basic Pay (day/s)",
      units: units(p.cutoffDays),
      rate: r.basicRate,
      amount: r.basicPay,
    },
    { label: "Deminimis", amount: r.deMinimis },
    {
      label: "Overtime (hour/s)",
      units: r.otHours > 0 ? units(r.otHours) : undefined,
      rate: r.otHours > 0 ? r.otRate : undefined,
      amount: r.overtime,
    },
    {
      label: "Rest Day (hour/s)",
      units: r.rdHours > 0 ? units(r.rdHours) : undefined,
      rate: r.rdHours > 0 ? round2(r.restDay / r.rdHours) : undefined,
      amount: r.restDay,
    },
    {
      label: "Meal Allowance (day/s)",
      units: r.mealAllowance > 0 ? units(r.mealDays) : undefined,
      rate: r.mealAllowance > 0 ? r.mealRate : undefined,
      amount: r.mealAllowance,
    },
    { label: "Communication Allowance", amount: r.commAllowance },
    { label: "Pro-rated 13th month pay", amount: r.thirteenth },
    { label: "Unused leave credits", amount: r.unusedLeave },
  ],
  gross: r.gross,
  deductions: [
    {
      label: "Tardiness (hour/s)",
      units: r.tardiness > 0 ? units(r.tardinessMins / 60) : undefined,
      rate: r.tardiness > 0 ? round2(r.hourlyRate) : undefined,
      amount: r.tardiness,
    },
    {
      label: "Leave w/o pay (day/s)",
      units: r.lwop > 0 ? units(r.lwopDays) : undefined,
      rate: r.lwop > 0 ? r.dailyRate : undefined,
      amount: r.lwop,
    },
    { label: "SSS Contribution", amount: r.sss },
    { label: "HDMF Contribution", amount: r.pagibig },
    { label: "PHIC Contribution", amount: r.philhealth },
    { label: "SSS Loan", amount: r.sssLoan },
    { label: "HDMF Loan", amount: r.pagibigLoan },
    { label: "Liabilities", amount: r.liabilities },
  ],
  totalDeduction: r.totalDeduction,
  net: r.net,
});

// Draws the slip on a canvas and returns it as a JPG data URL.
const finalPaySlipDataUrl = (s: FinalSlip): string => {
  const SCALE = 2;
  const W = 610;
  const ROW = 21;
  const FONT = "Arial, Helvetica, sans-serif";
  const CYAN = "#c9eaf7";
  const GRAY = "#bfbfbf";
  const GRID = "#e2e8f0";
  const X_LABEL = 6;
  const X_UNITS = 232;
  const X_RATE = 380;
  const X_AMT = W - 12;

  const H =
    24 + // company
    22 + // address
    24 + // FINAL PAY
    26 + // id + name
    ROW * 2 + // period + last day
    12 +
    24 + // earnings header
    s.earnings.length * ROW +
    23 + // gross
    24 + // deductions header
    s.deductions.length * ROW +
    23 + // total deductions
    14 +
    26 + // net pay
    40; // footer

  const canvas = document.createElement("canvas");

  canvas.width = W * SCALE;
  canvas.height = H * SCALE;

  const ctx = canvas.getContext("2d");

  if (!ctx) return "";
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  let y = 0;

  const band = (h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, W, h);
  };
  const grid = (h: number) => {
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + h - 0.5);
    ctx.lineTo(W, y + h - 0.5);
    ctx.stroke();
  };
  const txt = (
    t: string,
    x: number,
    cy: number,
    o: {
      align?: CanvasTextAlign;
      bold?: boolean;
      italic?: boolean;
      size?: number;
      color?: string;
    } = {},
  ) => {
    ctx.font = `${o.italic ? "italic " : ""}${o.bold ? "bold " : ""}${o.size ?? 11}px ${FONT}`;
    ctx.fillStyle = o.color ?? "#111111";
    ctx.textAlign = o.align ?? "left";
    ctx.textBaseline = "middle";
    ctx.fillText(t, x, cy);
  };

  // company
  band(24, CYAN);
  txt(COMPANY_NAME, W / 2, y + 12, { align: "center", bold: true, size: 13 });
  y += 24;
  band(22, CYAN);
  txt(COMPANY_ADDRESS, W / 2, y + 11, { align: "center", size: 11 });
  y += 22;

  txt("FINAL PAY", W / 2, y + 12, { align: "center", size: 11 });
  grid(24);
  y += 24;

  // ID + name
  ctx.fillStyle = "#d9e2f3";
  ctx.fillRect(2, y + 2, 150, 22);
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 1;
  ctx.strokeRect(2.5, y + 2.5, 150, 22);
  ctx.strokeRect(154.5, y + 2.5, 300, 22);
  txt(`ID No. ${s.idNumber}`, 77, y + 13.5, { align: "center", bold: true });

  let nameSize = 11;

  ctx.font = `bold ${nameSize}px ${FONT}`;
  while (ctx.measureText(s.name).width > 286 && nameSize > 7) {
    nameSize -= 0.5;
    ctx.font = `bold ${nameSize}px ${FONT}`;
  }
  txt(s.name, 160, y + 13.5, { bold: true, size: nameSize });
  y += 26;

  txt("Period Covered:", 158, y + ROW / 2, { color: "#444444" });
  txt(s.periodCovered, 308, y + ROW / 2);
  y += ROW;
  txt("Last Working Day:", 158, y + ROW / 2, { color: "#444444" });
  txt(s.lastWorkingDay, 308, y + ROW / 2);
  y += ROW;
  y += 12;

  const section = (
    title: string,
    lines: SlipLine[],
    totalLabel: string,
    total: number,
  ) => {
    band(24, CYAN);
    txt(title, X_LABEL, y + 12, { bold: true });
    txt("Units", X_UNITS, y + 12, { align: "center", bold: true });
    txt("Rate", X_RATE, y + 12, { align: "center", bold: true });
    txt("Amount", X_AMT, y + 12, { align: "right", bold: true });
    y += 24;

    lines.forEach((l) => {
      txt(l.label, X_LABEL, y + ROW / 2);
      if (l.units) txt(l.units, X_UNITS, y + ROW / 2, { align: "center" });
      if (l.rate !== undefined) {
        txt(money(l.rate), X_RATE, y + ROW / 2, { align: "center" });
      }
      txt(money(l.amount), X_AMT, y + ROW / 2, { align: "right" });
      grid(ROW);
      y += ROW;
    });

    band(23, GRAY);
    txt(totalLabel, X_LABEL, y + 11.5, { bold: true });
    txt(money(total), X_AMT, y + 11.5, { align: "right", bold: true });
    y += 23;
  };

  section("Earnings:", s.earnings, "Gross Pay:", s.gross);
  section("Deductions:", s.deductions, "Total deductions:", s.totalDeduction);

  y += 14;

  // net pay
  band(26, CYAN);
  ctx.strokeStyle = "#111111";
  ctx.beginPath();
  ctx.moveTo(0, y + 0.5);
  ctx.lineTo(W, y + 0.5);
  ctx.moveTo(0, y + 25.5);
  ctx.lineTo(W, y + 25.5);
  ctx.stroke();
  txt("NET PAY:", X_LABEL, y + 13, { bold: true, size: 12 });
  txt(money(s.net), X_AMT, y + 13, { align: "right", bold: true, size: 12 });
  y += 26;

  txt(
    "This document is electronically generated and does not require signature.",
    W - 8,
    y + 12,
    { align: "right", italic: true, size: 8.5, color: "#444444" },
  );
  txt(
    "For payroll concerns, please contact the Admin/Accounting Department within twenty-four (24) hours from receipt.",
    W - 8,
    y + 26,
    { align: "right", italic: true, size: 8.5, color: "#444444" },
  );

  ctx.strokeStyle = "#9ca3af";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

  return canvas.toDataURL("image/jpeg", 0.95);
};

const downloadSlip = (s: FinalSlip, lastDayIso: string) => {
  const url = finalPaySlipDataUrl(s);

  if (!url) return;

  const a = document.createElement("a");

  a.href = url;
  a.download = `FinalPay_${s.idNumber}_${lastDayIso}.jpg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
};

// ── small UI pieces ──
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-700">
      {children}
    </h3>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-slate-900">
        {value}
      </p>
    </div>
  );
}

function Line({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between py-1 text-sm ${
        strong ? "border-t border-slate-300 pt-2 font-bold" : "text-slate-700"
      }`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Field({
  label,
  hint,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  const locked = useContext(LockedContext);

  return (
    <label className="block">
      <span className="mb-1 flex items-center text-xs font-medium text-slate-600">
        {label}
        {hint && (
          <span className="ml-1 font-normal text-slate-400">{hint}</span>
        )}
      </span>
      <Input
        className={`h-10 text-right tabular-nums ${
          locked ? "cursor-not-allowed border-dashed bg-slate-50" : ""
        }`}
        inputMode="decimal"
        min={0}
        placeholder={placeholder}
        readOnly={locked}
        step="any"
        type="number"
        value={value}
        onChange={(e) => {
          if (!locked) onChange(e.target.value);
        }}
      />
    </label>
  );
}

function Check({
  checked,
  disabled,
  label,
  hint,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  hint?: string;
  onChange: (v: boolean) => void;
}) {
  const locked = useContext(LockedContext);
  const off = Boolean(disabled) || locked;

  return (
    <label
      className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm text-slate-700 ${
        off
          ? "cursor-not-allowed border-dashed border-slate-300 bg-slate-50 text-slate-400"
          : "cursor-pointer border-slate-200"
      }`}
    >
      <input
        checked={checked}
        className="h-4 w-4 accent-blue-600 disabled:cursor-not-allowed"
        disabled={off}
        type="checkbox"
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

const STATUS_MODES: { key: StatusMode; label: string }[] = [
  { key: "all", label: "All" },
  { key: "inactive", label: "Not active" },
  { key: "active", label: "Active" },
];

const VIEWS: { key: View; label: string }[] = [
  { key: "form", label: "Form" },
  { key: "slip", label: "Payslip" },
];

const TABS: { key: Tab; label: string }[] = [
  { key: "final", label: "Final pay" },
  { key: "history", label: "History" },
  { key: "logs", label: "Logs" },
];

export default function FinalPayPage() {
  const router = useRouter();
  const requestIdRef = useRef(0);
  const tkRequested = useRef<Set<string>>(new Set());
  const lcRequested = useRef<Set<string>>(new Set());
  const today = new Date();

  const [year, setYear] = useState(today.getFullYear());
  const [tab, setTab] = useState<Tab>("final");
  const [historyKey, setHistoryKey] = useState(0);
  const [logsKey, setLogsKey] = useState(0);
  const [view, setView] = useState<View>("form");
  const [statusMode, setStatusMode] = useState<StatusMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [empLoading, setEmpLoading] = useState(true);

  const [data, setData] = useState<ServerData>(EMPTY_DATA);
  const [dataLoading, setDataLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Saved final pays of the year (employee id -> row).
  const [saved, setSaved] = useState<Record<number, SavedFinalPay>>({});
  // Unsaved last working days (employee id -> "yyyy-MM-dd").
  const [dateEdits, setDateEdits] = useState<Record<number, string>>({});
  // Typed inputs per employee (loaded from the saved row, edited here).
  const [inputs, setInputs] = useState<Record<number, FinalInput>>({});
  // Employees with unsaved typed changes.
  const [touched, setTouched] = useState<Set<number>>(new Set());
  // Timekeeping of a month, loaded once per month ("2026-10").
  const [tk, setTk] = useState<Record<string, TkState>>({});
  // Leave credits per employee and year ("2026-12").
  const [lc, setLc] = useState<Record<string, LeaveCreditState>>({});

  const dirtyIds = new Set<number>([
    ...Array.from(touched),
    ...Object.keys(dateEdits).map(Number),
  ]);
  const dirty = dirtyIds.size > 0;

  // ── auth ──
  useEffect(() => {
    if (!localStorage.getItem("adminSessionActive")) {
      router.push("/admin/login");
    }
  }, [router]);

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);

    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // ── employees ──
  useEffect(() => {
    (async () => {
      try {
        setEmployees(await fetchPayrollEmployees<Employee>());
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to load employee records",
        );
      } finally {
        setEmpLoading(false);
      }
    })();
  }, []);

  // ── 13th month data of the year (payroll amounts, manual amounts, dates) ──
  const loadData = async (y: number) => {
    const requestId = ++requestIdRef.current;

    setDataLoading(true);
    try {
      const res = await apiFetch<{ data: ServerData }>(`${API}?year=${y}`);

      if (requestId !== requestIdRef.current) return;
      setData({
        payroll: res.data?.payroll ?? [],
        manual: res.data?.manual ?? [],
        meta: res.data?.meta ?? [],
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      setData(EMPTY_DATA);
      toast.error(
        error instanceof Error ? error.message : "Failed to load 13th month",
      );
    } finally {
      if (requestId === requestIdRef.current) setDataLoading(false);
    }
  };

  useEffect(() => {
    loadData(year);
  }, [year]);

  // ── saved final pays of the year ──
  // onlyId = refresh the typed inputs of that employee only (after a save).
  const loadSaved = async (y: number, onlyId?: number) => {
    try {
      const res = await apiFetch<{ data: SavedFinalPay[] }>(
        `${FINAL_API}?year=${y}`,
      );
      const list = res.data ?? [];
      const map: Record<number, SavedFinalPay> = {};

      list.forEach((s) => {
        map[Number(s.employee_id)] = s;
      });
      setSaved(map);
      setInputs((prev) => {
        const next: Record<number, FinalInput> =
          onlyId === undefined ? {} : { ...prev };

        list.forEach((s) => {
          if (onlyId === undefined || Number(s.employee_id) === onlyId) {
            next[Number(s.employee_id)] = fromSaved(s);
          }
        });
        if (onlyId !== undefined && !map[onlyId]) delete next[onlyId];

        return next;
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to load final pays",
      );
    }
  };

  useEffect(() => {
    loadSaved(year);
  }, [year]);

  const loading = empLoading || dataLoading;

  // ── lookups ──
  const payrollMap = useMemo(() => {
    const m = new Map<string, number>();

    for (const p of data.payroll) {
      const k = slotKey(p.employee_id, p.month, p.cutoff);

      m.set(k, (m.get(k) ?? 0) + Number(p.amount));
    }

    return m;
  }, [data.payroll]);

  const manualMap = useMemo(() => {
    const m = new Map<string, number>();

    for (const p of data.manual) {
      m.set(slotKey(p.employee_id, p.month, p.cutoff), Number(p.amount));
    }

    return m;
  }, [data.manual]);

  const metaMap = useMemo(() => {
    const m = new Map<number, MetaRow>();

    for (const r of data.meta) m.set(Number(r.employee_id), r);

    return m;
  }, [data.meta]);

  // Last working day: typed value > saved final pay > 13th month END DATE.
  const savedLastDay = (id: number): string =>
    dateOnly(saved[id]?.last_working_day ?? metaMap.get(id)?.end_date);

  const lastDayOf = (id: number): string => {
    const edit = dateEdits[id];

    return edit !== undefined ? dateOnly(edit) : savedLastDay(id);
  };

  const setLastDay = (id: number, value: string) => {
    if (saved[id]?.status === "final") return;

    const original = savedLastDay(id);

    setDateEdits((prev) => {
      const next = { ...prev };

      if (value === original) delete next[id];
      else next[id] = value;

      return next;
    });
  };

  const setField = <K extends keyof FinalInput>(
    id: number,
    field: K,
    value: FinalInput[K],
  ) => {
    if (saved[id]?.status === "final") return;

    setTouched((prev) => new Set(prev).add(id));
    setInputs((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? emptyInput()), [field]: value },
    }));
  };

  // ── which employees are listed ──
  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return employees
      .filter((e) => !isHidden(e))
      .filter((e) =>
        statusMode === "all"
          ? true
          : statusMode === "active"
            ? isActive(e)
            : !isActive(e),
      )
      .filter(
        (e) =>
          !q ||
          getPayrollName(e).toLowerCase().includes(q) ||
          String(e.id_number ?? "")
            .toLowerCase()
            .includes(q),
      )
      .slice()
      .sort((a, b) => {
        // not active first (they are the ones leaving), then by ID number
        const byStatus = Number(isActive(a)) - Number(isActive(b));

        if (byStatus !== 0) return byStatus;

        return String(a.id_number ?? "").localeCompare(
          String(b.id_number ?? ""),
          undefined,
          { numeric: true, sensitivity: "base" },
        );
      });
  }, [employees, searchQuery, statusMode]);

  const selectedIndex = Math.max(
    0,
    rows.findIndex((e) => e.id === selectedId),
  );
  const emp: Employee | undefined = rows[selectedIndex];
  const goTo = (i: number) => {
    const t = rows[i];

    if (t) setSelectedId(t.id);
  };

  // ── period of the selected employee ──
  const lastDayIso = emp ? lastDayOf(emp.id) : "";
  const period = lastDayIso ? periodOf(lastDayIso) : null;
  const periodMismatch = Boolean(period && period.year !== year);
  const calcPeriod = period && !periodMismatch ? period : null;
  const tkKey = calcPeriod ? `${calcPeriod.year}-${calcPeriod.month}` : "";
  const tkInfo = tkKey ? tk[tkKey] : undefined;

  // Load the submitted timekeeping of that month (once per month).
  useEffect(() => {
    if (!tkKey || tkRequested.current.has(tkKey)) return;

    tkRequested.current.add(tkKey);

    const [y, m] = tkKey.split("-").map(Number);
    const start = `${y}-${pad2(m)}-01`;
    const end = `${y}-${pad2(m)}-${pad2(lastDayOfMonth(y, m))}`;

    setTk((prev) => ({ ...prev, [tkKey]: { status: "loading", records: [] } }));

    (async () => {
      try {
        const list = await apiFetch<{ data: TkBatchLite[] }>(TIMEKEEPING_URL);
        const matching = (list.data ?? [])
          .filter(
            (b) =>
              dateOnly(b.start_date) <= end && dateOnly(b.end_date) >= start,
          )
          .sort((a, b) => a.id - b.id);

        if (matching.length === 0) {
          setTk((prev) => ({
            ...prev,
            [tkKey]: { status: "none", records: [] },
          }));

          return;
        }

        const details = await Promise.all(
          matching.map((b) =>
            apiFetch<{ data: { records: TkRecord[] } }>(
              `${TIMEKEEPING_URL}/${b.id}`,
            ),
          ),
        );

        setTk((prev) => ({
          ...prev,
          [tkKey]: {
            status: "ready",
            records: details.flatMap((d) => d.data?.records ?? []),
          },
        }));
      } catch {
        setTk((prev) => ({
          ...prev,
          [tkKey]: { status: "error", records: [] },
        }));
      }
    })();
  }, [tkKey]);

  // Load the leave credits of the selected employee (once per employee/year).
  const lcKey = emp && calcPeriod ? `${calcPeriod.year}-${emp.id}` : "";
  const lcInfo = lcKey ? lc[lcKey] : undefined;

  useEffect(() => {
    if (!lcKey || lcRequested.current.has(lcKey)) return;

    lcRequested.current.add(lcKey);

    const [y, id] = lcKey.split("-").map(Number);

    setLc((prev) => ({ ...prev, [lcKey]: { status: "loading", row: null } }));

    (async () => {
      try {
        const res = await apiFetch<{ data: LeaveCreditRow[] }>(
          `${LEAVE_CREDITS_URL}?year=${y}&employee_id=${id}`,
        );
        const row = (res.data ?? []).find((x) => Number(x.id) === id) ?? null;

        setLc((prev) => ({
          ...prev,
          [lcKey]: { status: row ? "ready" : "none", row },
        }));
      } catch {
        lcRequested.current.delete(lcKey);
        setLc((prev) => ({
          ...prev,
          [lcKey]: { status: "error", row: null },
        }));
      }
    })();
  }, [lcKey]);

  // Unused days to pay: remaining credits, unless already converted or not
  // yet eligible on the last working day.
  const lcRow = lcInfo?.status === "ready" ? lcInfo.row : null;
  const autoUnused =
    lcRow &&
    lcRow.eligible &&
    !lcRow.conversion &&
    dateOnly(lcRow.eligible_on) <= lastDayIso
      ? Math.max(0, num(lcRow.remaining))
      : 0;

  // Auto values from the timekeeping (cut at the last working day).
  const summary =
    emp && calcPeriod && tkInfo?.status === "ready" && !isFixed(emp)
      ? summarizeTk(
          tkInfo.records,
          String(emp.id_number ?? "").trim(),
          calcPeriod.fromIso,
          calcPeriod.toIso,
        )
      : null;
  const autoOt = summary ? renderedOtHours(summary.otMins) : 0;
  const autoTardy = summary ? summary.tardyMins : 0;
  const autoLwop = summary
    ? summary.absentDays + summary.leaveDays + 0.5 * summary.halfDays
    : 0;

  const typed = emp ? (inputs[emp.id] ?? emptyInput()) : emptyInput();
  const resolved: FinalInput = {
    ...typed,
    otHours:
      typed.otHours === "" ? (autoOt > 0 ? String(autoOt) : "") : typed.otHours,
    tardinessMinutes:
      typed.tardinessMinutes === ""
        ? autoTardy > 0
          ? String(autoTardy)
          : ""
        : typed.tardinessMinutes,
    lwopDays:
      typed.lwopDays === ""
        ? autoLwop > 0
          ? String(autoLwop)
          : ""
        : typed.lwopDays,
    unusedLeaveDays:
      typed.unusedLeaveDays === ""
        ? autoUnused > 0
          ? String(autoUnused)
          : ""
        : typed.unusedLeaveDays,
  };

  const rec = emp ? saved[emp.id] : undefined;
  const locked = rec?.status === "final";

  // Pro-rated 13th month up to (and including) the last cut-off.
  const calc13 =
    (id: number, p: Period) =>
    (finalBase: number): Thirteenth => {
      let sum = 0;
      let thisCutoff = 0;
      let thisSource: ThirteenthSource = "computed";

      for (const s of SLOTS) {
        const k = slotKey(id, s.month, s.cutoff);
        const manual = manualMap.get(k);
        const payroll = payrollMap.get(k);
        const savedAmount = manual !== undefined ? manual : payroll;
        const isFinal = s.month === p.month && s.cutoff === p.cutoff;

        if (isFinal) {
          if (savedAmount !== undefined) {
            thisCutoff = savedAmount;
            thisSource = manual !== undefined ? "manual" : "payroll";
          } else {
            thisCutoff = finalBase;
            thisSource = "computed";
          }
          sum += thisCutoff;
          break;
        }
        if (savedAmount !== undefined) sum += savedAmount;
      }

      const total = round2(sum);

      return {
        sum: total,
        thisCutoff,
        thisSource,
        prorated: round2(total / 12),
      };
    };

  const rLive =
    emp && calcPeriod
      ? computeFinal(emp, calcPeriod, resolved, calc13(emp.id, calcPeriod))
      : null;

  // Finalized: show the saved amounts, do not recompute.
  const r =
    rLive && rec && locked
      ? {
          ...rLive,
          basicPay: rec.basic_pay,
          deMinimis: rec.de_minimis,
          overtime: rec.overtime,
          restDay: rec.rest_day,
          mealAllowance: rec.meal_allowance,
          commAllowance: rec.communication_allowance,
          thirteenth: rec.prorated_13th,
          unusedLeave: rec.unused_leave,
          gross: rec.gross_pay,
          tardiness: rec.tardiness,
          lwop: rec.lwop,
          sss: rec.sss,
          pagibig: rec.pagibig,
          philhealth: rec.philhealth,
          totalDeduction: rec.total_deduction,
          net: rec.net_pay,
        }
      : rLive;

  const slip =
    emp && calcPeriod && r ? buildSlip(emp, calcPeriod, lastDayIso, r) : null;
  const slipUrl = view === "slip" && slip ? finalPaySlipDataUrl(slip) : "";

  const withDate = rows.filter((e) => lastDayOf(e.id)).length;

  // ── dirty helpers ──
  const clearDirty = (id: number) => {
    setTouched((prev) => {
      const next = new Set(prev);

      next.delete(id);

      return next;
    });
    setDateEdits((prev) => {
      const next = { ...prev };

      delete next[id];

      return next;
    });
  };

  // ── year change ──
  const changeYear = (y: number) => {
    if (
      dirty &&
      !window.confirm("You have unsaved changes. Switch year and discard them?")
    ) {
      return;
    }
    setDateEdits({});
    setTouched(new Set());
    setInputs({});
    setYear(y);
  };

  // ── save (draft or final) ──
  const saveFinalPay = async (finalize: boolean) => {
    if (!emp || !calcPeriod || !r || locked) return;

    if (
      finalize &&
      !window.confirm(
        `Finalize the final pay of ${getPayrollName(emp)}? It will be locked.`,
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await apiFetch(FINAL_API, {
        method: "POST",
        body: JSON.stringify({
          employee_id: emp.id,
          year,
          last_working_day: lastDayIso,
          period_month: calcPeriod.month,
          cutoff: calcPeriod.cutoff,
          days_covered: calcPeriod.coveredDays,
          finalize,
          inputs: {
            ot_hours: num(resolved.otHours),
            rest_day_hours: num(resolved.restDayHours),
            tardiness_minutes: num(resolved.tardinessMinutes),
            lwop_days: num(resolved.lwopDays),
            unused_leave_days: num(resolved.unusedLeaveDays),
            sss_loan: num(resolved.sssLoan),
            pagibig_loan: num(resolved.pagibigLoan),
            liabilities: num(resolved.liabilities),
            thirteenth_override:
              resolved.thirteenthOverride.trim() === ""
                ? null
                : num(resolved.thirteenthOverride),
            sss_off: resolved.sssOff,
            philhealth_off: resolved.philhealthOff,
            pagibig_off: resolved.pagibigOff,
          },
          amounts: {
            monthly_rate: r.monthlyRate,
            daily_rate: r.dailyRate,
            basic_pay: r.basicPay,
            de_minimis: r.deMinimis,
            overtime: r.overtime,
            rest_day: r.restDay,
            meal_allowance: r.mealAllowance,
            communication_allowance: r.commAllowance,
            prorated_13th: r.thirteenth,
            unused_leave: r.unusedLeave,
            gross_pay: r.gross,
            tardiness: r.tardiness,
            lwop: r.lwop,
            sss: r.sss,
            pagibig: r.pagibig,
            philhealth: r.philhealth,
            total_deduction: r.totalDeduction,
            net_pay: r.net,
          },
        }),
      });
      toast.success(finalize ? "Final pay finalized." : "Draft saved.");
      clearDirty(emp.id);
      await Promise.all([loadSaved(year, emp.id), loadData(year)]);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save final pay",
      );
    } finally {
      setSaving(false);
    }
  };

  const unlockFinalPay = async () => {
    if (!rec) return;

    const reason = window
      .prompt("Reason for unlocking this final pay?")
      ?.trim();

    if (!reason) return;

    try {
      await apiFetch(`${FINAL_API}/${rec.id}/unlock`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      toast.success("Final pay unlocked.");
      await loadSaved(year, rec.employee_id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to unlock");
    }
  };

  const deleteFinalPay = async () => {
    if (!rec || locked) return;

    const reason = window.prompt("Reason for deleting this final pay?")?.trim();

    if (!reason) return;

    try {
      await apiFetch(`${FINAL_API}/${rec.id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason }),
      });
      toast.success("Final pay deleted.");
      clearDirty(rec.employee_id);
      await Promise.all([loadSaved(year, rec.employee_id), loadData(year)]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete");
    }
  };

  const discardEmployee = () => {
    if (!emp) return;

    clearDirty(emp.id);
    setInputs((prev) => {
      const next = { ...prev };

      if (rec) next[emp.id] = fromSaved(rec);
      else delete next[emp.id];

      return next;
    });
    toast("Changes discarded.", { icon: "↩️" });
  };

  const yearOptions = [year - 2, year - 1, year, year + 1];

  // Text under the earnings inputs (leave credits source).
  const lcHint = (() => {
    if (!emp || !calcPeriod) return "";
    if (!lcInfo || lcInfo.status === "loading") {
      return "Reading leave credits...";
    }
    if (lcInfo.status === "error") {
      return "Leave credits are not available. Enter unused days by hand.";
    }
    if (!lcRow) {
      return `No leave credits for ${calcPeriod.year} (not regular or no masterfile dates).`;
    }
    if (lcRow.conversion) {
      return `Leave credits ${calcPeriod.year} already converted to cash (₱${money(
        num(lcRow.conversion.amount),
      )}). Not paid again here.`;
    }
    if (!lcRow.eligible || dateOnly(lcRow.eligible_on) > lastDayIso) {
      return `Not yet eligible for leave credits (eligible on ${shortDate(
        dateOnly(lcRow.eligible_on),
      )}).`;
    }

    return `Leave credits ${calcPeriod.year}: ${num(lcRow.used)} of ${num(
      lcRow.credits,
    )} used, ${num(lcRow.remaining)} unused (from Leave Credits).`;
  })();

  // Text under the auto-filled inputs.
  const tkHint = (() => {
    if (!emp || !calcPeriod) return "";
    if (isFixed(emp)) return "Fixed employee: no timekeeping deductions.";
    if (!tkInfo || tkInfo.status === "loading") return "Reading timekeeping...";
    if (tkInfo.status === "error") {
      return "Timekeeping is not available. Enter by hand.";
    }
    if (tkInfo.status === "none") {
      return "No timekeeping submitted for this month. Enter by hand.";
    }
    if (!summary || summary.recordCount === 0) {
      return "No timekeeping record for this employee. Enter by hand.";
    }

    return `Timekeeping (${shortDate(calcPeriod.fromIso)} – ${shortDate(
      calcPeriod.toIso,
    )}): OT ${summary.otMins} mins, late ${summary.tardyMins} mins, absent ${
      summary.absentDays
    }, leave ${summary.leaveDays}, half day ${summary.halfDays}.`;
  })();

  return (
    <div className="min-h-full bg-gradient-to-br from-slate-50 via-blue-50/30 to-purple-50/20">
      {/* ── Header ── */}
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 shadow-lg">
        <div className="mx-auto w-full px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 sm:h-12 sm:w-12">
              <FileText className="h-6 w-6 text-white sm:h-7 sm:w-7" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                Final Pay
              </h1>
              <p className="mt-1 text-sm text-blue-100">
                Salary up to the last working day + pro-rated 13th month +
                unused leave credits
              </p>
            </div>
          </div>

          {!loading && (
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-blue-100">
              <span>
                <span className="font-semibold text-white">{rows.length}</span>{" "}
                employees
              </span>
              <span className="hidden h-4 w-px bg-white/30 sm:block" />
              <span>
                <span className="font-semibold text-white">{withDate}</span>{" "}
                with last working day
              </span>
              <span className="hidden h-4 w-px bg-white/30 sm:block" />
              <span>
                <span className="font-semibold text-white">
                  {Object.keys(saved).length}
                </span>{" "}
                saved (
                {
                  Object.values(saved).filter((s) => s.status === "final")
                    .length
                }{" "}
                final)
              </span>
              {r && emp && tab === "final" && (
                <>
                  <span className="hidden h-4 w-px bg-white/30 sm:block" />
                  <span>
                    Net pay of {getPayrollName(emp)}{" "}
                    <span className="font-semibold text-white">
                      ₱{money(r.net)}
                    </span>
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              className={`-mb-px border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                tab === t.key
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
              type="button"
              onClick={() => {
                setTab(t.key);
                // Remount so the tab always shows fresh data.
                if (t.key === "history") setHistoryKey((k) => k + 1);
                if (t.key === "logs") setLogsKey((k) => k + 1);
              }}
            >
              {t.label}
              {t.key === "final" && dirty && (
                <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  unsaved
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "history" ? (
        <FinalPayHistory key={historyKey} employees={employees} year={year} />
      ) : tab === "logs" ? (
        <FinalPayLogs key={logsKey} defaultYear={year} />
      ) : (
        <div className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
          {/* ── Controls ── */}
          <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-end gap-3">
                <Select
                  value={String(year)}
                  onValueChange={(v) => changeYear(Number(v))}
                >
                  <SelectTrigger className="h-10 w-[100px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent
                    className="z-[999] border border-slate-200 bg-white text-slate-900 shadow-xl"
                    position="popper"
                  >
                    {yearOptions.map((y) => (
                      <SelectItem key={y} value={String(y)}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                  {VIEWS.map((v) => (
                    <Button
                      key={v.key}
                      className={`h-10 rounded-none px-4 shadow-none ${
                        view === v.key
                          ? "bg-slate-800 text-white hover:bg-slate-900"
                          : "bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                      type="button"
                      variant="ghost"
                      onClick={() => setView(v.key)}
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>

                <div className="inline-flex overflow-hidden rounded-lg border border-slate-200">
                  {STATUS_MODES.map((s) => (
                    <Button
                      key={s.key}
                      className={`h-10 rounded-none px-4 shadow-none ${
                        statusMode === s.key
                          ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700"
                          : "bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                      type="button"
                      variant="ghost"
                      onClick={() => setStatusMode(s.key)}
                    >
                      {s.label}
                    </Button>
                  ))}
                </div>

                <div className="relative min-w-[220px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    aria-label="Search employees"
                    className="h-10 pl-9"
                    placeholder="Search by name or ID number"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Save a draft any time. Finalize locks the final pay. Every
                action is recorded in History and Logs. The last working day
                also updates the END DATE on the 13th month sheet.
              </p>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* ── Employee list ── */}
            <Card className="flex max-h-[80vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
                {loading ? (
                  <li className="flex h-40 items-center justify-center text-sm text-slate-500">
                    <Loader className="mr-2 h-4 w-4 animate-spin" />
                    Loading...
                  </li>
                ) : rows.length === 0 ? (
                  <li className="flex h-40 items-center justify-center px-4 text-center text-sm text-slate-500">
                    No employees match your search.
                  </li>
                ) : (
                  rows.map((e, i) => {
                    const last = lastDayOf(e.id);
                    const s = saved[e.id];

                    return (
                      <li key={e.id}>
                        <button
                          className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors ${
                            i === selectedIndex
                              ? "bg-blue-50"
                              : "hover:bg-slate-50"
                          }`}
                          type="button"
                          onClick={() => setSelectedId(e.id)}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {getPayrollName(e)}
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {e.id_number}
                              {!isActive(e) && (
                                <span className="ml-1.5 font-sans text-[10px] text-slate-500">
                                  ({String(e.status)})
                                </span>
                              )}
                            </p>
                          </div>
                          <p
                            className={`shrink-0 text-right text-[11px] ${
                              last
                                ? "font-semibold text-slate-900"
                                : "text-slate-400"
                            }`}
                          >
                            {last ? shortDate(last) : "No last day"}
                            {s && (
                              <span
                                className={`ml-1 text-[10px] ${
                                  s.status === "final"
                                    ? "text-green-600"
                                    : "text-amber-600"
                                }`}
                              >
                                · {s.status === "final" ? "Final" : "Draft"}
                              </span>
                            )}
                          </p>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </Card>

            {/* ── Employee panel ── */}
            <Card className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {!emp ? (
                <div className="flex h-64 items-center justify-center text-sm text-slate-500">
                  {loading ? "Loading..." : "Select an employee."}
                </div>
              ) : (
                <div>
                  {/* Employee header + actions + prev/next */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {getPayrollName(emp)}
                      </h2>
                      <p className="text-xs text-slate-500">
                        ID {emp.id_number} · {String(emp.status)} ·{" "}
                        {selectedIndex + 1} of {rows.length}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {rec && (
                        <span
                          className={`inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-semibold ring-1 ring-inset ${
                            locked
                              ? "bg-green-50 text-green-700 ring-green-200"
                              : "bg-amber-50 text-amber-700 ring-amber-200"
                          }`}
                        >
                          {locked ? "Final" : "Draft"}
                        </span>
                      )}

                      {calcPeriod && !locked && (
                        <>
                          {dirtyIds.has(emp.id) && (
                            <Button
                              className="h-9"
                              disabled={saving}
                              type="button"
                              variant="ghost"
                              onClick={discardEmployee}
                            >
                              <Undo2 className="mr-2 h-4 w-4" />
                              Discard
                            </Button>
                          )}
                          <Button
                            className="h-9"
                            disabled={saving}
                            type="button"
                            variant="outline"
                            onClick={() => saveFinalPay(false)}
                          >
                            {saving ? (
                              <Loader className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                              <Save className="mr-2 h-4 w-4" />
                            )}
                            Save draft
                          </Button>
                          <Button
                            className="h-9 bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700"
                            disabled={saving}
                            type="button"
                            onClick={() => saveFinalPay(true)}
                          >
                            Finalize
                          </Button>
                          {rec && (
                            <Button
                              className="h-9 px-2.5"
                              disabled={saving}
                              title="Delete draft"
                              type="button"
                              variant="outline"
                              onClick={deleteFinalPay}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </>
                      )}

                      {locked && (
                        <Button
                          className="h-9"
                          type="button"
                          variant="outline"
                          onClick={unlockFinalPay}
                        >
                          <Unlock className="mr-2 h-4 w-4" />
                          Unlock
                        </Button>
                      )}

                      <Button
                        className="h-9 px-3"
                        disabled={selectedIndex === 0}
                        type="button"
                        variant="outline"
                        onClick={() => goTo(selectedIndex - 1)}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        {view === "form" && "Prev"}
                      </Button>
                      <Button
                        className="h-9 px-3"
                        disabled={selectedIndex >= rows.length - 1}
                        type="button"
                        variant="outline"
                        onClick={() => goTo(selectedIndex + 1)}
                      >
                        {view === "form" && "Next"}
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                      {view === "slip" && slip && (
                        <Button
                          className="h-9 bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700"
                          type="button"
                          onClick={() => downloadSlip(slip, lastDayIso)}
                        >
                          <Download className="mr-2 h-4 w-4" />
                          JPG
                        </Button>
                      )}
                    </div>
                  </div>

                  {view === "slip" ? (
                    /* ───────────── PAYSLIP VIEW ───────────── */
                    <div className="flex justify-center overflow-auto bg-slate-50 p-4 sm:p-6">
                      {slipUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt={`Final pay of ${getPayrollName(emp)}`}
                          className="w-full max-w-[560px] border border-slate-200 bg-white shadow-sm"
                          src={slipUrl}
                        />
                      ) : (
                        <p className="py-16 text-sm text-slate-500">
                          {periodMismatch
                            ? `The last working day is not in ${year}. Switch the year first.`
                            : "Set the last working day in the Form view to see the payslip."}
                        </p>
                      )}
                    </div>
                  ) : (
                    /* ───────────── FORM VIEW ───────────── */
                    <LockedContext.Provider value={locked}>
                      <div className="grid grid-cols-1 gap-6 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_300px]">
                        <div className="min-w-0 space-y-6">
                          {locked && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                              This final pay is finalized (view only). Click{" "}
                              <span className="font-semibold">Unlock</span> to
                              edit it. A reason is required and it is logged in
                              History and Logs.
                            </div>
                          )}

                          {/* Last working day */}
                          <section>
                            <SectionTitle>Last working day</SectionTitle>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-slate-600">
                                  Last working day
                                </span>
                                <Input
                                  className="h-10"
                                  disabled={locked}
                                  max={`${year}-12-31`}
                                  min={`${year}-01-01`}
                                  type="date"
                                  value={lastDayIso}
                                  onChange={(e) =>
                                    setLastDay(emp.id, e.target.value)
                                  }
                                />
                              </label>
                              <ReadOnly
                                label="Period covered"
                                value={period ? period.label : "—"}
                              />
                              <ReadOnly
                                label="Working days covered"
                                value={
                                  calcPeriod
                                    ? `${calcPeriod.coveredDays} of ${calcPeriod.cutoffDays}`
                                    : "—"
                                }
                              />
                            </div>

                            {periodMismatch && period && (
                              <p className="mt-2 text-xs text-amber-700">
                                This last working day is in {period.year}.
                                Switch the year selector to {period.year} to
                                compute it.
                              </p>
                            )}
                            {!lastDayIso && (
                              <p className="mt-2 text-xs text-slate-500">
                                Set the last working day to compute the final
                                pay.
                              </p>
                            )}
                            {r && !locked && r.th.thisSource === "payroll" && (
                              <p className="mt-2 text-xs text-amber-700">
                                Payroll {calcPeriod?.label} is already saved.
                                Check that this cut-off&apos;s salary is not
                                paid twice.
                              </p>
                            )}
                          </section>

                          {calcPeriod && (
                            <>
                              {/* Rates */}
                              <section>
                                <SectionTitle>
                                  Rates (from masterfile)
                                </SectionTitle>
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                  <ReadOnly
                                    label="Monthly rate"
                                    value={money(r?.monthlyRate ?? 0)}
                                  />
                                  <ReadOnly
                                    label="De minimis"
                                    value={money(r?.deMinimisMonthly ?? 0)}
                                  />
                                  <ReadOnly
                                    label="Daily rate"
                                    value={money(r?.dailyRate ?? 0)}
                                  />
                                  <ReadOnly
                                    label="Hourly rate"
                                    value={money(r?.hourlyRate ?? 0)}
                                  />
                                  <ReadOnly
                                    label="Meal allowance / day"
                                    value={money(r?.mealRate ?? 0)}
                                  />
                                  {calcPeriod.cutoff === "16-30" && (
                                    <ReadOnly
                                      label="Communication allowance"
                                      value={money(r?.commAllowance ?? 0)}
                                    />
                                  )}
                                </div>
                              </section>

                              {/* Earnings inputs */}
                              <section>
                                <SectionTitle>Earnings</SectionTitle>
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                  <Field
                                    hint="(hour/s)"
                                    label="Overtime"
                                    value={resolved.otHours}
                                    onChange={(v) =>
                                      setField(emp.id, "otHours", v)
                                    }
                                  />
                                  <Field
                                    hint="(hour/s)"
                                    label="Rest day"
                                    value={typed.restDayHours}
                                    onChange={(v) =>
                                      setField(emp.id, "restDayHours", v)
                                    }
                                  />
                                  <Field
                                    hint="(day/s)"
                                    label="Unused leave credits"
                                    value={resolved.unusedLeaveDays}
                                    onChange={(v) =>
                                      setField(emp.id, "unusedLeaveDays", v)
                                    }
                                  />
                                  <Field
                                    hint="(optional)"
                                    label="Pro-rated 13th month"
                                    placeholder={money(r?.th.prorated ?? 0)}
                                    value={typed.thirteenthOverride}
                                    onChange={(v) =>
                                      setField(emp.id, "thirteenthOverride", v)
                                    }
                                  />
                                </div>
                                <p className="mt-1 text-[11px] text-slate-400">
                                  Leave 13th month blank to use the computed
                                  amount.
                                </p>
                                <p className="mt-1 flex items-start gap-1.5 text-[11px] text-slate-400">
                                  <Clock className="mt-0.5 h-3 w-3 shrink-0" />
                                  {lcHint} Clear the unused leave field to use
                                  the automatic value.
                                </p>
                              </section>

                              {/* Deductions inputs */}
                              <section>
                                <SectionTitle>Deductions</SectionTitle>
                                <div className="space-y-3">
                                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    <Field
                                      hint="(minute/s)"
                                      label="Tardiness"
                                      value={resolved.tardinessMinutes}
                                      onChange={(v) =>
                                        setField(emp.id, "tardinessMinutes", v)
                                      }
                                    />
                                    <Field
                                      hint="(day/s)"
                                      label="LWOP"
                                      value={resolved.lwopDays}
                                      onChange={(v) =>
                                        setField(emp.id, "lwopDays", v)
                                      }
                                    />
                                  </div>

                                  <p className="flex items-start gap-1.5 text-[11px] text-slate-400">
                                    <Clock className="mt-0.5 h-3 w-3 shrink-0" />
                                    {tkHint}
                                  </p>

                                  <div className="flex flex-wrap gap-2">
                                    <Check
                                      checked={!typed.sssOff}
                                      hint={
                                        calcPeriod.cutoff === "1-15"
                                          ? "(added to the final pay)"
                                          : "(16-30)"
                                      }
                                      label="SSS"
                                      onChange={(v) =>
                                        setField(emp.id, "sssOff", !v)
                                      }
                                    />
                                    <Check
                                      checked={!typed.philhealthOff}
                                      disabled={calcPeriod.cutoff !== "1-15"}
                                      hint={
                                        calcPeriod.cutoff !== "1-15"
                                          ? "(1-15 only)"
                                          : undefined
                                      }
                                      label="PhilHealth"
                                      onChange={(v) =>
                                        setField(emp.id, "philhealthOff", !v)
                                      }
                                    />
                                    <Check
                                      checked={!typed.pagibigOff}
                                      disabled={calcPeriod.cutoff !== "1-15"}
                                      hint={
                                        calcPeriod.cutoff !== "1-15"
                                          ? "(1-15 only)"
                                          : undefined
                                      }
                                      label="Pag-IBIG"
                                      onChange={(v) =>
                                        setField(emp.id, "pagibigOff", !v)
                                      }
                                    />
                                  </div>

                                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    {!typed.sssOff && (
                                      <Field
                                        hint="(contribution)"
                                        label="SSS"
                                        placeholder={money(r?.sssAuto ?? 0)}
                                        value={typed.sssAmount}
                                        onChange={(v) =>
                                          setField(emp.id, "sssAmount", v)
                                        }
                                      />
                                    )}
                                    {calcPeriod.cutoff === "1-15" &&
                                      !typed.philhealthOff && (
                                        <Field
                                          hint="(contribution)"
                                          label="PhilHealth"
                                          placeholder={money(
                                            r?.philhealthAuto ?? 0,
                                          )}
                                          value={typed.philhealthAmount}
                                          onChange={(v) =>
                                            setField(
                                              emp.id,
                                              "philhealthAmount",
                                              v,
                                            )
                                          }
                                        />
                                      )}
                                  </div>
                                  <p className="-mt-1 text-[11px] text-slate-400">
                                    Leave SSS / PhilHealth blank to use the
                                    contribution table. Type the employee&apos;s
                                    actual contribution to replace it.
                                  </p>

                                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    <Field
                                      label="SSS loan"
                                      value={typed.sssLoan}
                                      onChange={(v) =>
                                        setField(emp.id, "sssLoan", v)
                                      }
                                    />
                                    <Field
                                      label="HDMF (Pag-IBIG) loan"
                                      value={typed.pagibigLoan}
                                      onChange={(v) =>
                                        setField(emp.id, "pagibigLoan", v)
                                      }
                                    />
                                    <Field
                                      label="Liabilities"
                                      value={typed.liabilities}
                                      onChange={(v) =>
                                        setField(emp.id, "liabilities", v)
                                      }
                                    />
                                  </div>
                                </div>
                              </section>
                            </>
                          )}
                        </div>

                        {/* Live computation */}
                        <aside className="h-fit rounded-xl border border-slate-200 bg-slate-50 p-4 xl:sticky xl:top-4">
                          <SectionTitle>Computation</SectionTitle>

                          {!r || !calcPeriod ? (
                            <p className="text-sm text-slate-500">
                              Set the last working day to see the final pay.
                            </p>
                          ) : (
                            <>
                              <div className="space-y-0.5">
                                <Line
                                  label={`Basic pay (${calcPeriod.cutoffDays} ${
                                    calcPeriod.cutoffDays === 1 ? "day" : "days"
                                  })`}
                                  value={money(r.basicPay)}
                                />
                                <Line
                                  label="De minimis"
                                  value={money(r.deMinimis, true)}
                                />
                                <Line
                                  label="Overtime"
                                  value={money(r.overtime, true)}
                                />
                                <Line
                                  label="Rest day"
                                  value={money(r.restDay, true)}
                                />
                                <Line
                                  label="Meal allowance"
                                  value={money(r.mealAllowance, true)}
                                />
                                <Line
                                  label="Communication allowance"
                                  value={money(r.commAllowance, true)}
                                />
                                <Line
                                  label="Pro-rated 13th month"
                                  value={money(r.thirteenth, true)}
                                />
                                <Line
                                  label="Unused leave credits"
                                  value={money(r.unusedLeave, true)}
                                />
                                <Line
                                  strong
                                  label="Gross pay"
                                  value={money(r.gross)}
                                />
                              </div>

                              <div className="mt-4 space-y-0.5">
                                <Line
                                  label="Tardiness"
                                  value={money(r.tardiness, true)}
                                />
                                <Line
                                  label="LWOP"
                                  value={money(r.lwop, true)}
                                />
                                <Line label="SSS" value={money(r.sss, true)} />
                                <Line
                                  label="Pag-IBIG"
                                  value={money(r.pagibig, true)}
                                />
                                <Line
                                  label="PhilHealth"
                                  value={money(r.philhealth, true)}
                                />
                                <Line
                                  label="SSS loan"
                                  value={money(r.sssLoan, true)}
                                />
                                <Line
                                  label="Pag-IBIG loan"
                                  value={money(r.pagibigLoan, true)}
                                />
                                <Line
                                  label="Liabilities"
                                  value={money(r.liabilities, true)}
                                />
                                <Line
                                  strong
                                  label="Total deductions"
                                  value={money(r.totalDeduction)}
                                />
                              </div>

                              <div className="mt-4 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3 text-white">
                                <p className="text-xs text-blue-100">Net pay</p>
                                <p className="text-2xl font-bold tabular-nums">
                                  ₱{money(r.net)}
                                </p>
                              </div>

                              {!locked && (
                                <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                                  13th month: {money(r.th.sum)} ÷ 12 (cut-offs
                                  up to {calcPeriod.label}). This cut-off:{" "}
                                  {money(r.th.thisCutoff)}{" "}
                                  {r.th.thisSource === "computed"
                                    ? "(computed from this final pay)"
                                    : r.th.thisSource === "manual"
                                      ? "(typed on the 13th month page)"
                                      : "(from saved payroll)"}
                                  .
                                </p>
                              )}
                            </>
                          )}
                        </aside>
                      </div>
                    </LockedContext.Provider>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
