// File: app/admin/duesCollection/page.tsx
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  List,
  Loader2,
  Minus,
  PanelRight,
  Paperclip,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type DcEntry,
  type DcLabel,
  type DcRepeat,
  type DcSection,
  createDcEntry,
  createDcLabel,
  deleteDcEntry,
  deleteDcLabel,
  fetchDcEntries,
  fetchDcLabels,
  removeDcProof,
  setDcEntrySettled,
  updateDcEntry,
  updateDcLabel,
  uploadDcProof,
} from "@/lib/dues-collections-api";
import DuesCollectionsLogs from "@/components/admin/dues-collections-logs";

type EntryForm = {
  label_id: number | "";
  particulars: string;
  amount: string;
  due_date: string;
  repeat: DcRepeat;
  repeat_until: string;
};

type LabelForm = {
  name: string;
  parent_id: number | ""; // "" = new top-level group (beside Dues / Collections)
};

type ConfirmAction = { label: string; value: string };
type ConfirmState = {
  title: string;
  description: string;
  actions: ConfirmAction[];
  resolve: (value: string | null) => void;
};

type CheckState = "all" | "some" | "none";
type StatusFilter = "all" | "open" | "settled";
type ViewKey = "calendar" | "list" | "pending" | "ledger";
type PendingSection = "dues" | "collections" | "all";

type LedgerLine = {
  key: string;
  kind: "charge" | "payment" | "due";
  date: string;
  text: string;
  deposit: number;
  withdrawal: number;
  balance: number;
  entryId: number;
};

const EMPTY_FORM: EntryForm = {
  label_id: "",
  particulars: "",
  amount: "",
  due_date: "",
  repeat: "none",
  repeat_until: "",
};

const REPEAT_OPTIONS: { value: DcRepeat; label: string; short: string }[] = [
  { value: "none", label: "Does not repeat", short: "" },
  { value: "weekly", label: "Every week", short: "weekly" },
  { value: "monthly", label: "Every month", short: "monthly" },
  { value: "yearly", label: "Every year", short: "yearly" },
];

const MAX_DEPTH = 6; // levels including the top-level group (Dues / Collections / custom)
const MAX_PER_DAY = 3;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PAGE_SIZE = 10;
const SECTIONS: DcSection[] = ["dues", "collections"]; // used by the totals cards
const ALL_SECTIONS: DcSection[] = ["dues", "collections", "custom"];

type SectionStyle = { bar: string; border: string; dot: string; chip: string };

const SECTION_META: Record<
  DcSection,
  {
    name: string;
    doneLabel: string; // Paid / Collected
    openLabel: string; // Unpaid / Uncollected
    totalLabel: string;
    style: SectionStyle;
  }
> = {
  dues: {
    name: "Dues",
    doneLabel: "Paid",
    openLabel: "Unpaid",
    totalLabel: "Unpaid dues",
    style: {
      bar: "bg-rose-100 text-rose-950 hover:bg-rose-200",
      border: "border-rose-600",
      dot: "bg-rose-500",
      chip: "bg-rose-100 text-rose-800",
    },
  },
  collections: {
    name: "Collections",
    doneLabel: "Collected",
    openLabel: "Uncollected",
    totalLabel: "Uncollected",
    style: {
      bar: "bg-emerald-100 text-emerald-950 hover:bg-emerald-200",
      border: "border-emerald-600",
      dot: "bg-emerald-500",
      chip: "bg-emerald-100 text-emerald-800",
    },
  },
  custom: {
    name: "Other",
    doneLabel: "Done",
    openLabel: "Open",
    totalLabel: "Open",
    style: {
      bar: "bg-violet-100 text-violet-950 hover:bg-violet-200",
      border: "border-violet-600",
      dot: "bg-violet-500",
      chip: "bg-violet-100 text-violet-800",
    },
  },
};

const DONE_STYLE: SectionStyle = {
  bar: "bg-slate-100 text-slate-500 hover:bg-slate-200",
  border: "border-slate-400",
  dot: "bg-slate-400",
  chip: "bg-slate-100 text-slate-600",
};

const selectClass =
  "h-9 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 disabled:opacity-60";
const textareaClass =
  "w-full rounded-md border border-input bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600";

// Layout that must not depend on generated Tailwind utilities.
const GRID_7: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
};

const TAB_STYLE: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  whiteSpace: "nowrap",
};

// Spreadsheet-style cell borders (Pending + Ledger views).
const CELL = "border border-slate-400 px-2 py-1";
const SHEET_BORDER = "1px solid #94a3b8";

// ── helpers ──
const pesoFull = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});
const pesoShort = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const money = (n: number) => pesoFull.format(Number(n) || 0);
const moneyShort = (n: number) => pesoShort.format(Number(n) || 0);

// Sheet-style numbers: 18,000.00  |  (5,500.00) for negatives  |  - for zero
const plain = (n: number) =>
  Number(n).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const sheetNum = (n: number) => {
  if (Math.abs(n) < 0.005) return "-";

  return n < 0 ? `(${plain(Math.abs(n))})` : plain(n);
};

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;

  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function dateValue(date: Date) {
  return format(date, "yyyy-MM-dd");
}

function parseDay(value: string) {
  return new Date(`${value.slice(0, 10)}T00:00:00`);
}

function formatDay(value: string) {
  return format(parseDay(value), "MMM d, yyyy");
}

function longDay(value: string) {
  return format(parseDay(value), "MMMM d, yyyy");
}

const IMAGE_RE = /\.(png|jpe?g|webp)$/i;

// ── small UI pieces ──
function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-sm font-medium text-slate-800">
      <span>
        {label}
        {required && (
          <span className="ml-0.5 text-rose-600" aria-hidden>
            {" "}
            *
          </span>
        )}
      </span>
      {children}
      {hint && (
        <span className="block text-xs font-normal text-slate-500">{hint}</span>
      )}
    </label>
  );
}

function TriCheck({
  state,
  dotClass,
  label,
  onToggle,
}: {
  state: CheckState;
  dotClass: string;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      aria-checked={state === "some" ? "mixed" : state === "all"}
      aria-label={label}
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${state !== "none" ? `${dotClass} border-transparent` : "border-slate-300 bg-white"}`}
      role="checkbox"
      type="button"
      onClick={onToggle}
    >
      {state === "all" && <Check className="h-3 w-3 text-white" />}
      {state === "some" && <Minus className="h-3 w-3 text-white" />}
    </button>
  );
}

// Ledger: type the amount received on a "Due" row. Full amount -> marks it paid.
function DepositInput({
  amount,
  disabled,
  onPay,
}: {
  amount: number;
  disabled: boolean;
  onPay: () => void;
}) {
  const [value, setValue] = useState("");

  const commit = () => {
    if (!value.trim()) return;

    const n = Number(value);

    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Enter a valid amount.");
      setValue("");

      return;
    }
    if (n + 0.005 < amount) {
      toast.error(
        `Partial payments aren't supported yet. Enter ${plain(amount)} to mark this as paid.`,
      );

      return;
    }
    setValue("");
    onPay();
  };

  return (
    <input
      aria-label="Amount received"
      className="w-full rounded border border-dashed border-slate-300 bg-transparent px-1 py-0.5 text-right text-sm tabular-nums outline-none placeholder:text-slate-300 focus-visible:border-cyan-600 focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-cyan-600"
      disabled={disabled}
      inputMode="decimal"
      placeholder={plain(amount)}
      type="number"
      value={value}
      onBlur={commit}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        }
      }}
    />
  );
}

function EntryRow({
  dotClass,
  title,
  meta,
  amount,
  overdue,
  done,
  onOpen,
}: {
  dotClass: string;
  title: string;
  meta: string;
  amount: string;
  overdue: boolean;
  done: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
      type="button"
      onClick={onOpen}
    >
      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate text-sm font-medium ${done ? "text-slate-400 line-through" : "text-slate-900"}`}
        >
          {title}
        </span>
        <span
          className={`block truncate text-xs ${overdue ? "font-medium text-rose-600" : "text-slate-500"}`}
        >
          {meta}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">
        {amount}
      </span>
    </button>
  );
}

export default function DuesCollectionsPage() {
  const [labels, setLabels] = useState<DcLabel[]>([]);
  const [entries, setEntries] = useState<DcEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [view, setView] = useState<ViewKey>("calendar");
  const [pageTab, setPageTab] = useState<"records" | "logs">("records");
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [panelOpen, setPanelOpen] = useState(true);

  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [page, setPage] = useState(1);
  const [sortAscending, setSortAscending] = useState(true);

  // Pending view
  const [showCleared, setShowCleared] = useState(false);
  const [pendingSection, setPendingSection] = useState<PendingSection>("dues");
  const [pendingRange, setPendingRange] = useState<"due" | "30d" | "all">(
    "30d",
  );

  // Ledger view
  const [ledgerLabelId, setLedgerLabelId] = useState<number | "">("");

  // Unchecked labels (hidden from the calendar). New labels start checked.
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());
  // Collapsed tree nodes: "l:<id>".
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // Totals scope: "all" | "section:<section>" | "label:<id>"
  const [totalsScope, setTotalsScope] = useState("all");
  // Which due dates the two total cards count.
  const [totalsPeriod, setTotalsPeriod] = useState<"month" | "30d" | "all">(
    "month",
  );

  // Label dialog
  const [labelDialog, setLabelDialog] = useState<{
    mode: "create" | "rename";
    id?: number;
  } | null>(null);
  const [labelForm, setLabelForm] = useState<LabelForm>({
    name: "",
    parent_id: "",
  });
  const [savingLabel, setSavingLabel] = useState(false);

  // Entry dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<EntryForm>(EMPTY_FORM);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // In-app replacement for window.confirm.
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const askChoice = (options: Omit<ConfirmState, "resolve">) =>
    new Promise<string | null>((resolve) =>
      setConfirmState({ ...options, resolve }),
    );

  const askConfirm = async (
    title: string,
    description: string,
    confirmLabel = "Delete",
  ) =>
    (await askChoice({
      title,
      description,
      actions: [{ label: confirmLabel, value: "yes" }],
    })) === "yes";

  const closeConfirm = (value: string | null) => {
    confirmState?.resolve(value);
    setConfirmState(null);
  };

  const today = new Date();
  const todayValue = dateValue(today);

  // ── data ──
  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [l, e] = await Promise.all([fetchDcLabels(), fetchDcEntries()]);

      setLabels(l);
      setEntries(e);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to load the page.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setPage(1);
  }, [search, hiddenIds, statusFilter, fromFilter, toFilter]);

  // ── label tree helpers ──
  const labelById = useMemo(() => {
    const map = new Map<number, DcLabel>();

    for (const l of labels) map.set(l.id, l);

    return map;
  }, [labels]);

  const childrenOf = useMemo(() => {
    const map = new Map<number | null, DcLabel[]>();

    for (const l of labels) {
      const list = map.get(l.parent_id) ?? [];

      list.push(l);
      map.set(l.parent_id, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
    }

    return map;
  }, [labels]);

  const descendantIds = useCallback(
    (id: number) => {
      const out = [id];
      const stack = [id];

      while (stack.length) {
        const current = stack.pop() as number;

        for (const child of childrenOf.get(current) ?? []) {
          out.push(child.id);
          stack.push(child.id);
        }
      }

      return out;
    },
    [childrenOf],
  );

  // Top-level groups: Dues, Collections, then any custom ones.
  const rootLabels = useMemo(
    () =>
      [...(childrenOf.get(null) ?? [])].sort(
        (a, b) =>
          Number(b.is_system) - Number(a.is_system) ||
          ALL_SECTIONS.indexOf(a.section) - ALL_SECTIONS.indexOf(b.section) ||
          a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base",
          }),
      ),
    [childrenOf],
  );

  // Flat list in tree order (used by the selects).
  const treeOrder = useMemo(() => {
    const out: { label: DcLabel; depth: number }[] = [];
    const walk = (l: DcLabel, depth: number) => {
      out.push({ label: l, depth });
      for (const c of childrenOf.get(l.id) ?? []) walk(c, depth + 1);
    };

    for (const root of rootLabels) walk(root, 0);

    return out;
  }, [childrenOf, rootLabels]);

  // withRoot=false drops the top-level group name (e.g. "Dues › Electric" -> "Electric").
  const pathText = useCallback(
    (id: number, withRoot = true) => {
      const parts: string[] = [];
      let current = labelById.get(id);
      let guard = 0;

      while (current && guard++ < 10) {
        parts.unshift(current.name);
        current =
          current.parent_id != null
            ? labelById.get(current.parent_id)
            : undefined;
      }
      if (parts.length === 0) return "Unknown label";

      return (withRoot || parts.length === 1 ? parts : parts.slice(1)).join(
        " › ",
      );
    },
    [labelById],
  );

  // The "sheet" group of a label: the level right under Dues / Collections
  // (e.g. "Electric Bill", "Avida West T2 9A"), even if the entry sits deeper.
  const groupLabelOf = useCallback(
    (labelId: number) => {
      let cur = labelById.get(labelId);
      let guard = 0;

      while (cur && cur.parent_id != null && guard++ < 10) {
        const parent = labelById.get(cur.parent_id);

        if (!parent || parent.parent_id == null) break;
        cur = parent;
      }

      return cur;
    },
    [labelById],
  );

  const optionText = (depth: number, name: string) =>
    `${"\u00A0".repeat(depth * 3)}${depth > 0 ? "↳ " : ""}${name}`;

  // ── visibility (checkboxes) ──
  const checkState = (ids: number[]): CheckState => {
    if (ids.length === 0) return "all";

    const visible = ids.filter((id) => !hiddenIds.has(id)).length;

    if (visible === ids.length) return "all";

    return visible === 0 ? "none" : "some";
  };

  // Checking/unchecking a parent applies to every sub-label under it.
  const toggleIds = (ids: number[]) => {
    const allVisible = ids.every((id) => !hiddenIds.has(id));

    setHiddenIds((prev) => {
      const next = new Set(prev);

      for (const id of ids) {
        if (allVisible) next.add(id);
        else next.delete(id);
      }

      return next;
    });
  };

  const toggleCollapsed = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);

      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });

  // ── entry helpers ──
  const isOverdue = (e: DcEntry) => !e.is_settled && e.due_date < todayValue;

  const sectionOf = useCallback(
    (e: DcEntry): DcSection => labelById.get(e.label_id)?.section ?? "dues",
    [labelById],
  );

  const entryTitle = (e: DcEntry) =>
    `${pathText(e.label_id)} — ${e.particulars} (${money(e.amount)}, due ${formatDay(e.due_date)})`;

  const openByLabel = useMemo(() => {
    const map = new Map<number, number>();

    for (const e of entries) {
      if (!e.is_settled) map.set(e.label_id, (map.get(e.label_id) ?? 0) + 1);
    }

    return map;
  }, [entries]);

  const openCountOf = (ids: number[]) =>
    ids.reduce((sum, id) => sum + (openByLabel.get(id) ?? 0), 0);

  // ── filtering (calendar / list / pending) ──
  const filteredEntries = useMemo(() => {
    const query = search.trim().toLowerCase();

    return entries
      .filter((e) => {
        if (hiddenIds.has(e.label_id)) return false;
        if (statusFilter === "open" && e.is_settled) return false;
        if (statusFilter === "settled" && !e.is_settled) return false;
        if (fromFilter && e.due_date < fromFilter) return false;
        if (toFilter && e.due_date > toFilter) return false;

        if (!query) return true;

        return [e.particulars, pathText(e.label_id), String(e.amount)].some(
          (v) => v.toLowerCase().includes(query),
        );
      })
      .sort(
        (a, b) =>
          a.due_date.localeCompare(b.due_date) ||
          a.particulars.localeCompare(b.particulars),
      );
  }, [
    entries,
    hiddenIds,
    statusFilter,
    fromFilter,
    toFilter,
    search,
    pathText,
  ]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, DcEntry[]>();

    for (const e of filteredEntries) {
      const list = map.get(e.due_date) ?? [];

      list.push(e);
      map.set(e.due_date, list);
    }

    return map;
  }, [filteredEntries]);

  const listEntries = useMemo(
    () => (sortAscending ? filteredEntries : [...filteredEntries].reverse()),
    [filteredEntries, sortAscending],
  );

  const pages = Math.max(1, Math.ceil(listEntries.length / PAGE_SIZE));
  const visibleEntries = listEntries.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  const activeFilterCount = [
    statusFilter !== "all" ? statusFilter : "",
    fromFilter,
    toFilter,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch("");
    setHiddenIds(new Set());
    setStatusFilter("all");
    setFromFilter("");
    setToFilter("");
  };

  const stats = useMemo(
    () => ({
      dueToday: entries.filter(
        (e) => !e.is_settled && e.due_date === todayValue,
      ).length,
      overdue: entries.filter((e) => !e.is_settled && e.due_date < todayValue)
        .length,
    }),
    [entries, todayValue],
  );

  // ── PENDING view data (image 1): one table per group, TOTAL per group ──
  const pendingGroups = useMemo(() => {
    const map = new Map<
      number,
      { label: DcLabel; rows: DcEntry[]; total: number }
    >();
    const sectionOk = (s: DcSection) =>
      pendingSection === "all" || s === pendingSection;

    // Seed every group so empty ones (e.g. Water Bill) still show with 0.00.
    for (const l of labels) {
      const parent =
        l.parent_id != null ? labelById.get(l.parent_id) : undefined;

      if (!parent || parent.parent_id != null) continue;
      if (!sectionOk(l.section)) continue;
      if (descendantIds(l.id).every((id) => hiddenIds.has(id))) continue;
      map.set(l.id, { label: l, rows: [], total: 0 });
    }

    const cutoff =
      pendingRange === "all"
        ? ""
        : pendingRange === "due"
          ? todayValue
          : dateValue(addDays(parseDay(todayValue), 30));

    for (const e of filteredEntries) {
      if (!showCleared && e.is_settled) continue; // cleared once paid
      if (cutoff && e.due_date > cutoff) continue; // not due yet

      const g = groupLabelOf(e.label_id);

      if (!g || !sectionOk(g.section)) continue;

      const item = map.get(g.id) ?? { label: g, rows: [], total: 0 };

      item.rows.push(e); // filteredEntries is already sorted by due date
      if (!e.is_settled) item.total += Number(e.amount) || 0;
      map.set(g.id, item);
    }

    return [...map.values()].sort((a, b) =>
      a.label.name.localeCompare(b.label.name, undefined, { numeric: true }),
    );
  }, [
    labels,
    labelById,
    filteredEntries,
    showCleared,
    pendingSection,
    pendingRange,
    todayValue,
    hiddenIds,
    groupLabelOf,
    descendantIds,
  ]);

  const pendingGrandTotal = pendingGroups.reduce((s, g) => s + g.total, 0);
  const pendingTitle =
    pendingSection === "collections"
      ? "Pending Collection"
      : pendingSection === "all"
        ? "Pending"
        : "Pending Payment";

  // ── LEDGER view data (image 2): charge / payment / running balance ──
  const ledgerId = useMemo(() => {
    if (ledgerLabelId !== "" && labelById.has(ledgerLabelId)) {
      return ledgerLabelId;
    }

    // Default: first non-root label that has entries.
    for (const { label } of treeOrder) {
      if (label.parent_id == null) continue;
      if (entries.some((e) => descendantIds(label.id).includes(e.label_id))) {
        return label.id;
      }
    }

    return null;
  }, [ledgerLabelId, labelById, treeOrder, entries, descendantIds]);

  const ledger = useMemo(() => {
    if (ledgerId == null) return null;

    const label = labelById.get(ledgerId);

    if (!label) return null;

    const ids = new Set(descendantIds(ledgerId));
    const rows = entries
      .filter((e) => ids.has(e.label_id))
      .sort(
        (a, b) =>
          a.due_date.localeCompare(b.due_date) ||
          a.particulars.localeCompare(b.particulars),
      );

    let balance = 0;
    let deposits = 0;
    let withdrawals = 0;
    const lines: LedgerLine[] = [];

    for (const e of rows) {
      const amt = Number(e.amount) || 0;

      // Charge (withdrawal): what is owed on the due date.
      balance -= amt;
      withdrawals += amt;
      lines.push({
        key: `c${e.id}`,
        kind: "charge",
        date: "",
        text: e.particulars,
        deposit: 0,
        withdrawal: amt,
        balance,
        entryId: e.id,
      });

      if (e.is_settled) {
        // Payment (deposit): cleared once paid.
        balance += amt;
        deposits += amt;
        lines.push({
          key: `p${e.id}`,
          kind: "payment",
          date: e.settled_at
            ? format(new Date(e.settled_at), "MMMM d, yyyy")
            : longDay(e.due_date),
          text: e.particulars,
          deposit: amt,
          withdrawal: 0,
          balance,
          entryId: e.id,
        });
      } else {
        lines.push({
          key: `d${e.id}`,
          kind: "due",
          date: "",
          text: `Due: ${format(parseDay(e.due_date), "MMM d")}`,
          deposit: 0,
          withdrawal: 0,
          balance,
          entryId: e.id,
        });
      }
    }

    const first = rows[0];
    const repeating = rows.find((r) => r.repeat && r.repeat !== "none");
    let repeatText = "ONE-TIME";

    if (repeating) {
      const d = parseDay(repeating.due_date);

      if (repeating.repeat === "monthly") {
        repeatText = `EVERY ${ordinal(d.getDate()).toUpperCase()} OF THE MONTH`;
      } else if (repeating.repeat === "weekly") {
        repeatText = `EVERY ${format(d, "EEEE").toUpperCase()}`;
      } else if (repeating.repeat === "yearly") {
        repeatText = `EVERY YEAR ON ${format(d, "MMMM d").toUpperCase()}`;
      }
    }

    return {
      label,
      lines,
      deposits,
      withdrawals,
      balance,
      firstDue: first?.due_date ?? null,
      baseAmount: (repeating ?? first)?.amount ?? 0,
      repeatText,
      empty: rows.length === 0,
    };
  }, [ledgerId, labelById, descendantIds, entries]);

  // ── totals (always from ALL open entries, even ones hidden on the calendar) ──
  const scopeInfo = useMemo(() => {
    if (totalsScope === "all") {
      return {
        ids: null as Set<number> | null,
        section: null as DcSection | null,
      };
    }
    if (totalsScope.startsWith("section:")) {
      const section = totalsScope.slice(8) as DcSection;

      return {
        ids: new Set(
          labels.filter((l) => l.section === section).map((l) => l.id),
        ),
        section,
      };
    }

    const id = Number(totalsScope.slice(6));

    return {
      ids: new Set(descendantIds(id)),
      section: labelById.get(id)?.section ?? null,
    };
  }, [totalsScope, labels, labelById, descendantIds]);

  const totals = useMemo(() => {
    const result: Record<
      DcSection,
      { amount: number; count: number; overdue: number }
    > = {
      dues: { amount: 0, count: 0, overdue: 0 },
      collections: { amount: 0, count: 0, overdue: 0 },
      custom: { amount: 0, count: 0, overdue: 0 },
    };
    // "This month" includes anything overdue from earlier months.
    const cutoff =
      totalsPeriod === "all"
        ? ""
        : totalsPeriod === "month"
          ? dateValue(endOfMonth(parseDay(todayValue)))
          : dateValue(addDays(parseDay(todayValue), 30));

    for (const e of entries) {
      if (e.is_settled) continue;

      const label = labelById.get(e.label_id);

      if (!label) continue;
      if (scopeInfo.ids && !scopeInfo.ids.has(e.label_id)) continue;
      if (cutoff && e.due_date > cutoff) continue;

      result[label.section].amount += Number(e.amount) || 0;
      result[label.section].count += 1;
      if (e.due_date < todayValue) {
        result[label.section].overdue += Number(e.amount) || 0;
      }
    }

    return result;
  }, [entries, labelById, scopeInfo, totalsPeriod, todayValue]);

  const periodText =
    totalsPeriod === "month"
      ? "this month"
      : totalsPeriod === "30d"
        ? "next 30 days"
        : "all upcoming";

  // If the chosen label disappears (deleted), fall back to all.
  useEffect(() => {
    if (totalsScope.startsWith("label:")) {
      const id = Number(totalsScope.slice(6));

      if (!labelById.has(id)) setTotalsScope("all");
    }
  }, [totalsScope, labelById]);

  // ── calendar layout ──
  const weeks = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const end = addDays(startOfWeek(endOfMonth(month), { weekStartsOn: 0 }), 6);
    const days: Date[] = [];

    for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);

    const rows: Date[][] = [];

    for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));

    return rows;
  }, [month]);

  const selectedDayValue = dateValue(selectedDate);
  const selectedDayEntries = entriesByDate.get(selectedDayValue) ?? [];

  const openEntries = useMemo(
    () => filteredEntries.filter((e) => !e.is_settled),
    [filteredEntries],
  );

  const goToday = () => {
    setMonth(startOfMonth(today));
    setSelectedDate(today);
  };
  const goPrev = () => setMonth((v) => subMonths(v, 1));
  const goNext = () => setMonth((v) => addMonths(v, 1));

  // ── labels: create / rename / delete ──
  // No parentId -> a new top-level group beside Dues and Collections.
  const openNewLabel = (parentId?: number) => {
    setLabelForm({ name: "", parent_id: parentId ?? "" });
    setLabelDialog({ mode: "create" });
  };

  const openRenameLabel = (label: DcLabel) => {
    setLabelForm({ name: label.name, parent_id: "" });
    setLabelDialog({ mode: "rename", id: label.id });
  };

  const submitLabel = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = labelForm.name.trim();

    if (!name) {
      toast.error("Enter the label name.");

      return;
    }
    if (!labelDialog) return;
    setSavingLabel(true);
    try {
      if (labelDialog.mode === "rename" && labelDialog.id != null) {
        const updated = await updateDcLabel(labelDialog.id, name);

        setLabels((prev) =>
          prev.map((l) => (l.id === updated.id ? updated : l)),
        );
        toast.success("Label renamed.");
      } else {
        const parent =
          labelForm.parent_id !== ""
            ? labelById.get(Number(labelForm.parent_id))
            : undefined;
        const created = await createDcLabel({
          section: parent?.section ?? "custom",
          parent_id: parent ? parent.id : null,
          name,
        });

        setLabels((prev) => [...prev, created]);
        if (created.parent_id != null) {
          setCollapsed((prev) => {
            const next = new Set(prev);

            next.delete(`l:${created.parent_id}`);

            return next;
          });
        }
        toast.success("Label created.");
      }
      setLabelDialog(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save the label.",
      );
    } finally {
      setSavingLabel(false);
    }
  };

  const deleteLabel = async (label: DcLabel) => {
    if (label.is_system) return;

    const ids = descendantIds(label.id);
    const entryCount = entries.filter((e) => ids.includes(e.label_id)).length;

    const subCount = ids.length - 1;
    const parts = [
      subCount > 0 ? `${subCount} sub-label${subCount === 1 ? "" : "s"}` : "",
      entryCount > 0
        ? `${entryCount} entr${entryCount === 1 ? "y" : "ies"}`
        : "",
    ].filter(Boolean);

    if (
      !(await askConfirm(
        `Delete "${label.name}"?`,
        `${parts.length > 0 ? `This will also delete ${parts.join(" and ")}. ` : ""}This cannot be undone.`,
      ))
    )
      return;

    try {
      await deleteDcLabel(label.id);
      setLabels((prev) => prev.filter((l) => !ids.includes(l.id)));
      setEntries((prev) => prev.filter((e) => !ids.includes(e.label_id)));
      setHiddenIds((prev) => {
        const next = new Set(prev);

        for (const id of ids) next.delete(id);

        return next;
      });
      toast.success("Label deleted.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to delete the label.",
      );
    }
  };

  // ── entries: create / edit / delete ──
  const replaceEntry = (updated: DcEntry) =>
    setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));

  const openCreate = (date?: Date) => {
    if (labels.length === 0) {
      toast.error("Add a label first using + New label.");

      return;
    }

    setEditingId(null);
    setForm({ ...EMPTY_FORM, due_date: dateValue(date ?? selectedDate) });
    setFormOpen(true);
  };

  const openEdit = (entry: DcEntry) => {
    setSelectedId(null);
    setEditingId(entry.id);
    setForm({
      label_id: entry.label_id,
      particulars: entry.particulars,
      amount: String(entry.amount),
      due_date: entry.due_date.slice(0, 10),
      repeat: "none",
      repeat_until: "",
    });
    setFormOpen(true);
  };

  const submitForm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const amount = Number(form.amount);

    if (form.label_id === "") {
      toast.error("Choose a label.");

      return;
    }
    if (!form.particulars.trim()) {
      toast.error("Enter the particulars.");

      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid amount.");

      return;
    }
    if (!form.due_date) {
      toast.error("Choose the due date.");

      return;
    }

    const payload = {
      label_id: Number(form.label_id),
      particulars: form.particulars.trim(),
      amount,
      due_date: form.due_date,
      repeat: form.repeat,
      repeat_until:
        form.repeat !== "none" && form.repeat_until
          ? form.repeat_until
          : undefined,
    };
    let lastRepeatDate = "";

    setSaving(true);
    try {
      if (editingId != null) {
        replaceEntry(await updateDcEntry(editingId, payload));
        if (payload.repeat !== "none") await loadAll(); // new repeats were created
      } else {
        const created = await createDcEntry(payload);

        if (created.length > 1) {
          lastRepeatDate = created[created.length - 1].due_date;
        }
        setEntries((prev) => [...prev, ...created]);
      }

      // Make sure the entry is visible on the calendar after saving.
      setHiddenIds((prev) => {
        if (!prev.has(payload.label_id)) return prev;

        const next = new Set(prev);

        next.delete(payload.label_id);

        return next;
      });
      toast.success(
        editingId != null
          ? "Entry updated."
          : lastRepeatDate
            ? `Entry added. It repeats until ${formatDay(lastRepeatDate)}.`
            : "Entry added.",
      );
      setFormOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to save the entry.",
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = async (entry: DcEntry) => {
    // Repeating entry: offer to remove the later repeats too.
    const laterCount = entry.series_id
      ? entries.filter(
          (e) => e.series_id === entry.series_id && e.due_date > entry.due_date,
        ).length
      : 0;
    let following = false;

    if (laterCount > 0) {
      const choice = await askChoice({
        title: `Delete "${entry.particulars}"?`,
        description: `This entry repeats, and ${laterCount} later repeat${laterCount === 1 ? " is" : "s are"} scheduled. This cannot be undone.`,
        actions: [
          { label: "Delete only this", value: "one" },
          {
            label: `Delete this and ${laterCount} later`,
            value: "following",
          },
        ],
      });

      if (!choice) return;
      following = choice === "following";
    } else if (
      !(await askConfirm(
        `Delete "${entry.particulars}"?`,
        "This cannot be undone.",
      ))
    ) {
      return;
    }

    try {
      await deleteDcEntry(entry.id, following ? "following" : undefined);
      setEntries((prev) =>
        prev.filter((e) =>
          following
            ? !(e.series_id === entry.series_id && e.due_date >= entry.due_date)
            : e.id !== entry.id,
        ),
      );
      setSelectedId(null);
      toast.success("Entry deleted.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to delete the entry.",
      );
    }
  };

  const toggleSettled = async (entry: DcEntry) => {
    setBusy(true);
    try {
      replaceEntry(await setDcEntrySettled(entry.id, !entry.is_settled));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to update the entry.",
      );
    } finally {
      setBusy(false);
    }
  };

  const onProofChosen = async (
    event: React.ChangeEvent<HTMLInputElement>,
    entry: DcEntry,
  ) => {
    const file = event.target.files?.[0];

    event.target.value = "";
    if (!file) return;

    setBusy(true);
    try {
      replaceEntry(await uploadDcProof(entry.id, file));
      toast.success("Proof uploaded.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to upload the proof.",
      );
    } finally {
      setBusy(false);
    }
  };

  const removeProof = async (entry: DcEntry) => {
    if (
      !(await askConfirm(
        "Remove the proof?",
        "The uploaded file will be removed from this entry.",
        "Remove",
      ))
    )
      return;

    setBusy(true);
    try {
      replaceEntry(await removeDcProof(entry.id));
      toast.success("Proof removed.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to remove the proof.",
      );
    } finally {
      setBusy(false);
    }
  };

  const selectedEntry =
    selectedId != null
      ? (entries.find((e) => e.id === selectedId) ?? null)
      : null;
  const selectedMeta = selectedEntry
    ? SECTION_META[sectionOf(selectedEntry)]
    : null;
  // The next date in the same repeating series.
  const nextRepeat = selectedEntry?.series_id
    ? (entries
        .filter(
          (e) =>
            e.series_id === selectedEntry.series_id &&
            e.due_date > selectedEntry.due_date,
        )
        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] ?? null)
    : null;

  // ── render pieces ──
  const entryBar = (entry: DcEntry) => {
    const section = sectionOf(entry);
    const st = entry.is_settled ? DONE_STYLE : SECTION_META[section].style;
    const label = labelById.get(entry.label_id);

    return (
      <button
        key={entry.id}
        className={`flex w-full min-w-0 items-center gap-1.5 rounded border-l-[3px] px-1.5 py-0.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${st.bar} ${st.border}`}
        title={entryTitle(entry)}
        type="button"
        onClick={() => setSelectedId(entry.id)}
      >
        {entry.is_settled && <Check className="h-3 w-3 shrink-0" />}
        <span
          className={`min-w-0 flex-1 truncate font-medium ${entry.is_settled ? "line-through" : ""}`}
        >
          {label?.name ?? "Entry"}
        </span>
        <span className="shrink-0 tabular-nums opacity-80">
          {moneyShort(entry.amount)}
        </span>
      </button>
    );
  };

  const statusChip = (entry: DcEntry) => {
    const meta = SECTION_META[sectionOf(entry)];

    if (entry.is_settled) {
      return (
        <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
          {meta.doneLabel}
        </span>
      );
    }
    if (isOverdue(entry)) {
      return (
        <span className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
          Overdue
        </span>
      );
    }

    return (
      <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
        {meta.openLabel}
      </span>
    );
  };

  // level: 0 = top-level group (Dues / Collections / custom), 1+ = nested
  const renderNode = (label: DcLabel, level: number): React.ReactNode => {
    const kids = childrenOf.get(label.id) ?? [];
    const ids = descendantIds(label.id);
    const state = checkState(ids);
    const key = `l:${label.id}`;
    const isCollapsed = collapsed.has(key);
    const open = openCountOf(ids);
    const meta = SECTION_META[label.section];
    const isGroup = level === 0;

    const row = (
      <div
        className={`group flex items-center gap-1.5 rounded-lg py-1 pr-1 hover:bg-slate-50 ${isGroup ? "px-1" : ""}`}
        style={isGroup ? undefined : { paddingLeft: (level - 1) * 14 + 4 }}
      >
        <button
          aria-label={isCollapsed ? "Expand" : "Collapse"}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:text-slate-700"
          style={{
            visibility: kids.length > 0 || isGroup ? "visible" : "hidden",
          }}
          type="button"
          onClick={() => toggleCollapsed(key)}
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>
        <TriCheck
          dotClass={meta.style.dot}
          label={`Show ${label.name} on the calendar`}
          state={state}
          onToggle={() => toggleIds(ids)}
        />
        <span
          className={`min-w-0 flex-1 truncate text-sm ${isGroup ? "font-semibold" : ""} ${state === "none" ? "text-slate-400" : isGroup ? "text-slate-900" : "text-slate-800"}`}
          title={pathText(label.id)}
        >
          {label.name}
        </span>
        {open > 0 && (
          <span
            className="text-xs tabular-nums text-slate-400"
            title={`${open} open`}
          >
            {open}
          </span>
        )}
        <span
          className={`flex shrink-0 items-center ${isGroup ? "" : "xl:opacity-0 xl:transition-opacity xl:group-focus-within:opacity-100 xl:group-hover:opacity-100"}`}
        >
          {level + 1 < MAX_DEPTH && (
            <button
              aria-label={`Add a sub-label under ${label.name}`}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              title="Add sub-label"
              type="button"
              onClick={() => openNewLabel(label.id)}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
          {!label.is_system && (
            <>
              <button
                aria-label={`Rename ${label.name}`}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                title="Rename"
                type="button"
                onClick={() => openRenameLabel(label)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                aria-label={`Delete ${label.name}`}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                title="Delete"
                type="button"
                onClick={() => void deleteLabel(label)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </span>
      </div>
    );

    const children = !isCollapsed ? (
      kids.length > 0 ? (
        <div className={isGroup ? "mt-1" : undefined}>
          {kids.map((k) => renderNode(k, level + 1))}
        </div>
      ) : isGroup ? (
        <p className="px-2 pb-2 pt-1 text-xs text-slate-500">
          No labels yet. Use + to add one.
        </p>
      ) : null
    ) : null;

    if (isGroup) {
      return (
        <div key={label.id} className="rounded-xl border border-slate-200 p-2">
          {row}
          {children}
        </div>
      );
    }

    return (
      <div key={label.id}>
        {row}
        {children}
      </div>
    );
  };

  const renderLabelOptions = () =>
    ALL_SECTIONS.map((section) => (
      <optgroup key={section} label={SECTION_META[section].name}>
        {treeOrder
          .filter(({ label }) => label.section === section)
          .map(({ label, depth }) => (
            <option key={label.id} value={String(label.id)}>
              {optionText(depth, label.name)}
            </option>
          ))}
      </optgroup>
    ));

  const dayCell = (day: Date, minHeight: number, limit: number) => {
    const value = dateValue(day);
    const dayEntries = entriesByDate.get(value) ?? [];
    const isToday = isSameDay(day, today);
    const isSelected = isSameDay(day, selectedDate);
    const inMonth = isSameMonth(day, month);

    return (
      <div
        key={value}
        className={`border-r border-slate-100 p-1.5 last:border-r-0 sm:p-2 ${!inMonth ? "bg-slate-50/70" : ""} ${isSelected ? "bg-cyan-50/60" : ""}`}
        style={{ minWidth: 0, minHeight }}
      >
        <button
          aria-label={`View entries for ${format(day, "MMMM d, yyyy")}`}
          aria-pressed={isSelected}
          className={`mb-1 flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${isToday ? "bg-cyan-700 font-semibold text-white" : inMonth ? "text-slate-800 hover:bg-slate-100" : "text-slate-400"} ${isSelected && !isToday ? "ring-2 ring-cyan-600" : ""}`}
          type="button"
          onClick={() => setSelectedDate(day)}
        >
          {format(day, "d")}
        </button>
        <div className="space-y-1">
          {dayEntries.slice(0, limit).map((e) => entryBar(e))}
          {dayEntries.length > limit && (
            <button
              className="px-1 text-xs font-medium text-cyan-700 hover:underline"
              type="button"
              onClick={() => setSelectedDate(day)}
            >
              +{dayEntries.length - limit} more
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="mx-auto max-w-[1600px] space-y-5 p-1 sm:p-2">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 sm:h-12 sm:w-12">
                <Banknote className="h-6 w-6 text-white sm:h-7 sm:w-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Dues &amp; Collections
                </h1>
                <p className="mt-1 text-sm text-blue-100">
                  What we need to pay and what we need to collect, by due date.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="text-blue-100">
                Showing{" "}
                <span className="font-semibold text-white">
                  {filteredEntries.length}
                </span>{" "}
                {filteredEntries.length === 1 ? "entry" : "entries"}
              </span>
              <span className="hidden h-4 w-px bg-white/30 sm:block" />
              <span className="inline-flex items-center gap-2 text-blue-100">
                <span className="h-2 w-2 rounded-full bg-amber-300" />
                <span>
                  <span className="font-semibold text-white">
                    {stats.dueToday}
                  </span>{" "}
                  due today
                </span>
              </span>
              <span className="inline-flex items-center gap-2 text-blue-100">
                <span className="h-2 w-2 rounded-full bg-rose-300" />
                <span>
                  <span className="font-semibold text-white">
                    {stats.overdue}
                  </span>{" "}
                  overdue
                </span>
              </span>
            </div>
          </div>
          <Button
            className="h-11 shrink-0 bg-white px-5 font-semibold text-blue-700 shadow-md transition-colors hover:bg-blue-50"
            onClick={() => openCreate()}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add entry
          </Button>
        </div>
      </header>

      {/* Page tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 shadow-sm">
        <div className="flex gap-1">
          {(
            [
              ["records", "Dues & Collections"],
              ["logs", "Logs"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              className={`-mb-px border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                pageTab === key
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
              type="button"
              onClick={() => setPageTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {pageTab === "logs" ? (
        <DuesCollectionsLogs />
      ) : (
        <>
          {/* Totals */}
          <Card className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid flex-1 gap-3 sm:grid-cols-2">
                {SECTIONS.map((section) => {
                  const meta = SECTION_META[section];
                  const excluded =
                    scopeInfo.section !== null && scopeInfo.section !== section;
                  const Icon =
                    section === "dues" ? ArrowUpRight : ArrowDownLeft;

                  return (
                    <div
                      key={section}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 p-4"
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.style.chip}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">
                          {meta.totalLabel} · {periodText}
                        </p>
                        <p className="truncate text-2xl font-bold tabular-nums text-slate-900">
                          {excluded ? "—" : money(totals[section].amount)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {excluded
                            ? "Not in this selection"
                            : `${totals[section].count} open ${totals[section].count === 1 ? "entry" : "entries"}${totals[section].overdue > 0 ? ` · ${money(totals[section].overdue)} overdue` : ""}`}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-[34rem]">
                <div className="w-full sm:w-1/2">
                  <Field label="Due">
                    <select
                      className={selectClass}
                      value={totalsPeriod}
                      onChange={(event) =>
                        setTotalsPeriod(
                          event.target.value as "month" | "30d" | "all",
                        )
                      }
                    >
                      <option value="month">This month (incl. overdue)</option>
                      <option value="30d">Next 30 days (incl. overdue)</option>
                      <option value="all">All upcoming</option>
                    </select>
                  </Field>
                </div>
                <div className="w-full sm:w-1/2">
                  <Field label="Totals for">
                    <select
                      className={selectClass}
                      value={totalsScope}
                      onChange={(event) => setTotalsScope(event.target.value)}
                    >
                      <option value="all">All categories</option>
                      <option value="section:dues">All Dues</option>
                      <option value="section:collections">
                        All Collections
                      </option>
                      {ALL_SECTIONS.map((section) => (
                        <optgroup
                          key={section}
                          label={SECTION_META[section].name}
                        >
                          {treeOrder
                            .filter(({ label }) => label.section === section)
                            .map(({ label, depth }) => (
                              <option
                                key={label.id}
                                value={`label:${label.id}`}
                              >
                                {optionText(depth, label.name)}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            </div>
          </Card>

          {/* Toolbar */}
          <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="space-y-3 border-b border-slate-100 p-4 sm:p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center">
                <div
                  aria-label="Calendar view"
                  className="inline-flex shrink-0 self-start rounded-lg bg-slate-50 p-1"
                  role="tablist"
                  style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}
                >
                  {(
                    [
                      ["calendar", "Month", CalendarDays],
                      ["list", "List", List],
                      ["pending", "Pending", ClipboardList],
                      ["ledger", "Ledger", BookOpen],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      aria-selected={view === key}
                      className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${view === key ? "bg-white text-cyan-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                      role="tab"
                      style={TAB_STYLE}
                      type="button"
                      onClick={() => setView(key)}
                    >
                      <Icon className="h-4 w-4" /> {label}
                    </button>
                  ))}
                </div>
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    aria-label="Search entries"
                    className="pl-9"
                    placeholder="Search by particulars, label or amount"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    aria-controls="dc-filters"
                    aria-expanded={filtersOpen}
                    variant="outline"
                    onClick={() => setFiltersOpen((open) => !open)}
                  >
                    <SlidersHorizontal className="h-4 w-4" /> Filters
                    {activeFilterCount > 0 && (
                      <span className="ml-1 rounded-full bg-cyan-700 px-1.5 text-xs font-semibold text-white">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                  <Button
                    aria-pressed={panelOpen}
                    variant="outline"
                    onClick={() => setPanelOpen((open) => !open)}
                  >
                    <PanelRight className="h-4 w-4" /> Labels
                  </Button>
                  {(activeFilterCount > 0 || search || hiddenIds.size > 0) && (
                    <Button variant="ghost" onClick={clearFilters}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              {filtersOpen && (
                <div
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-3"
                  id="dc-filters"
                >
                  <Field label="Status">
                    <select
                      className={selectClass}
                      value={statusFilter}
                      onChange={(event) =>
                        setStatusFilter(event.target.value as StatusFilter)
                      }
                    >
                      <option value="all">All</option>
                      <option value="open">Open (unpaid / uncollected)</option>
                      <option value="settled">Done (paid / collected)</option>
                    </select>
                  </Field>
                  <Field label="Due from">
                    <Input
                      type="date"
                      value={fromFilter}
                      onChange={(event) => setFromFilter(event.target.value)}
                    />
                  </Field>
                  <Field label="Due to">
                    <Input
                      min={fromFilter || undefined}
                      type="date"
                      value={toFilter}
                      onChange={(event) => setToFilter(event.target.value)}
                    />
                  </Field>
                </div>
              )}
            </div>

            <div
              className={`grid items-start gap-6 ${panelOpen ? "xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}
            >
              {view === "pending" ? (
                /* ───────── PENDING PANEL (spreadsheet look, image 1) ───────── */
                <div className="min-w-0 space-y-6 overflow-x-auto p-4">
                  <div
                    className="flex flex-wrap items-center gap-3 bg-slate-200 px-3 py-2"
                    style={{ border: SHEET_BORDER, minWidth: 560 }}
                  >
                    <span className="min-w-0 flex-1 text-center text-lg font-bold uppercase">
                      {pendingTitle}
                    </span>
                    <select
                      aria-label="Show"
                      className="h-8 rounded-md border border-input bg-white px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
                      value={pendingSection}
                      onChange={(event) =>
                        setPendingSection(event.target.value as PendingSection)
                      }
                    >
                      <option value="dues">Dues</option>
                      <option value="collections">Collections</option>
                      <option value="all">Both</option>
                    </select>
                    <select
                      aria-label="Due range"
                      className="h-8 rounded-md border border-input bg-white px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
                      value={pendingRange}
                      onChange={(event) =>
                        setPendingRange(
                          event.target.value as "due" | "30d" | "all",
                        )
                      }
                    >
                      <option value="due">Due &amp; overdue</option>
                      <option value="30d">Next 30 days</option>
                      <option value="all">All upcoming</option>
                    </select>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        checked={showCleared}
                        className="h-4 w-4 accent-cyan-700"
                        type="checkbox"
                        onChange={(event) =>
                          setShowCleared(event.target.checked)
                        }
                      />
                      Show cleared
                    </label>
                    <span className="text-sm font-bold tabular-nums">
                      {plain(pendingGrandTotal)}
                    </span>
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading
                      entries
                    </div>
                  ) : pendingGroups.length === 0 ? (
                    <p className="p-10 text-center text-sm text-slate-500">
                      No groups to show. Add a label under Dues or Collections
                      first.
                    </p>
                  ) : (
                    pendingGroups.map(({ label, rows, total }) => {
                      const blanks = Math.max(0, 2 - rows.length); // blank rows like the sheet
                      const doneWord =
                        SECTION_META[label.section].doneLabel.toLowerCase();

                      return (
                        <table
                          key={label.id}
                          className="w-full border-collapse text-sm"
                          style={{ tableLayout: "fixed", minWidth: 560 }}
                        >
                          <colgroup>
                            <col style={{ width: 120 }} />
                            <col style={{ width: "26%" }} />
                            <col />
                            <col style={{ width: "20%" }} />
                          </colgroup>
                          <thead>
                            <tr>
                              <th />
                              <th
                                className={`${CELL} bg-slate-100 text-center font-bold uppercase`}
                                colSpan={3}
                              >
                                {label.name}
                              </th>
                            </tr>
                            <tr className="bg-slate-200">
                              <th />
                              <th className={`${CELL} text-center`}>DATE</th>
                              <th className={`${CELL} text-center`}>
                                PARTICULARS
                              </th>
                              <th className={`${CELL} text-center`}>AMOUNT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((e) => (
                              <tr
                                key={e.id}
                                className={
                                  e.is_settled
                                    ? "text-slate-400 line-through"
                                    : ""
                                }
                                style={{ height: 29 }}
                              >
                                {/* outside the table: tick when paid -> it clears */}
                                <td className="pr-2 text-right align-middle">
                                  <label className="inline-flex items-center gap-1.5 text-xs italic text-slate-500 no-underline">
                                    <input
                                      checked={e.is_settled}
                                      className="h-4 w-4 accent-cyan-700"
                                      disabled={busy}
                                      type="checkbox"
                                      onChange={() => void toggleSettled(e)}
                                    />
                                    <span style={{ textDecoration: "none" }}>
                                      {e.is_settled
                                        ? `${doneWord}`
                                        : `${doneWord}?`}
                                    </span>
                                  </label>
                                </td>
                                <td
                                  className={`${CELL} ${isOverdue(e) ? "font-medium text-rose-600" : ""}`}
                                >
                                  {longDay(e.due_date)}
                                </td>
                                <td className={`${CELL} truncate`}>
                                  <button
                                    className="w-full truncate text-left hover:underline"
                                    title={pathText(e.label_id)}
                                    type="button"
                                    onClick={() => setSelectedId(e.id)}
                                  >
                                    {e.particulars}
                                  </button>
                                </td>
                                <td
                                  className={`${CELL} text-right tabular-nums`}
                                >
                                  {plain(e.amount)}
                                </td>
                              </tr>
                            ))}
                            {Array.from({ length: blanks }).map((_, i) => (
                              <tr key={`blank-${i}`} style={{ height: 29 }}>
                                <td />
                                <td className={CELL} />
                                <td className={CELL} />
                                <td className={CELL} />
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-200 font-bold">
                              <td />
                              <td className={`${CELL} text-right`} colSpan={2}>
                                TOTAL
                              </td>
                              <td className={`${CELL} text-right tabular-nums`}>
                                {plain(total)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      );
                    })
                  )}
                </div>
              ) : view === "ledger" ? (
                /* ───────── LEDGER PANEL (spreadsheet look, image 2) ───────── */
                <div className="min-w-0 space-y-4 overflow-x-auto p-4">
                  <div className="max-w-md" style={{ minWidth: 260 }}>
                    <Field label="Ledger for">
                      <select
                        className={selectClass}
                        value={ledgerId != null ? String(ledgerId) : ""}
                        onChange={(event) =>
                          setLedgerLabelId(
                            event.target.value
                              ? Number(event.target.value)
                              : "",
                          )
                        }
                      >
                        {ledgerId == null && (
                          <option value="">Select a label</option>
                        )}
                        {renderLabelOptions()}
                      </select>
                    </Field>
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading
                      entries
                    </div>
                  ) : !ledger ? (
                    <p className="p-10 text-center text-sm text-slate-500">
                      Pick a label to see its ledger.
                    </p>
                  ) : (
                    <table
                      className="w-full border-collapse text-sm"
                      style={{ tableLayout: "fixed", minWidth: 700 }}
                    >
                      <colgroup>
                        <col style={{ width: "17%" }} />
                        <col />
                        <col style={{ width: "15%" }} />
                        <col style={{ width: "15%" }} />
                        <col style={{ width: "17%" }} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th
                            className={`${CELL} bg-slate-200 text-center font-bold`}
                            colSpan={5}
                          >
                            {ledger.label.name}
                          </th>
                        </tr>
                        <tr>
                          <th
                            className={`${CELL} bg-slate-400 text-center font-bold uppercase text-slate-900`}
                            colSpan={5}
                          >
                            {pathText(ledger.label.id)}
                          </th>
                        </tr>
                        <tr className="bg-white">
                          <td className={`${CELL} text-right tabular-nums`}>
                            ₱{plain(ledger.baseAmount)}
                          </td>
                          <td className={`${CELL} italic`}>
                            {ledger.repeatText}
                          </td>
                          <td
                            className={`${CELL} text-center font-bold`}
                            colSpan={2}
                          >
                            RUNNING BALANCE
                          </td>
                          <td
                            className={`${CELL} text-right font-bold tabular-nums ${ledger.balance < 0 ? "text-rose-700" : ""}`}
                          >
                            {sheetNum(ledger.balance)}
                          </td>
                        </tr>
                        <tr className="bg-white font-bold">
                          <th className={`${CELL} text-center`}>DATE</th>
                          <th className={`${CELL} text-center`}>PARTICULARS</th>
                          <th
                            className={`${CELL} text-center`}
                            style={{ backgroundColor: "#fde047" }}
                          >
                            DEPOSIT
                          </th>
                          <th
                            className={`${CELL} text-center`}
                            style={{
                              backgroundColor: "#ef4444",
                              color: "#fff",
                            }}
                          >
                            WITHDRAWAL
                          </th>
                          <th
                            className={`${CELL} text-center`}
                            style={{
                              backgroundColor: "#22c55e",
                              color: "#fff",
                            }}
                          >
                            OUTS. BALANCE
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.firstDue && (
                          <tr className="bg-slate-300 font-bold">
                            <td className={CELL} />
                            <td className={CELL}>
                              Start date: {longDay(ledger.firstDue)}
                            </td>
                            <td className={`${CELL} text-center`} colSpan={3}>
                              STARTING FUND
                            </td>
                          </tr>
                        )}
                        {ledger.empty && (
                          <tr>
                            <td
                              className={`${CELL} py-6 text-center text-slate-500`}
                              colSpan={5}
                            >
                              No entries for this label yet.
                            </td>
                          </tr>
                        )}
                        {ledger.lines.map((line) => {
                          const isCharge = line.kind === "charge";
                          const lineEntry = entries.find(
                            (e) => e.id === line.entryId,
                          );

                          return (
                            <tr
                              key={line.key}
                              className={
                                isCharge ? "bg-slate-200 font-bold" : "bg-white"
                              }
                              style={{ height: 29 }}
                            >
                              <td className={CELL}>{line.date}</td>
                              <td className={`${CELL} truncate`}>
                                <button
                                  className={`w-full truncate text-left hover:underline ${line.kind === "due" ? "italic" : ""}`}
                                  type="button"
                                  onClick={() => setSelectedId(line.entryId)}
                                >
                                  {line.text}
                                </button>
                              </td>
                              <td className={`${CELL} text-right tabular-nums`}>
                                {line.kind === "due" && lineEntry ? (
                                  <DepositInput
                                    amount={Number(lineEntry.amount) || 0}
                                    disabled={busy}
                                    onPay={() => void toggleSettled(lineEntry)}
                                  />
                                ) : line.kind === "payment" && lineEntry ? (
                                  <span className="inline-flex items-center justify-end gap-2">
                                    <button
                                      className="text-xs font-normal text-slate-400 hover:text-rose-600 hover:underline"
                                      disabled={busy}
                                      title="Undo this payment"
                                      type="button"
                                      onClick={() =>
                                        void toggleSettled(lineEntry)
                                      }
                                    >
                                      undo
                                    </button>
                                    {plain(line.deposit)}
                                  </span>
                                ) : (
                                  ""
                                )}
                              </td>
                              <td className={`${CELL} text-right tabular-nums`}>
                                {line.withdrawal ? plain(line.withdrawal) : ""}
                              </td>
                              <td
                                className={`${CELL} text-right tabular-nums ${line.balance < 0 ? "text-rose-700" : ""}`}
                              >
                                {sheetNum(line.balance)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="font-bold">
                          <td colSpan={2} />
                          <td className={`${CELL} text-right tabular-nums`}>
                            {plain(ledger.deposits)}
                          </td>
                          <td className={`${CELL} text-right tabular-nums`}>
                            {plain(ledger.withdrawals)}
                          </td>
                          <td
                            className={`${CELL} text-right tabular-nums ${ledger.balance < 0 ? "text-rose-700" : ""}`}
                          >
                            {sheetNum(ledger.balance)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                  <p className="text-xs text-slate-500">
                    Withdrawal = what is due. Deposit = what was paid (recorded
                    when you tick the entry as paid). Outstanding balance in
                    parentheses means still owed.
                  </p>
                </div>
              ) : view === "calendar" ? (
                /* ───────── MONTH PANEL ───────── */
                <div className="min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h2 className="text-lg font-semibold text-slate-900">
                      {format(month, "MMMM yyyy")}
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="outline" onClick={goToday}>
                        Today
                      </Button>
                      <Button
                        aria-label="Previous month"
                        size="icon"
                        variant="outline"
                        onClick={goPrev}
                      >
                        <ChevronLeft />
                      </Button>
                      <Button
                        aria-label="Next month"
                        size="icon"
                        variant="outline"
                        onClick={goNext}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="min-w-[640px]">
                      <div
                        className="border-b border-slate-200 bg-slate-50/70"
                        style={GRID_7}
                      >
                        {WEEKDAYS.map((day) => (
                          <div
                            key={day}
                            className="py-2 text-center text-xs font-medium text-slate-500"
                          >
                            {day}
                          </div>
                        ))}
                      </div>
                      <div className="divide-y divide-slate-200">
                        {weeks.map((week, weekIndex) => (
                          <div key={weekIndex} style={GRID_7}>
                            {week.map((day) => dayCell(day, 128, MAX_PER_DAY))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  {loading && (
                    <div className="flex items-center justify-center gap-2 border-t border-slate-100 p-6 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading
                      entries
                    </div>
                  )}
                  {!loading && filteredEntries.length === 0 && (
                    <p className="border-t border-slate-100 p-6 text-center text-sm text-slate-500">
                      No entries match these filters.
                    </p>
                  )}
                </div>
              ) : (
                /* ───────── LIST PANEL ───────── */
                <div className="min-w-0 overflow-hidden">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h2 className="font-semibold text-slate-900">
                      Entries{" "}
                      <span className="font-normal text-slate-500">
                        ({filteredEntries.length})
                      </span>
                    </h2>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSortAscending((current) => !current)}
                    >
                      Due date:{" "}
                      {sortAscending ? "earliest first" : "latest first"}
                    </Button>
                  </div>

                  {loading ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading
                      entries
                    </div>
                  ) : visibleEntries.length === 0 ? (
                    <div className="px-4 py-14 text-center">
                      <p className="font-medium text-slate-900">
                        No entries found
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Try a different search, or add a new entry.
                      </p>
                      {(activeFilterCount > 0 ||
                        search ||
                        hiddenIds.size > 0) && (
                        <Button
                          className="mt-4"
                          variant="outline"
                          onClick={clearFilters}
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Desktop table */}
                      <div className="hidden md:block">
                        <table className="w-full table-fixed text-left text-sm">
                          <thead className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                            <tr>
                              <th className="w-[34%] px-4 py-2.5 font-medium">
                                Particulars
                              </th>
                              <th className="w-[24%] px-3 py-2.5 font-medium">
                                Label
                              </th>
                              <th className="w-[14%] px-3 py-2.5 text-right font-medium">
                                Amount
                              </th>
                              <th className="w-[12%] px-3 py-2.5 font-medium">
                                Due date
                              </th>
                              <th className="w-[10%] px-3 py-2.5 font-medium">
                                Status
                              </th>
                              <th className="w-[96px] px-4 py-2.5 text-right font-medium">
                                <span className="sr-only">Actions</span>
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {visibleEntries.map((entry) => (
                              <tr
                                key={entry.id}
                                className="align-middle text-slate-700 hover:bg-slate-50/60"
                              >
                                <td className="px-4 py-3">
                                  <p
                                    className={`truncate font-medium ${entry.is_settled ? "text-slate-400 line-through" : "text-slate-900"}`}
                                    title={entry.particulars}
                                  >
                                    {entry.particulars}
                                  </p>
                                  {entry.proof_url && (
                                    <p className="flex items-center gap-1 text-xs text-slate-500">
                                      <Paperclip className="h-3 w-3" /> Proof
                                      attached
                                    </p>
                                  )}
                                </td>
                                <td className="px-3 py-3">
                                  <span
                                    className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 text-xs font-medium ${SECTION_META[sectionOf(entry)].style.chip}`}
                                    title={pathText(entry.label_id)}
                                  >
                                    {pathText(entry.label_id, false)}
                                  </span>
                                </td>
                                <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">
                                  {money(entry.amount)}
                                </td>
                                <td className="px-3 py-3">
                                  {formatDay(entry.due_date)}
                                </td>
                                <td className="px-3 py-3">
                                  {statusChip(entry)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setSelectedId(entry.id)}
                                  >
                                    Details
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile cards */}
                      <ul className="divide-y divide-slate-100 md:hidden">
                        {visibleEntries.map((entry) => (
                          <li key={entry.id}>
                            <button
                              className="flex w-full flex-col gap-0.5 p-4 text-left hover:bg-slate-50"
                              type="button"
                              onClick={() => setSelectedId(entry.id)}
                            >
                              <span className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-medium ${entry.is_settled ? "text-slate-400 line-through" : "text-slate-900"}`}
                                >
                                  {entry.particulars}
                                </span>
                                <span className="font-semibold tabular-nums text-slate-900">
                                  {money(entry.amount)}
                                </span>
                              </span>
                              <span className="text-xs text-slate-500">
                                {pathText(entry.label_id)} ·{" "}
                                {formatDay(entry.due_date)}
                              </span>
                              <span className="mt-1">{statusChip(entry)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
                        <span className="text-slate-500">
                          Showing {(page - 1) * PAGE_SIZE + 1}–
                          {Math.min(page * PAGE_SIZE, filteredEntries.length)}{" "}
                          of {filteredEntries.length}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500">
                            Page {page} of {pages}
                          </span>
                          <Button
                            disabled={page <= 1}
                            size="sm"
                            variant="outline"
                            onClick={() => setPage((current) => current - 1)}
                          >
                            Previous
                          </Button>
                          <Button
                            disabled={page >= pages}
                            size="sm"
                            variant="outline"
                            onClick={() => setPage((current) => current + 1)}
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ───────── RIGHT PANEL (collapsible) ───────── */}
              {panelOpen && (
                <aside className="w-full space-y-4 self-start justify-self-end p-4 xl:w-[340px] xl:pl-0">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-semibold text-slate-900">Labels</h2>
                      <div className="flex items-center gap-3">
                        {hiddenIds.size > 0 && (
                          <button
                            className="text-xs font-medium text-cyan-700 hover:underline"
                            type="button"
                            onClick={() => setHiddenIds(new Set())}
                          >
                            Show all
                          </button>
                        )}
                        <button
                          className="inline-flex items-center gap-1 text-sm font-medium text-cyan-700 hover:underline"
                          type="button"
                          onClick={() => openNewLabel()}
                        >
                          <Plus className="h-4 w-4" /> New label
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Check a label to show its entries on the calendar and in
                      the Pending view.
                    </p>
                    <div className="mt-3 space-y-3">
                      {rootLabels.map((root) => renderNode(root, 0))}
                    </div>
                  </div>

                  {view === "calendar" && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-semibold text-slate-900">
                            {isSameDay(selectedDate, today)
                              ? "Today"
                              : format(selectedDate, "EEEE, MMM d")}
                          </h2>
                          <p className="text-xs text-slate-500">
                            {selectedDayEntries.length === 0
                              ? "No entries."
                              : `${selectedDayEntries.length} ${selectedDayEntries.length === 1 ? "entry" : "entries"}`}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openCreate(selectedDate)}
                        >
                          <Plus className="h-4 w-4" /> Add
                        </Button>
                      </div>
                      {selectedDayEntries.length > 0 && (
                        <div className="mt-3 divide-y divide-slate-100">
                          {selectedDayEntries.map((entry) => (
                            <EntryRow
                              key={entry.id}
                              amount={moneyShort(entry.amount)}
                              done={entry.is_settled}
                              dotClass={
                                entry.is_settled
                                  ? DONE_STYLE.dot
                                  : SECTION_META[sectionOf(entry)].style.dot
                              }
                              meta={pathText(entry.label_id)}
                              overdue={isOverdue(entry)}
                              title={entry.particulars}
                              onOpen={() => setSelectedId(entry.id)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h2 className="font-semibold text-slate-900">
                      Open entries
                    </h2>
                    {openEntries.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-500">
                        Nothing unpaid or uncollected.
                      </p>
                    ) : (
                      <div className="mt-3 divide-y divide-slate-100">
                        {openEntries.slice(0, 5).map((entry) => (
                          <EntryRow
                            key={entry.id}
                            amount={moneyShort(entry.amount)}
                            done={false}
                            dotClass={SECTION_META[sectionOf(entry)].style.dot}
                            meta={`${isOverdue(entry) ? "Overdue · " : ""}${formatDay(entry.due_date)} · ${pathText(entry.label_id, false)}`}
                            overdue={isOverdue(entry)}
                            title={entry.particulars}
                            onOpen={() => setSelectedId(entry.id)}
                          />
                        ))}
                      </div>
                    )}
                    {openEntries.length > 5 && (
                      <button
                        className="mt-3 text-sm font-medium text-cyan-700 hover:underline"
                        type="button"
                        onClick={() => setView("list")}
                      >
                        See all entries
                      </button>
                    )}
                  </div>
                </aside>
              )}
            </div>
          </Card>
        </>
      )}

      {/* New label / rename label */}
      <Dialog
        open={!!labelDialog}
        onOpenChange={(open) => !open && setLabelDialog(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {labelDialog?.mode === "rename" ? "Rename label" : "New label"}
            </DialogTitle>
            <DialogDescription>
              {labelDialog?.mode === "rename"
                ? "Change the name of this label."
                : labelForm.parent_id !== ""
                  ? `This will be added under "${labelById.get(Number(labelForm.parent_id))?.name ?? ""}".`
                  : "This creates a new group beside Dues and Collections."}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submitLabel}>
            <Field label="Label name" required>
              <Input
                autoFocus
                maxLength={100}
                placeholder="e.g. For Payment"
                value={labelForm.name}
                onChange={(event) =>
                  setLabelForm({ ...labelForm, name: event.target.value })
                }
              />
            </Field>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLabelDialog(null)}
              >
                Cancel
              </Button>
              <Button
                className="bg-[#0e7490] text-white hover:bg-[#0c4a6e]"
                disabled={savingLabel}
                type="submit"
              >
                {savingLabel ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {labelDialog?.mode === "rename" ? "Save" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / edit entry */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-0 p-0">
          <DialogHeader className="border-b border-slate-200 px-6 py-4">
            <DialogTitle>
              {editingId != null ? "Edit entry" : "Add entry"}
            </DialogTitle>
            <DialogDescription>
              Pick a label, then enter the particulars, amount and due date.
            </DialogDescription>
          </DialogHeader>
          <form className="flex min-h-0 flex-1 flex-col" onSubmit={submitForm}>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <Field label="Label" required>
                <select
                  className={selectClass}
                  value={String(form.label_id)}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      label_id: event.target.value
                        ? Number(event.target.value)
                        : "",
                    })
                  }
                >
                  <option value="">Select a label</option>
                  {renderLabelOptions()}
                </select>
              </Field>

              <Field label="Particulars" required>
                <textarea
                  className={textareaClass}
                  maxLength={500}
                  placeholder="e.g. Electric bill – November 2026"
                  rows={3}
                  value={form.particulars}
                  onChange={(event) =>
                    setForm({ ...form, particulars: event.target.value })
                  }
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Amount (₱)" required>
                  <Input
                    inputMode="decimal"
                    min="0"
                    placeholder="0.00"
                    step="0.01"
                    type="number"
                    value={form.amount}
                    onChange={(event) =>
                      setForm({ ...form, amount: event.target.value })
                    }
                  />
                </Field>
                <Field label="Due date" required>
                  <Input
                    required
                    type="date"
                    value={form.due_date}
                    onChange={(event) =>
                      setForm({ ...form, due_date: event.target.value })
                    }
                  />
                </Field>
              </div>

              {
                <Field
                  hint={
                    editingId != null
                      ? "Choosing a repeat rebuilds the later unpaid dates of this entry."
                      : undefined
                  }
                  label="Repeat"
                >
                  <select
                    className={selectClass}
                    value={form.repeat}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        repeat: event.target.value as DcRepeat,
                      })
                    }
                  >
                    {REPEAT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>
              }
              {form.repeat !== "none" && (
                <Field
                  hint="Leave empty to use the default (52 weeks / 12 months / 10 years)."
                  label="Repeat until"
                >
                  <Input
                    min={form.due_date || undefined}
                    type="date"
                    value={form.repeat_until}
                    onChange={(event) =>
                      setForm({ ...form, repeat_until: event.target.value })
                    }
                  />
                </Field>
              )}
            </div>
            <DialogFooter className="border-t border-slate-200 px-6 py-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button
                className="bg-[#0e7490] text-white hover:bg-[#0c4a6e]"
                disabled={saving}
                type="submit"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {editingId != null ? "Save changes" : "Add entry"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Entry details */}
      <Dialog
        open={!!selectedEntry}
        onOpenChange={(open) => !open && setSelectedId(null)}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          {selectedEntry && selectedMeta && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6">
                  {selectedEntry.particulars}
                </DialogTitle>
                <DialogDescription>
                  {pathText(selectedEntry.label_id)}
                </DialogDescription>
                <span className="mt-1 inline-flex w-fit items-center gap-2">
                  {statusChip(selectedEntry)}
                  {selectedEntry.repeat && selectedEntry.repeat !== "none" && (
                    <span className="text-xs text-slate-500">
                      Repeats{" "}
                      {REPEAT_OPTIONS.find(
                        (o) => o.value === selectedEntry.repeat,
                      )?.short ?? ""}
                    </span>
                  )}
                </span>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Amount</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                    {money(selectedEntry.amount)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-4">
                  <p className="text-xs text-slate-500">Due date</p>
                  <p className="mt-0.5 text-lg font-semibold text-slate-900">
                    {formatDay(selectedEntry.due_date)}
                  </p>
                </div>
              </div>

              {selectedEntry.repeat && selectedEntry.repeat !== "none" && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm">
                  <span className="text-slate-500">Next billing</span>
                  <span className="font-medium text-slate-900">
                    {nextRepeat
                      ? formatDay(nextRepeat.due_date)
                      : "No more scheduled repeats"}
                  </span>
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-3">
                <input
                  checked={selectedEntry.is_settled}
                  className="h-4 w-4 accent-cyan-700"
                  disabled={busy}
                  type="checkbox"
                  onChange={() => void toggleSettled(selectedEntry)}
                />
                <span className="flex-1 text-sm font-medium text-slate-900">
                  Mark as {selectedMeta.doneLabel}
                </span>
                {selectedEntry.is_settled && selectedEntry.settled_at && (
                  <span className="text-xs text-slate-500">
                    {format(
                      new Date(selectedEntry.settled_at),
                      "MMM d, yyyy p",
                    )}
                  </span>
                )}
              </label>

              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  Proof of payment
                </p>
                <input
                  ref={fileRef}
                  accept="image/*,application/pdf"
                  className="hidden"
                  type="file"
                  onChange={(event) => void onProofChosen(event, selectedEntry)}
                />
                {selectedEntry.proof_url ? (
                  <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                    {IMAGE_RE.test(selectedEntry.proof_url) && (
                      <a
                        href={selectedEntry.proof_url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          alt="Proof of payment"
                          className="max-h-56 w-full rounded-md border border-slate-100 object-contain"
                          src={selectedEntry.proof_url}
                        />
                      </a>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        className="inline-flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm font-medium text-cyan-700 hover:underline"
                        href={selectedEntry.proof_url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {selectedEntry.proof_name ?? "View proof"}
                        </span>
                      </a>
                      <Button
                        disabled={busy}
                        size="sm"
                        type="button"
                        variant="outline"
                        onClick={() => fileRef.current?.click()}
                      >
                        <Upload className="h-4 w-4" /> Replace
                      </Button>
                      <Button
                        className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                        disabled={busy}
                        size="sm"
                        type="button"
                        variant="ghost"
                        onClick={() => void removeProof(selectedEntry)}
                      >
                        <Trash2 className="h-4 w-4" /> Remove
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 p-3">
                    <span className="text-sm text-slate-500">
                      No proof uploaded yet.
                    </span>
                    <Button
                      disabled={busy}
                      size="sm"
                      type="button"
                      variant="outline"
                      onClick={() => fileRef.current?.click()}
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}{" "}
                      Upload
                    </Button>
                  </div>
                )}
                <p className="text-xs text-slate-500">
                  Images or PDF, up to 10 MB.
                </p>
              </div>

              <p className="text-xs text-slate-500">
                Last updated{" "}
                {format(new Date(selectedEntry.updated_at), "MMM d, yyyy p")}
              </p>

              <DialogFooter className="flex-row items-center justify-between gap-2 border-t border-slate-200 pt-4 sm:justify-between">
                <Button
                  className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                  size="sm"
                  variant="ghost"
                  onClick={() => void deleteEntry(selectedEntry)}
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEdit(selectedEntry)}
                >
                  <Pencil className="h-4 w-4" /> Edit entry
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirm */}
      <Dialog
        open={!!confirmState}
        onOpenChange={(open) => !open && closeConfirm(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirmState?.title}</DialogTitle>
            <DialogDescription>{confirmState?.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => closeConfirm(null)}
            >
              Cancel
            </Button>
            {confirmState?.actions.map((action) => (
              <Button
                key={action.value}
                className="bg-rose-600 text-white hover:bg-rose-700"
                type="button"
                onClick={() => closeConfirm(action.value)}
              >
                {action.label}
              </Button>
            ))}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
