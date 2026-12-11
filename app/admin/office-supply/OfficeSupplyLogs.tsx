"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  ScrollText,
  Search,
} from "lucide-react";

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

type LogRow = {
  id: number;
  user_name: string | null;
  action: string;
  item_id: number | null;
  item_name: string | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

type LogMeta = {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

const ACTION_STYLE: Record<string, { label: string; tone: string }> = {
  item_created: { label: "Item added", tone: "bg-emerald-50 text-emerald-800" },
  item_updated: { label: "Item edited", tone: "bg-sky-50 text-sky-800" },
  item_deleted: { label: "Item deleted", tone: "bg-rose-50 text-rose-800" },
  stock_in: { label: "Stock in", tone: "bg-emerald-50 text-emerald-800" },
  stock_out: { label: "Stock out", tone: "bg-rose-50 text-rose-800" },
  stock_adjust: { label: "Adjustment", tone: "bg-amber-50 text-amber-800" },
};

const ACTION_OPTIONS = [
  { value: "", label: "All actions" },
  ...Object.entries(ACTION_STYLE).map(([value, { label }]) => ({
    value,
    label,
  })),
];

const PER_PAGE = 25;

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}

const fieldClass =
  "rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10";

export type OfficeSupplyLogsProps = {
  /** Optional: show only the logs of one item. */
  itemId?: number | null;
};

export default function OfficeSupplyLogs({
  itemId = null,
}: OfficeSupplyLogsProps) {
  const router = useRouter();
  const requestIdRef = useRef(0);

  const [rows, setRows] = useState<LogRow[]>([]);
  const [meta, setMeta] = useState<LogMeta>({
    current_page: 1,
    last_page: 1,
    per_page: PER_PAGE,
    total: 0,
  });
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  // Wait a moment after typing before searching.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError("");

    const params = new URLSearchParams({
      page: String(page),
      per_page: String(PER_PAGE),
    });
    if (action) params.set("action", action);
    if (search) params.set("search", search);
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    if (itemId) params.set("item_id", String(itemId));

    try {
      const response = await fetch(
        `/api/admin/office-supplies/logs?${params.toString()}`,
        { cache: "no-store" },
      );
      if (requestId !== requestIdRef.current) return;

      if (response.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (response.status === 403) {
        throw new Error(
          "You need Office Supplies permission to view the logs.",
        );
      }

      const result = (await response.json().catch(() => ({}))) as {
        message?: string;
        data?: LogRow[];
        meta?: LogMeta;
      };

      if (!response.ok) {
        throw new Error(result.message || "Could not load the logs.");
      }

      setRows(Array.isArray(result.data) ? result.data : []);
      if (result.meta) setMeta(result.meta);
    } catch (loadError) {
      if (requestId !== requestIdRef.current) return;
      setRows([]);
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load the logs.",
      );
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [page, action, search, dateFrom, dateTo, itemId, router]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetPage = () => setPage(1);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="relative block min-w-[220px] max-w-sm flex-1">
          <span className="sr-only">Search logs</span>
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search item, user or details"
            className={`${fieldClass} w-full pl-10`}
          />
        </label>

        <select
          aria-label="Filter by action"
          className={fieldClass}
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            resetPage();
          }}
        >
          {ACTION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          From
          <input
            type="date"
            className={fieldClass}
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              resetPage();
            }}
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          To
          <input
            type="date"
            className={fieldClass}
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              resetPage();
            }}
          />
        </label>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading && rows.length === 0 ? (
          <div
            role="status"
            aria-label="Loading logs"
            className="flex h-40 items-center justify-center gap-2 text-sm text-slate-500"
          >
            <LoaderCircle size={16} className="animate-spin" />
            Loading logs…
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-800">
              <ScrollText size={22} aria-hidden="true" />
            </span>
            <p className="mt-4 font-semibold text-[#0f1a3d]">No logs found</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
              Every item change and stock movement is recorded here.
            </p>
          </div>
        ) : (
          <ul
            className={`divide-y divide-slate-100 ${loading ? "opacity-60" : ""}`}
          >
            {rows.map((row) => {
              const style = ACTION_STYLE[row.action] ?? {
                label: row.action,
                tone: "bg-slate-100 text-slate-700",
              };
              const hasChanges = !!row.changes && row.changes.length > 0;
              const open = openId === row.id;

              return (
                <li key={row.id} className="px-4 py-3.5">
                  <div className="flex flex-wrap items-start gap-3">
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${style.tone}`}
                    >
                      {style.label}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm text-slate-900">
                        {row.summary}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(row.created_at)} ·{" "}
                        {row.user_name || "System"}
                      </p>
                    </div>

                    {hasChanges && (
                      <button
                        type="button"
                        onClick={() => setOpenId(open ? null : row.id)}
                        aria-expanded={open}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Details
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          className={open ? "rotate-180" : undefined}
                        />
                      </button>
                    )}
                  </div>

                  {open && hasChanges && (
                    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 text-slate-500">
                            <th className="px-3 py-2 font-semibold">Field</th>
                            <th className="px-3 py-2 font-semibold">Before</th>
                            <th className="px-3 py-2 font-semibold">After</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.changes!.map((c, i) => (
                            <tr
                              key={`${c.field}-${i}`}
                              className="border-t border-slate-100"
                            >
                              <td className="px-3 py-2 font-medium text-slate-700">
                                {c.label}
                              </td>
                              <td className="px-3 py-2 text-slate-500">
                                {c.old ?? "—"}
                              </td>
                              <td className="px-3 py-2 font-semibold text-slate-900">
                                {c.new ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {meta.last_page > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {meta.current_page} of {meta.last_page} · {meta.total} logs
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronLeft size={14} aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                disabled={page >= meta.last_page || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                Next
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
