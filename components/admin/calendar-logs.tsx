"use client";

import { Fragment, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  action:
    | "event_create"
    | "event_edit"
    | "event_delete"
    | "type_create"
    | string;
  event_id: number | null;
  event_title: string | null;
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

const LOGS_API = "/api/admin/calendar-logs";
const PER_PAGE = 20;

const ACTION_META: Record<string, { label: string; chip: string }> = {
  event_create: { label: "Added", chip: "bg-emerald-100 text-emerald-800" },
  event_edit: { label: "Edited", chip: "bg-amber-100 text-amber-800" },
  event_delete: { label: "Deleted", chip: "bg-rose-100 text-rose-800" },
  type_create: { label: "New type", chip: "bg-violet-100 text-violet-800" },
};

const selectClass =
  "h-10 rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600";

const formatWhen = (iso: string) => {
  const d = new Date(iso);

  if (Number.isNaN(d.getTime())) return iso;

  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

async function fetchLogs(params: URLSearchParams) {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  const headers = new Headers({ Accept: "application/json" });

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${LOGS_API}?${params.toString()}`, {
    cache: "no-store",
    headers,
  });
  const raw = await response.text();
  let data: any = null;

  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    throw new Error("The server returned an unexpected response.");
  }
  if (!response.ok) {
    throw new Error(data?.message || `Request failed (${response.status}).`);
  }

  return data as { data: LogRow[]; meta: LogMeta };
}

export default function CalendarLogs() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [meta, setMeta] = useState<LogMeta | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());

  // Debounce the search box.
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);

    return () => window.clearTimeout(t);
  }, [search]);

  // Any filter change goes back to page 1.
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, action, from, to]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        per_page: String(PER_PAGE),
      });

      if (debouncedSearch) params.set("search", debouncedSearch);
      if (action) params.set("action", action);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      try {
        const res = await fetchLogs(params);

        if (cancelled) return;
        setRows(res.data ?? []);
        setMeta(res.meta ?? null);
      } catch (error) {
        if (cancelled) return;
        setRows([]);
        setMeta(null);
        toast.error(
          error instanceof Error ? error.message : "Failed to load logs",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, debouncedSearch, action, from, to, reloadKey]);

  const toggleOpen = (id: number) =>
    setOpenIds((prev) => {
      const next = new Set(prev);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });

  const hasFilters = !!(search || action || from || to);

  const clearFilters = () => {
    setSearch("");
    setAction("");
    setFrom("");
    setTo("");
  };

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="space-y-3 border-b border-slate-100 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search logs"
              className="h-10 pl-9"
              placeholder="Search event, user or summary"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            aria-label="Action"
            className={selectClass}
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            <option value="">All actions</option>
            <option value="event_create">Added</option>
            <option value="event_edit">Edited</option>
            <option value="event_delete">Deleted</option>
            <option value="type_create">New event type</option>
          </select>

          <label className="flex items-center gap-2 text-xs text-slate-500">
            From
            <Input
              className="h-10 w-[150px]"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            To
            <Input
              className="h-10 w-[150px]"
              min={from || undefined}
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>

          <div className="ml-auto flex items-center gap-2">
            {hasFilters && (
              <Button
                className="h-10"
                type="button"
                variant="ghost"
                onClick={clearFilters}
              >
                Clear
              </Button>
            )}
            <Button
              className="h-10"
              disabled={loading}
              type="button"
              variant="outline"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] table-fixed text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
            <tr>
              <th className="w-[170px] px-4 py-2.5 font-medium">When</th>
              <th className="w-[150px] px-3 py-2.5 font-medium">User</th>
              <th className="w-[100px] px-3 py-2.5 font-medium">Action</th>
              <th className="w-[200px] px-3 py-2.5 font-medium">Event</th>
              <th className="px-3 py-2.5 font-medium">Summary</th>
              <th className="w-[44px] px-3 py-2.5">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td
                  className="h-40 text-center text-sm text-slate-500"
                  colSpan={6}
                >
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading logs...
                  </span>
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td
                  className="h-40 text-center text-sm text-slate-500"
                  colSpan={6}
                >
                  No logs found.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const am = ACTION_META[row.action] ?? {
                  label: row.action,
                  chip: "bg-slate-100 text-slate-700",
                };
                const hasChanges = !!row.changes && row.changes.length > 0;
                const open = openIds.has(row.id);

                return (
                  <Fragment key={row.id}>
                    <tr
                      className={`align-top text-slate-700 hover:bg-slate-50/60 ${hasChanges ? "cursor-pointer" : ""}`}
                      onClick={() => hasChanges && toggleOpen(row.id)}
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatWhen(row.created_at)}
                      </td>
                      <td
                        className="truncate px-3 py-3"
                        title={row.user_name ?? ""}
                      >
                        {row.user_name ?? "System"}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${am.chip}`}
                        >
                          {am.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <p
                          className="truncate font-medium text-slate-900"
                          title={row.event_title ?? ""}
                        >
                          {row.event_title ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {row.summary}
                      </td>
                      <td className="px-3 py-3 text-right">
                        {hasChanges && (
                          <ChevronDown
                            className={`h-4 w-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
                          />
                        )}
                      </td>
                    </tr>
                    {open && hasChanges && (
                      <tr className="bg-slate-50/70">
                        <td className="px-4 py-3" colSpan={6}>
                          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                            <table className="w-full text-xs">
                              <thead className="bg-slate-100 text-slate-600">
                                <tr>
                                  <th className="px-3 py-1.5 text-left font-medium">
                                    Field
                                  </th>
                                  <th className="px-3 py-1.5 text-left font-medium">
                                    Before
                                  </th>
                                  <th className="px-3 py-1.5 text-left font-medium">
                                    After
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {row.changes!.map((c, i) => (
                                  <tr key={`${c.field}-${i}`}>
                                    <td className="px-3 py-1.5 font-medium text-slate-800">
                                      {c.label}
                                    </td>
                                    <td className="px-3 py-1.5 text-slate-500">
                                      {c.old ?? "—"}
                                    </td>
                                    <td className="px-3 py-1.5 font-medium text-slate-900">
                                      {c.new ?? "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {meta && meta.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
          <span className="text-slate-500">
            Showing {(meta.current_page - 1) * meta.per_page + 1}–
            {Math.min(meta.current_page * meta.per_page, meta.total)} of{" "}
            {meta.total}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">
              Page {meta.current_page} of {meta.last_page}
            </span>
            <Button
              className="h-9"
              disabled={loading || page <= 1}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button
              className="h-9"
              disabled={loading || page >= meta.last_page}
              size="sm"
              type="button"
              variant="outline"
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
