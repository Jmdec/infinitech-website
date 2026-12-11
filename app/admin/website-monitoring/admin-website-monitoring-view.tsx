"use client";

// File: app/admin/website-monitoring/admin-website-monitoring-view.tsx
// Website monitoring: client website contracts, their status and renewals.
// The "Log" tab lists who added, edited or deleted which client.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  format,
  formatDuration,
  intervalToDuration,
} from "date-fns";
import {
  Globe,
  History,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { adminFetch } from "@/lib/admin-fetch";
import WebsiteMonitoringLogsPanel from "./website-monitoring-logs-panel";

/* ============================================================================
 * TYPES & CONSTANTS
 * ========================================================================== */

/** Days before the end of a contract when it counts as "Expiring soon". */
const EXPIRING_DAYS = 30;

type MonitorStatus =
  | "Active"
  | "Expiring soon"
  | "Expired"
  | "Upcoming"
  | "No contract";

type Filter = "all" | MonitorStatus;

const STAT_CARDS: MonitorStatus[] = ["Active", "Expiring soon", "Expired"];
const PILLS: Filter[] = [
  "all",
  "Expiring soon",
  "Expired",
  "Active",
  "Upcoming",
  "No contract",
];

const STATUS_STYLES: Record<MonitorStatus, string> = {
  Active: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  "Expiring soon": "bg-amber-50 text-amber-800 ring-amber-600/20",
  Expired: "bg-rose-50 text-rose-800 ring-rose-600/20",
  Upcoming: "bg-sky-50 text-sky-800 ring-sky-600/20",
  "No contract": "bg-slate-50 text-slate-700 ring-slate-500/20",
};
const STATUS_DOT: Record<MonitorStatus, string> = {
  Active: "bg-emerald-500",
  "Expiring soon": "bg-amber-500",
  Expired: "bg-rose-500",
  Upcoming: "bg-sky-500",
  "No contract": "bg-slate-400",
};
const STATUS_TEXT: Record<MonitorStatus, string> = {
  Active: "text-emerald-700",
  "Expiring soon": "text-amber-700",
  Expired: "text-rose-700",
  Upcoming: "text-sky-700",
  "No contract": "text-slate-500",
};
/** Most urgent first. */
const STATUS_ORDER: Record<MonitorStatus, number> = {
  "Expiring soon": 0,
  Expired: 1,
  Active: 2,
  Upcoming: 3,
  "No contract": 4,
};

const QUICK_DURATIONS: [string, number][] = [
  ["6 mos", 6],
  ["1 yr", 12],
  ["2 yrs", 24],
];

const textareaClass =
  "w-full rounded-md border border-input bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600";

type ViewMode = "clients" | "logs";

type ClientItem = {
  id: number;
  website_client_id: number;
  product_service: string;
  contract_start: string;
  contract_end: string;
  total_amount: number;
};

type WebsiteClient = {
  id: number;
  client_name: string;
  contact_person: string | null;
  mobile_number: string | null;
  email: string | null;
  address: string | null;
  items: ClientItem[];
  created_at: string;
};

type ItemForm = {
  key: string;
  id?: number;
  product_service: string;
  contract_start: string;
  contract_end: string;
  total_amount: string; // digits only
};

type ClientField =
  | "client_name"
  | "contact_person"
  | "mobile_number"
  | "email"
  | "address";

type ClientForm = Record<ClientField, string> & { items: ItemForm[] };

/* ============================================================================
 * HELPERS
 * ========================================================================== */

async function readJson<T = any>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errors = data.errors
      ? Object.values(data.errors as Record<string, string[]>)
          .flat()
          .join(" ")
      : "";
    throw new Error(
      errors || data.message || "The request could not be completed.",
    );
  }
  return data as T;
}

const toDate = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`);
const iso = (date: Date) => format(date, "yyyy-MM-dd");

const fmtDay = (value?: string | null) =>
  value ? format(toDate(value), "MMM d, yyyy") : "—";

const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});
const money = (value: number) => peso.format(value);

const latestItem = (items: ClientItem[]) =>
  items.reduce((a, b) => (b.contract_end > a.contract_end ? b : a));

function itemStatus(
  item: Pick<ClientItem, "contract_start" | "contract_end">,
): { status: MonitorStatus; days: number } {
  const today = new Date();
  const toStart = differenceInCalendarDays(toDate(item.contract_start), today);
  const toEnd = differenceInCalendarDays(toDate(item.contract_end), today);
  if (toEnd < 0) return { status: "Expired", days: toEnd };
  if (toStart > 0) return { status: "Upcoming", days: toStart };
  if (toEnd <= EXPIRING_DAYS) return { status: "Expiring soon", days: toEnd };
  return { status: "Active", days: toEnd };
}

// A client follows its latest-ending contract, so a renewal replaces an
// expired or expiring one.
function clientStatus(client: WebsiteClient): {
  status: MonitorStatus;
  days: number;
} {
  if (!client.items.length) return { status: "No contract", days: 0 };
  const latest = latestItem(client.items);
  const result = itemStatus(latest);
  // A renewal that hasn't started yet still counts as covered while a
  // contract is running now.
  if (
    result.status === "Upcoming" &&
    client.items.some((i) => {
      const s = itemStatus(i).status;
      return s === "Active" || s === "Expiring soon";
    })
  ) {
    return {
      status: "Active",
      days: differenceInCalendarDays(toDate(latest.contract_end), new Date()),
    };
  }
  return result;
}

/** The contract the progress bar follows: the one running now, else the latest. */
function governingItem(items: ClientItem[]): ClientItem | null {
  if (!items.length) return null;
  const today = iso(new Date());
  const running = items.filter(
    (i) =>
      i.contract_start.slice(0, 10) <= today &&
      i.contract_end.slice(0, 10) >= today,
  );
  return latestItem(running.length ? running : items);
}

function elapsedPercent(item: ClientItem) {
  const total =
    differenceInCalendarDays(
      toDate(item.contract_end),
      toDate(item.contract_start),
    ) || 1;
  const done = differenceInCalendarDays(
    new Date(),
    toDate(item.contract_start),
  );
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

function dueText(status: MonitorStatus, days: number) {
  switch (status) {
    case "Expired":
      return days === -1 ? "Expired yesterday" : `Expired ${-days} days ago`;
    case "Upcoming":
      return days === 1 ? "Starts tomorrow" : `Starts in ${days} days`;
    case "No contract":
      return "No contract yet";
    default:
      return days === 0
        ? "Ends today"
        : days === 1
          ? "1 day left"
          : `${days} days left`;
  }
}

function durationLabel(start: string, end: string) {
  if (!start || !end || end < start) return "";
  const d = intervalToDuration({
    start: toDate(start),
    end: addDays(toDate(end), 1),
  });
  return formatDuration(d, { format: ["years", "months", "days"] }) || "1 day";
}

let keySeq = 0;
const blankItem = (): ItemForm => ({
  key: `new-${++keySeq}`,
  product_service: "Website",
  contract_start: "",
  contract_end: "",
  total_amount: "",
});

const emptyForm = (): ClientForm => ({
  client_name: "",
  contact_person: "",
  mobile_number: "",
  email: "",
  address: "",
  items: [blankItem()],
});

const toForm = (client: WebsiteClient): ClientForm => ({
  client_name: client.client_name,
  contact_person: client.contact_person ?? "",
  mobile_number: client.mobile_number ?? "",
  email: client.email ?? "",
  address: client.address ?? "",
  items: client.items.length
    ? client.items.map((i) => ({
        key: `item-${i.id}`,
        id: i.id,
        product_service: i.product_service,
        contract_start: i.contract_start.slice(0, 10),
        contract_end: i.contract_end.slice(0, 10),
        total_amount: String(i.total_amount),
      }))
    : [blankItem()],
});

function validate(form: ClientForm): string | null {
  if (!form.client_name.trim()) return "Enter the client name.";
  if (!form.contact_person.trim()) return "Enter the contact person.";
  if (!form.mobile_number.trim()) return "Enter the mobile number.";
  if (!/^[0-9+()\-\s]{7,30}$/.test(form.mobile_number.trim()))
    return "Enter a valid mobile number.";
  if (
    form.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
  )
    return "Enter a valid email address.";
  if (!form.items.length) return "Add at least one contract item.";
  for (let i = 0; i < form.items.length; i++) {
    const item = form.items[i];
    const name = `Item ${i + 1}`;
    if (!item.product_service.trim())
      return `${name}: enter the product or service.`;
    if (!item.contract_start || !item.contract_end)
      return `${name}: set the contract start and end of contract.`;
    if (item.contract_end < item.contract_start)
      return `${name}: end of contract must be on or after the start.`;
    if (item.total_amount === "") return `${name}: enter the total amount.`;
  }
  return null;
}

/* ============================================================================
 * SMALL COMPONENTS
 * ========================================================================== */

function StatusBadge({ status }: { status: MonitorStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {status}
    </span>
  );
}

function Field({
  label,
  required,
  hint,
  className = "",
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`block min-w-0 space-y-1.5 text-sm font-medium text-slate-800 ${className}`}
    >
      <span>
        {label}
        {required && <span className="ml-0.5 text-rose-600">*</span>}
      </span>
      {children}
      {hint && (
        <span className="block text-xs font-normal text-slate-500">{hint}</span>
      )}
    </label>
  );
}

function CardSkeleton() {
  return (
    <div className="animate-pulse space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="h-4 w-1/2 rounded bg-slate-200" />
      <div className="h-2 w-full rounded bg-slate-100" />
      <div className="h-3 w-2/3 rounded bg-slate-100" />
      <div className="h-3 w-1/3 rounded bg-slate-100" />
    </div>
  );
}

/* ============================================================================
 * VIEW
 * ========================================================================== */

export default function AdminWebsiteMonitoringView() {
  const [clients, setClients] = useState<WebsiteClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<ViewMode>("clients");
  // Client whose history is shown when jumping to the Log tab.
  const [logClient, setLogClient] = useState<{
    id: number;
    label: string;
  } | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WebsiteClient | null>(null);
  const [form, setForm] = useState<ClientForm>(emptyForm);
  const [renewKey, setRenewKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await readJson<{ data: WebsiteClient[] }>(
        await adminFetch("/api/admin/website-clients", { cache: "no-store" }),
      );
      setClients(data.data);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to load clients.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Esc closes the dialog.
  useEffect(() => {
    if (!formOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        setFormOpen(false);
        setEditing(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [formOpen, saving]);

  const rows = useMemo(
    () => clients.map((client) => ({ client, ...clientStatus(client) })),
    [clients],
  );

  const counts = useMemo(() => {
    const map: Record<Filter, number> = {
      all: rows.length,
      Active: 0,
      "Expiring soon": 0,
      Expired: 0,
      Upcoming: 0,
      "No contract": 0,
    };
    for (const r of rows) map[r.status] += 1;
    return map;
  }, [rows]);

  const totalValue = useMemo(
    () =>
      clients.reduce(
        (sum, c) =>
          sum + c.items.reduce((s, i) => s + Number(i.total_amount || 0), 0),
        0,
      ),
    [clients],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => filter === "all" || r.status === filter)
      .filter(({ client: c }) =>
        !q
          ? true
          : [
              c.client_name,
              c.contact_person ?? "",
              c.mobile_number ?? "",
              c.email ?? "",
              c.address ?? "",
              ...c.items.map((i) => i.product_service),
            ]
              .join(" ")
              .toLowerCase()
              .includes(q),
      )
      .sort(
        (a, b) =>
          STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
          Math.abs(a.days) - Math.abs(b.days) ||
          a.client.client_name.localeCompare(b.client.client_name),
      );
  }, [rows, search, filter]);

  /* ---------- form ---------- */

  const openAdd = () => {
    setEditing(null);
    setRenewKey(null);
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = (client: WebsiteClient) => {
    setEditing(client);
    setRenewKey(null);
    setForm(toForm(client));
    setFormOpen(true);
  };

  // Adds a new item that starts the day after the latest contract ends,
  // with the same length, product and amount.
  const openRenew = (client: WebsiteClient) => {
    if (!client.items.length) {
      openEdit(client);
      return;
    }
    const latest = latestItem(client.items);
    const start = addDays(toDate(latest.contract_end), 1);
    const length = differenceInCalendarDays(
      toDate(latest.contract_end),
      toDate(latest.contract_start),
    );
    const renewal: ItemForm = {
      ...blankItem(),
      product_service: latest.product_service,
      contract_start: iso(start),
      contract_end: iso(addDays(start, length)),
      total_amount: String(latest.total_amount),
    };
    const base = toForm(client);
    setEditing(client);
    setRenewKey(renewal.key);
    setForm({ ...base, items: [...base.items, renewal] });
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setEditing(null);
  };

  const setField = (key: ClientField, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const updateItem = (key: string, patch: Partial<ItemForm>) =>
    setForm((f) => ({
      ...f,
      items: f.items.map((i) => (i.key === key ? { ...i, ...patch } : i)),
    }));

  const addItem = () =>
    setForm((f) => ({ ...f, items: [...f.items, blankItem()] }));

  const removeItem = (key: string) =>
    setForm((f) => ({ ...f, items: f.items.filter((i) => i.key !== key) }));

  const setDuration = (item: ItemForm, months: number) => {
    const start = item.contract_start || iso(new Date());
    updateItem(item.key, {
      contract_start: start,
      contract_end: iso(addDays(addMonths(toDate(start), months), -1)),
    });
  };

  const formTotal = form.items.reduce(
    (sum, i) => sum + Number(i.total_amount || 0),
    0,
  );

  // Jump to the Log tab showing only this client's history.
  const openHistory = (client: WebsiteClient) => {
    setLogClient({ id: client.id, label: client.client_name });
    setFormOpen(false);
    setEditing(null);
    setView("logs");
  };

  const save = async () => {
    const error = validate(form);
    if (error) {
      toast.error(error);
      return;
    }

    const payload = {
      client_name: form.client_name.trim(),
      contact_person: form.contact_person.trim(),
      mobile_number: form.mobile_number.trim(),
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      items: form.items.map((i) => ({
        ...(i.id ? { id: i.id } : {}),
        product_service: i.product_service.trim(),
        contract_start: i.contract_start,
        contract_end: i.contract_end,
        total_amount: Number(i.total_amount),
      })),
    };

    setSaving(true);
    try {
      await readJson(
        await adminFetch(
          editing
            ? `/api/admin/website-clients/${editing.id}`
            : "/api/admin/website-clients",
          {
            method: editing ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        ),
      );
      toast.success(
        renewKey
          ? "Contract renewed."
          : editing
            ? "Client updated."
            : "Client added.",
      );
      setFormOpen(false);
      setEditing(null);
      setRenewKey(null);
      await load();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to save the client.",
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (client: WebsiteClient) => {
    if (
      !window.confirm(
        `Delete ${client.client_name}? Its contract items will be removed too. The log keeps a record.`,
      )
    )
      return;

    setDeletingId(client.id);
    try {
      await readJson(
        await adminFetch(`/api/admin/website-clients/${client.id}`, {
          method: "DELETE",
        }),
      );
      toast.success("Client deleted.");
      await load();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Unable to delete the client.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  /* ---------- render ---------- */

  return (
    <section className="mx-auto w-full min-w-0 max-w-[1400px] space-y-5 overflow-x-hidden p-1 sm:p-2">
      {/* Header */}
      <header className="rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 sm:h-12 sm:w-12">
              <Globe className="h-6 w-6 text-white sm:h-7 sm:w-7" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Website monitoring
              </h1>
              <p className="mt-1 text-sm text-blue-100">
                Track client website contracts and renewals.
              </p>
            </div>
          </div>
          <Button
            onClick={openAdd}
            className="w-full shrink-0 bg-white font-semibold text-blue-700 hover:bg-blue-50 sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" /> Add client
          </Button>
        </div>
      </header>

      {/* Clients / Log */}
      <div
        role="tablist"
        aria-label="Website monitoring view"
        className="flex w-fit gap-1 rounded-lg bg-slate-100 p-1"
      >
        {(
          [
            ["clients", "Clients", Users],
            ["logs", "Log", History],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            role="tab"
            aria-selected={view === key}
            onClick={() => {
              setView(key);
              // Clicking the Log tab directly shows every client's history.
              setLogClient(null);
            }}
            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${view === key ? "bg-white text-cyan-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
          >
            <Icon className="h-4 w-4" /> {label}
            {key === "clients" && counts["Expiring soon"] > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">
                {counts["Expiring soon"]}
              </span>
            )}
          </button>
        ))}
      </div>

      {view === "logs" ? (
        <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <WebsiteMonitoringLogsPanel
            client={logClient}
            onClearClient={() => setLogClient(null)}
          />
        </Card>
      ) : (
        <>
          {/* Summary (click a status to filter) */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {STAT_CARDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(filter === s ? "all" : s)}
                className={`min-w-0 rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-slate-300 ${filter === s ? "border-cyan-600 ring-2 ring-cyan-600/20" : "border-slate-200"}`}
              >
                <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />
                  {s}
                </span>
                <span className="mt-1 block text-2xl font-semibold tabular-nums text-slate-900">
                  {counts[s]}
                </span>
              </button>
            ))}
            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="text-xs font-medium text-slate-500">
                Total contract value
              </span>
              <span className="mt-1 block truncate text-2xl font-semibold tabular-nums text-slate-900">
                {money(totalValue)}
              </span>
            </div>
          </div>

          {/* Search + filters */}
          <div className="space-y-3">
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search client, contact, mobile or email"
                  className="bg-white pl-9"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <Button
                variant="outline"
                onClick={() => void load()}
                disabled={loading}
                aria-label="Refresh"
                title="Refresh"
                className="shrink-0 bg-white"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                />
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {PILLS.filter(
                (p) =>
                  p === "all" ||
                  STAT_CARDS.includes(p as MonitorStatus) ||
                  counts[p] > 0,
              ).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setFilter(p)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm font-medium transition ${filter === p ? "border-cyan-700 bg-cyan-700 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}
                >
                  {p !== "all" && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[p as MonitorStatus]}`}
                    />
                  )}
                  {p === "all" ? "All" : p}
                  <span
                    className={`tabular-nums ${filter === p ? "text-cyan-100" : "text-slate-400"}`}
                  >
                    {counts[p]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Client cards */}
          {loading && clients.length === 0 ? (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-14 text-center">
              <Globe className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 font-medium text-slate-900">
                {clients.length === 0 ? "No clients yet" : "No matches"}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                {clients.length === 0
                  ? "Add a client to start tracking their website contract."
                  : "Try a different search or status."}
              </p>
              {clients.length === 0 ? (
                <Button onClick={openAdd} className="mt-4">
                  <Plus className="mr-2 h-4 w-4" /> Add client
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setFilter("all");
                  }}
                  className="mt-4"
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {filtered.map(({ client, status, days }) => {
                const current = governingItem(client.items);
                const total = client.items.reduce(
                  (s, i) => s + Number(i.total_amount || 0),
                  0,
                );
                return (
                  <article
                    key={client.id}
                    className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    <div className="flex-1 space-y-4 p-4">
                      {/* Name + status */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-semibold text-slate-900">
                            {client.client_name}
                          </h3>
                          {client.contact_person && (
                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-slate-600">
                              <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              {client.contact_person}
                            </p>
                          )}
                        </div>
                        <StatusBadge status={status} />
                      </div>

                      {/* Contract progress */}
                      {current ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate text-slate-500">
                              {fmtDay(current.contract_start)} –{" "}
                              {fmtDay(current.contract_end)}
                            </span>
                            <span
                              className={`shrink-0 font-semibold ${STATUS_TEXT[status]}`}
                            >
                              {dueText(status, days)}
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${STATUS_DOT[status]}`}
                              style={{ width: `${elapsedPercent(current)}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-slate-500">
                          No contract yet.
                        </p>
                      )}

                      {/* Contact */}
                      <div className="space-y-1.5 text-sm">
                        {client.mobile_number && (
                          <a
                            href={`tel:${client.mobile_number.replace(/[^\d+]/g, "")}`}
                            className="flex w-fit max-w-full items-center gap-2 text-slate-700 hover:text-cyan-700"
                          >
                            <Phone className="h-4 w-4 shrink-0 text-slate-400" />
                            <span className="truncate">
                              {client.mobile_number}
                            </span>
                          </a>
                        )}
                        {client.email && (
                          <a
                            href={`mailto:${client.email}`}
                            className="flex w-fit max-w-full items-center gap-2 text-slate-700 hover:text-cyan-700"
                          >
                            <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                            <span className="truncate">{client.email}</span>
                          </a>
                        )}
                        {client.address && (
                          <p className="flex items-start gap-2 text-slate-500">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            <span className="line-clamp-2 break-words">
                              {client.address}
                            </span>
                          </p>
                        )}
                      </div>

                      {/* Items */}
                      {client.items.length > 0 && (
                        <ul className="space-y-1.5 rounded-xl bg-slate-50 p-2.5">
                          {client.items.map((item) => {
                            const s = itemStatus(item);
                            return (
                              <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs"
                              >
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[s.status]}`}
                                    title={s.status}
                                  />
                                  <span className="truncate font-medium text-slate-800">
                                    {item.product_service}
                                  </span>
                                  <span className="whitespace-nowrap text-slate-500">
                                    {format(
                                      toDate(item.contract_start),
                                      "MMM yyyy",
                                    )}{" "}
                                    –{" "}
                                    {format(
                                      toDate(item.contract_end),
                                      "MMM yyyy",
                                    )}
                                  </span>
                                </span>
                                <span className="tabular-nums text-slate-700">
                                  {money(Number(item.total_amount))}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    {/* Actions */}
                    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5">
                      <span className="text-sm">
                        <span className="text-slate-500">Total </span>
                        <span className="font-semibold tabular-nums text-slate-900">
                          {money(total)}
                        </span>
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-cyan-700 hover:bg-cyan-50 hover:text-cyan-800"
                          onClick={() => openRenew(client)}
                          title="Add the next contract period"
                        >
                          <RotateCw className="mr-1.5 h-4 w-4" /> Renew
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-slate-700"
                          onClick={() => openEdit(client)}
                        >
                          <Pencil className="mr-1.5 h-4 w-4" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-slate-500"
                          aria-label={`History of ${client.client_name}`}
                          title="History"
                          onClick={() => openHistory(client)}
                        >
                          <History className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          aria-label={`Delete ${client.client_name}`}
                          title="Delete"
                          disabled={deletingId === client.id}
                          onClick={() => void remove(client)}
                        >
                          {deletingId === client.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}

          {!loading && filtered.length > 0 && (
            <p className="text-xs text-slate-500">
              Showing {filtered.length} of {clients.length}. Expiring soon means{" "}
              {EXPIRING_DAYS} days or less.
            </p>
          )}
        </>
      )}

      {/* Add / edit dialog */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeForm();
          }}
        >
          <div className="flex max-h-[95vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl">
            {/* Dialog header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  {renewKey
                    ? "Renew contract"
                    : editing
                      ? "Edit client"
                      : "Add client"}
                </h2>
                <p className="truncate text-sm text-slate-500">
                  {editing
                    ? editing.client_name
                    : "Client details and their website contract."}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={closeForm}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Dialog body */}
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Client details
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Client name" required className="sm:col-span-2">
                    <Input
                      value={form.client_name}
                      onChange={(e) => setField("client_name", e.target.value)}
                      placeholder="e.g. Boss Auto"
                      maxLength={255}
                      autoFocus={!editing}
                    />
                  </Field>
                  <Field label="Contact person" required>
                    <Input
                      value={form.contact_person}
                      onChange={(e) =>
                        setField("contact_person", e.target.value)
                      }
                      maxLength={255}
                    />
                  </Field>
                  <Field label="Mobile number" required>
                    <Input
                      type="tel"
                      inputMode="tel"
                      value={form.mobile_number}
                      onChange={(e) =>
                        setField("mobile_number", e.target.value)
                      }
                      placeholder="09XX XXX XXXX"
                      maxLength={30}
                    />
                  </Field>
                  <Field label="Email address" className="sm:col-span-2">
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => setField("email", e.target.value)}
                      placeholder="name@company.com"
                      maxLength={255}
                    />
                  </Field>
                  <Field label="Address" className="sm:col-span-2">
                    <textarea
                      value={form.address}
                      onChange={(e) => setField("address", e.target.value)}
                      maxLength={1000}
                      rows={2}
                      className={textareaClass}
                    />
                  </Field>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Contract items
                  </h3>
                  <Button variant="outline" size="sm" onClick={addItem}>
                    <Plus className="mr-1.5 h-4 w-4" /> Add item
                  </Button>
                </div>

                {form.items.map((item, index) => {
                  const isRenewal = item.key === renewKey;
                  const length = durationLabel(
                    item.contract_start,
                    item.contract_end,
                  );
                  return (
                    <div
                      key={item.key}
                      className={`space-y-3 rounded-xl border p-3 sm:p-4 ${isRenewal ? "border-cyan-500 bg-cyan-50/40 ring-2 ring-cyan-500/20" : "border-slate-200"}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-600">
                          Item {index + 1}
                          {isRenewal && (
                            <span className="ml-2 rounded-full bg-cyan-600 px-2 py-0.5 text-[11px] font-medium text-white">
                              New renewal
                            </span>
                          )}
                        </span>
                        {form.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.key)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Remove item ${index + 1}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Product/Service" required>
                          <Input
                            value={item.product_service}
                            onChange={(e) =>
                              updateItem(item.key, {
                                product_service: e.target.value,
                              })
                            }
                            maxLength={255}
                          />
                        </Field>
                        <Field label="Total amount" required>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
                              ₱
                            </span>
                            <Input
                              inputMode="numeric"
                              value={
                                item.total_amount
                                  ? Number(item.total_amount).toLocaleString(
                                      "en-US",
                                    )
                                  : ""
                              }
                              onChange={(e) =>
                                updateItem(item.key, {
                                  total_amount: e.target.value
                                    .replace(/\D/g, "")
                                    .replace(/^0+(?=\d)/, "")
                                    .slice(0, 12),
                                })
                              }
                              placeholder="0"
                              className="pl-7 tabular-nums"
                            />
                          </div>
                        </Field>
                        <Field label="Contract start" required>
                          <Input
                            type="date"
                            value={item.contract_start}
                            onChange={(e) =>
                              updateItem(item.key, {
                                contract_start: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <Field label="End of contract" required>
                          <Input
                            type="date"
                            value={item.contract_end}
                            min={item.contract_start || undefined}
                            onChange={(e) =>
                              updateItem(item.key, {
                                contract_end: e.target.value,
                              })
                            }
                          />
                        </Field>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-slate-500">Length:</span>
                        {QUICK_DURATIONS.map(([label, months]) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => setDuration(item, months)}
                            className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-medium text-slate-700 hover:border-cyan-600 hover:text-cyan-700"
                          >
                            {label}
                          </button>
                        ))}
                        {length && (
                          <span className="ml-auto font-medium text-slate-700">
                            {length}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            </div>

            {/* Dialog footer */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-3">
              <span className="mr-auto text-sm text-slate-600">
                Total{" "}
                <span className="font-semibold tabular-nums text-slate-900">
                  {money(formTotal)}
                </span>
              </span>
              {editing && (
                <Button
                  variant="ghost"
                  onClick={() => openHistory(editing)}
                  disabled={saving}
                  className="text-slate-600"
                >
                  <History className="mr-2 h-4 w-4" /> History
                </Button>
              )}
              <Button variant="outline" onClick={closeForm} disabled={saving}>
                Cancel
              </Button>
              <Button
                onClick={() => void save()}
                disabled={saving}
                className="bg-gradient-to-r from-blue-600 to-purple-600 font-semibold text-white hover:from-blue-700 hover:to-purple-700"
              >
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {saving
                  ? "Saving…"
                  : renewKey
                    ? "Save renewal"
                    : editing
                      ? "Save changes"
                      : "Add client"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
