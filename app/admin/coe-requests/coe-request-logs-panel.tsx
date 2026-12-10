"use client";

// File: app/admin/coe-requests/coe-request-logs-panel.tsx
// "Log" view of COE requests: who filed, reviewed or cancelled which request.
//
//   GET /api/admin/coe-request-logs?search=&action=&coe_request_id=&from=&to=&page=
//       -> { data: CoeRequestLogEntry[], meta: { current_page, last_page, total } }

import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  ChevronDown,
  ChevronRight,
  History,
  Loader2,
  Search,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminFetch } from "@/lib/admin-fetch";

/* ============================================================================
 * TYPES & CONSTANTS
 * ========================================================================== */

type LogAction = "file" | "status" | "remarks" | "cancel";

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

export type CoeRequestLogEntry = {
  id: number;
  action: LogAction;
  coe_request_id: number | null;
  employee_id: number | null;
  employee_name: string | null;
  employee_number: string | null;
  request_label: string | null;
  user_name: string | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

type Meta = { current_page: number; last_page: number; total: number };

const ACTION_LABEL: Record<LogAction, string> = {
  file: "Filed",
  status: "Status changed",
  remarks: "Remarks edited",
  cancel: "Cancelled",
};

const ACTION_STYLE: Record<LogAction, string> = {
  file: "bg-sky-50 text-sky-800 ring-sky-600/20",
  status: "bg-amber-50 text-amber-800 ring-amber-600/20",
  remarks: "bg-violet-50 text-violet-800 ring-violet-600/20",
  cancel: "bg-slate-50 text-slate-700 ring-slate-500/20",
};

const PER_PAGE = 25;

const selectClass =
  "h-10 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600";

/* ============================================================================
 * HELPERS
 * ========================================================================== */

async function readJson<T>(response: Response): Promise<T> {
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

const when = (iso: string) => format(new Date(iso), "MMM d, yyyy, h:mm a");

/* ============================================================================
 * PANEL
 * ========================================================================== */

export default function CoeRequestLogsPanel({
  request,
  onClearRequest,
}: {
  /** Show only this request's history (from the Review dialog). */
  request?: { id: number; label: string } | null;
  onClearRequest?: () => void;
}) {
  const [logs, setLogs] = useState<CoeRequestLogEntry[]>([]);
  const [meta, setMeta] = useState<Meta>({
    current_page: 1,
    last_page: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<number | null>(null);
  const requestId = useRef(0);

  const coeRequestId = request?.id ?? null;

  // Wait for typing to pause before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [query, action, from, to, coeRequestId]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(PER_PAGE),
    });
    if (query) params.set("search", query);
    if (action) params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (coeRequestId) params.set("coe_request_id", String(coeRequestId));

    try {
      const data = await readJson<{ data: CoeRequestLogEntry[]; meta: Meta }>(
        await adminFetch(`/api/admin/coe-request-logs?${params}`, {
          cache: "no-store",
        }),
      );
      if (id !== requestId.current) return; // a newer request is running
      setLogs(data.data);
      setMeta(data.meta);
    } catch (error) {
      if (id !== requestId.current) return;
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to load the COE request log.",
      );
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, query, action, from, to, coeRequestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasFilters = !!(search || action || from || to);
  const clearFilters = () => {
    setSearch("");
    setAction("");
    setFrom("");
    setTo("");
  };

  return (
    <div className="min-w-0 overflow-hidden">
      {/* Filters */}
      <div className="space-y-3 border-b border-slate-200 px-4 py-3">
        {request && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-900">
            <span className="truncate">
              Showing history of{" "}
              <span className="font-semibold">{request.label}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearRequest}
              className="shrink-0"
            >
              <X className="h-4 w-4" /> Show all
            </Button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto]">
          <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search employee, purpose, user or details"
              aria-label="Search COE request log"
              className="pl-9"
            />
          </div>
          <select
            value={action}
            onChange={(event) => setAction(event.target.value)}
            aria-label="Action"
            className={selectClass}
          >
            <option value="">All actions</option>
            {(Object.keys(ACTION_LABEL) as LogAction[]).map((a) => (
              <option key={a} value={a}>
                {ACTION_LABEL[a]}
              </option>
            ))}
          </select>
          <Input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            aria-label="From date"
          />
          <Input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            aria-label="To date"
          />
          {hasFilters && (
            <Button variant="ghost" onClick={clearFilters}>
              Clear
            </Button>
          )}
        </div>
      </div>

      <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        {meta.total} {meta.total === 1 ? "entry" : "entries"}, newest first.
        Click a change to see what changed.
      </div>

      {loading && logs.length === 0 ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading log
        </div>
      ) : logs.length === 0 ? (
        <div className="px-4 py-14 text-center">
          <History className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 font-medium text-slate-900">No log entries</p>
          <p className="mt-1 text-sm text-slate-500">
            {hasFilters
              ? "Try a different search or clear your filters."
              : "Filed, reviewed and cancelled requests will appear here."}
          </p>
        </div>
      ) : (
        <>
          <ul
            className={`divide-y divide-slate-100 ${loading ? "opacity-60" : ""}`}
          >
            {logs.map((log) => {
              const hasChanges = !!log.changes?.length;
              const isOpen = expanded === log.id;
              return (
                <li key={log.id}>
                  <button
                    type="button"
                    disabled={!hasChanges}
                    onClick={() => setExpanded(isOpen ? null : log.id)}
                    aria-expanded={hasChanges ? isOpen : undefined}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left enabled:hover:bg-slate-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-600"
                  >
                    <span className="mt-0.5 w-4 shrink-0 text-slate-400">
                      {hasChanges &&
                        (isOpen ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        ))}
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ACTION_STYLE[log.action] ?? ACTION_STYLE.status}`}
                        >
                          {ACTION_LABEL[log.action] ?? log.action}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-900">
                          {log.employee_name || "Unknown employee"}
                        </span>
                        {log.employee_number && (
                          <span className="text-xs text-slate-500">
                            {log.employee_number}
                          </span>
                        )}
                      </span>
                      <span className="block break-words text-sm text-slate-700">
                        {log.summary}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {log.user_name || "System"}, {when(log.created_at)}
                      </span>
                    </span>
                  </button>

                  {hasChanges && isOpen && (
                    <div className="overflow-x-auto px-4 pb-4 pl-11">
                      <table className="w-full min-w-[360px] text-left text-sm">
                        <thead className="text-xs text-slate-500">
                          <tr>
                            <th className="py-1.5 pr-3 font-medium">Field</th>
                            <th className="py-1.5 pr-3 font-medium">Before</th>
                            <th className="py-1.5 font-medium">After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {log.changes!.map((c) => (
                            <tr key={c.field} className="align-top">
                              <td className="py-1.5 pr-3 text-slate-600">
                                {c.label}
                              </td>
                              <td className="whitespace-pre-wrap py-1.5 pr-3 text-slate-500 line-through decoration-slate-300">
                                {c.old ?? "—"}
                              </td>
                              <td className="whitespace-pre-wrap py-1.5 font-medium text-slate-900">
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

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <span className="text-slate-500">
              Showing {(meta.current_page - 1) * PER_PAGE + 1}–
              {Math.min(meta.current_page * PER_PAGE, meta.total)} of{" "}
              {meta.total}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">
                Page {meta.current_page} of {meta.last_page}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((c) => c - 1)}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= meta.last_page || loading}
                onClick={() => setPage((c) => c + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
