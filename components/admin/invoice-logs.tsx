"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader,
  ScrollText,
  Search,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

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
  invoice_id: number | null;
  invoice_no: string | null;
  client_name: string | null;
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
  created: {
    label: "Created",
    tone: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  },
  updated: {
    label: "Updated",
    tone: "bg-sky-50 text-sky-800 ring-sky-600/20",
  },
  downloaded: {
    label: "Downloaded",
    tone: "bg-violet-50 text-violet-800 ring-violet-600/20",
  },
  deleted: {
    label: "Deleted",
    tone: "bg-red-50 text-red-700 ring-red-600/20",
  },
};

const ACTION_OPTIONS = [
  { value: "", label: "All actions" },
  ...Object.entries(ACTION_STYLE).map(([value, { label }]) => ({
    value,
    label,
  })),
];

const PER_PAGE = 25;

const dateTime = (iso: string) => {
  const d = new Date(iso);

  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const selectCls =
  "h-9 rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-600";

export default function InvoiceLogs({
  existingIds,
  onOpen,
}: {
  /** Ids of invoices that still exist (to show the Open button). */
  existingIds: Set<number>;
  onOpen: (invoiceId: number) => void;
}) {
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

    try {
      const token = localStorage.getItem("adminSessionActive");
      const response = await fetch(
        `/api/admin/invoices/logs?${params.toString()}`,
        {
          cache: "no-store",
          headers: {
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      );

      if (requestId !== requestIdRef.current) return;

      if (response.status === 401) {
        router.replace("/admin/login");

        return;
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
    } catch (e) {
      if (requestId !== requestIdRef.current) return;
      setRows([]);
      setError(e instanceof Error ? e.message : "Could not load the logs.");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [page, action, search, dateFrom, dateTo, router]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* Filters */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            aria-label="Search logs"
            className="pl-9"
            placeholder="Search invoice #, client, user or details"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by action"
          className={`${selectCls} lg:w-44`}
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          {ACTION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          From
          <input
            className={selectCls}
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          To
          <input
            className={selectCls}
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {error && (
        <div
          className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <Loader className="h-4 w-4 animate-spin" /> Loading logs
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-700">
            <ScrollText className="h-5 w-5" />
          </span>
          <p className="mt-4 font-medium text-slate-900">No logs found</p>
          <p className="mt-1 text-sm text-slate-500">
            Every created, edited, downloaded and deleted invoice is recorded
            here.
          </p>
        </div>
      ) : (
        <ul
          className={`divide-y divide-slate-100 ${loading ? "opacity-60" : ""}`}
        >
          {rows.map((row) => {
            const style = ACTION_STYLE[row.action] ?? {
              label: row.action,
              tone: "bg-slate-50 text-slate-700 ring-slate-500/20",
            };
            const hasChanges = !!row.changes && row.changes.length > 0;
            const open = openId === row.id;
            const canOpen =
              row.invoice_id !== null && existingIds.has(row.invoice_id);

            return (
              <li key={row.id} className="px-4 py-3.5">
                <div className="flex flex-wrap items-start gap-3">
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style.tone}`}
                  >
                    {style.label}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-slate-900">
                      {row.summary}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {dateTime(row.created_at)} · {row.user_name || "—"}
                      {row.invoice_no && (
                        <>
                          {" "}
                          · <span className="font-mono">{row.invoice_no}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {hasChanges && (
                      <Button
                        aria-expanded={open}
                        className="h-8 px-2.5 text-xs"
                        size="sm"
                        type="button"
                        variant="outline"
                        onClick={() => setOpenId(open ? null : row.id)}
                      >
                        Details
                        <ChevronDown
                          className={`ml-1 h-3.5 w-3.5 ${open ? "rotate-180" : ""}`}
                        />
                      </Button>
                    )}
                    {row.invoice_id !== null &&
                      (canOpen ? (
                        <Button
                          className="h-8 px-2.5 text-xs"
                          size="sm"
                          type="button"
                          variant="outline"
                          onClick={() => onOpen(row.invoice_id as number)}
                        >
                          Open
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">Deleted</span>
                      ))}
                  </div>
                </div>

                {open && hasChanges && (
                  <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-500">
                          <th className="px-3 py-2 font-medium">Field</th>
                          <th className="px-3 py-2 font-medium">Before</th>
                          <th className="px-3 py-2 font-medium">After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {row.changes!.map((c, i) => (
                          <tr
                            key={`${c.field}-${i}`}
                            className="border-t border-slate-100 align-top"
                          >
                            <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-700">
                              {c.label}
                            </td>
                            <td className="whitespace-pre-wrap break-words px-3 py-2 text-slate-500">
                              {c.old ?? "—"}
                            </td>
                            <td className="whitespace-pre-wrap break-words px-3 py-2 font-semibold text-slate-900">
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
            <Button
              className="h-8 px-2.5 text-xs"
              disabled={page <= 1 || loading}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              className="h-8 px-2.5 text-xs"
              disabled={page >= meta.last_page || loading}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
