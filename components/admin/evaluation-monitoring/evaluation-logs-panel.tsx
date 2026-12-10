"use client";

// File: app/admin/evaluation-monitoring/evaluation-logs-panel.tsx
// "Log" tab of Evaluation Monitoring: who changed which evaluation, and when.
//
//   GET /api/admin/evaluation-logs?search=&action=&employee_id=&from=&to=&page=
//       -> { data: EvaluationLogEntry[], meta: { current_page, last_page, total } }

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

/* ============================================================================
 * TYPES & CONSTANTS
 * ========================================================================== */

type LogAction =
  | "add"
  | "edit"
  | "regularize"
  | "upload"
  | "download"
  | "file_delete";

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

export type EvaluationLogEntry = {
  id: number;
  action: LogAction;
  step: "first" | "second" | "regularization" | null;
  employee_id: number | null;
  employee_name: string | null;
  employee_number: string | null;
  user_name: string | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

type Meta = { current_page: number; last_page: number; total: number };

const ACTION_LABEL: Record<LogAction, string> = {
  add: "Added",
  edit: "Edited",
  regularize: "Regularized",
  upload: "Uploaded file",
  download: "Downloaded file",
  file_delete: "Deleted file",
};

const ACTION_STYLE: Record<LogAction, string> = {
  add: "bg-sky-50 text-sky-800 ring-sky-600/20",
  edit: "bg-amber-50 text-amber-800 ring-amber-600/20",
  regularize: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  upload: "bg-violet-50 text-violet-800 ring-violet-600/20",
  download: "bg-slate-50 text-slate-700 ring-slate-500/20",
  file_delete: "bg-rose-50 text-rose-800 ring-rose-600/20",
};

const PER_PAGE = 25;

const selectClass =
  "h-9 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-600";

/* ============================================================================
 * HELPERS
 * ========================================================================== */

async function readJson<T>(response: Response): Promise<T> {
  const data = await response.json();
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

function adminFetch(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

// Dates in changes are yyyy-MM-dd; everything else is shown as-is.
const showValue = (v: string | null) =>
  !v
    ? "—"
    : /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? format(new Date(`${v}T00:00:00`), "MMM d, yyyy")
      : v;

const when = (iso: string) => format(new Date(iso), "MMM d, yyyy, h:mm a");

/* ============================================================================
 * PANEL
 * ========================================================================== */

export default function EvaluationLogsPanel({
  employee,
  onClearEmployee,
}: {
  /** Show only this employee's history (from the Details dialog). */
  employee?: { id: number; name: string } | null;
  onClearEmployee?: () => void;
}) {
  const [logs, setLogs] = useState<EvaluationLogEntry[]>([]);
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

  const employeeId = employee?.id ?? null;

  // Wait for typing to pause before searching.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [query, action, from, to, employeeId]);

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
    if (employeeId) params.set("employee_id", String(employeeId));

    try {
      const data = await readJson<{ data: EvaluationLogEntry[]; meta: Meta }>(
        await adminFetch(`/api/admin/evaluation-logs?${params}`, {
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
          : "Unable to load the evaluation log.",
      );
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, query, action, from, to, employeeId]);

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
      <div className="space-y-3 border-b border-slate-200 p-4">
        {employee && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-900">
            <span className="truncate">
              Showing history of{" "}
              <span className="font-semibold">{employee.name}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearEmployee}
              className="shrink-0"
            >
              <X className="h-4 w-4" /> Show everyone
            </Button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_auto]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search employee, ID, user or details"
              aria-label="Search evaluation log"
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

      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold text-slate-900">
          Evaluation log{" "}
          <span className="font-normal text-slate-500">({meta.total})</span>
        </h2>
        <p className="hidden text-xs text-slate-500 sm:block">
          Newest first. Click an edit to see what changed.
        </p>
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
              : "Changes to evaluations will appear here."}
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
                          className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ACTION_STYLE[log.action] ?? ACTION_STYLE.edit}`}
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
                      <table className="w-full min-w-[420px] text-left text-sm">
                        <thead className="text-xs text-slate-500">
                          <tr>
                            <th className="py-1.5 pr-3 font-medium">Field</th>
                            <th className="py-1.5 pr-3 font-medium">Before</th>
                            <th className="py-1.5 font-medium">After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                          {log.changes!.map((c) => (
                            <tr key={c.field}>
                              <td className="py-1.5 pr-3 text-slate-600">
                                {c.label}
                              </td>
                              <td className="py-1.5 pr-3 text-slate-500 line-through decoration-slate-300">
                                {showValue(c.old)}
                              </td>
                              <td className="py-1.5 font-medium text-slate-900">
                                {showValue(c.new)}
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
