// File: components/admin/approval-logs.tsx
"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  ChevronDown,
  ChevronRight,
  Loader,
  RefreshCw,
  Search,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type LogAction =
  | "request_filed"
  | "request_approved"
  | "request_rejected"
  | "request_revoked"
  | "request_cancelled"
  | "request_edited"
  | "request_deleted";

type LogKind = "overtime" | "leave";

type LogChange = {
  field: string;
  label: string;
  old: string | number | null;
  new: string | number | null;
};

type ApprovalLog = {
  id: number;
  user_name: string | null;
  action: LogAction;
  kind: LogKind;
  request_id: number | null;
  employee_number: string | null;
  employee_name: string | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

type Meta = {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

const ACTION_META: Record<LogAction, { label: string; style: string }> = {
  request_filed: {
    label: "Filed",
    style: "bg-slate-50 text-slate-700 ring-slate-500/20",
  },
  request_approved: {
    label: "Approved",
    style: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  },
  request_rejected: {
    label: "Rejected / declined",
    style: "bg-rose-50 text-rose-800 ring-rose-600/20",
  },
  request_revoked: {
    label: "Approval revoked",
    style: "bg-amber-50 text-amber-800 ring-amber-600/20",
  },
  request_cancelled: {
    label: "Cancelled",
    style: "bg-slate-50 text-slate-700 ring-slate-500/20",
  },
  request_edited: {
    label: "Edited",
    style: "bg-sky-50 text-sky-800 ring-sky-600/20",
  },
  request_deleted: {
    label: "Deleted",
    style: "bg-red-50 text-red-700 ring-red-600/20",
  },
};

const KIND_LABEL: Record<LogKind, string> = {
  overtime: "Overtime",
  leave: "Leave",
};

const KIND_FILTERS = [
  { value: "All", label: "Overtime and leave" },
  { value: "overtime", label: "Overtime" },
  { value: "leave", label: "Leave" },
];

const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: "All", label: "All actions" },
  { value: "request_filed", label: "Filed" },
  { value: "request_approved", label: "Approved" },
  { value: "request_rejected", label: "Rejected / declined" },
  { value: "request_revoked", label: "Approval revoked" },
  { value: "request_cancelled", label: "Cancelled" },
  { value: "request_edited", label: "Edited" },
  { value: "request_deleted", label: "Deleted" },
];

const PER_PAGE = 15;

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function adminFetch(input: string) {
  const headers = new Headers();
  const token = localStorage.getItem("adminSessionActive");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(input, { headers, cache: "no-store" });
}

export default function ApprovalLogs() {
  const [logs, setLogs] = useState<ApprovalLog[]>([]);
  const [meta, setMeta] = useState<Meta>({
    current_page: 1,
    last_page: 1,
    per_page: PER_PAGE,
    total: 0,
  });
  const [loading, setLoading] = useState(true);

  const [action, setAction] = useState("All");
  const [kind, setKind] = useState("All");
  const [denied, setDenied] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Set<number>>(new Set());

  // Debounce the search box.
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Any filter change goes back to page 1.
  useEffect(() => {
    setPage(1);
  }, [action, kind, search, from, to]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(PER_PAGE),
      });
      if (action !== "All") params.set("action", action);
      if (kind !== "All") params.set("kind", kind);
      if (search) params.set("search", search);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const res = await adminFetch(`/api/admin/approval-logs?${params}`);
      const json = await res.json().catch(() => ({}));

      if (res.status === 403) {
        // Not an approver / HR: hide the section quietly.
        setDenied(true);
        return;
      }
      if (!res.ok) {
        throw new Error(json.message || "Failed to load logs.");
      }

      setLogs(json.data ?? []);
      setMeta(
        json.meta ?? {
          current_page: 1,
          last_page: 1,
          per_page: PER_PAGE,
          total: (json.data ?? []).length,
        },
      );
      setOpen(new Set());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load logs.");
    } finally {
      setLoading(false);
    }
  }, [page, action, kind, search, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (id: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const hasFilters =
    action !== "All" || kind !== "All" || !!searchInput || !!from || !!to;

  const clear = () => {
    setAction("All");
    setKind("All");
    setSearchInput("");
    setSearch("");
    setFrom("");
    setTo("");
  };

  const firstRow =
    meta.total === 0 ? 0 : (meta.current_page - 1) * meta.per_page + 1;
  const lastRow = Math.min(meta.current_page * meta.per_page, meta.total);

  if (denied) return null;

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="space-y-3 border-b border-slate-100 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search logs"
              className="pl-9"
              placeholder="Search by employee, user or details"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by action"
            className="h-9 rounded-md border border-input bg-white px-3 text-sm sm:w-44"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            {ACTION_FILTERS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by type"
            className="h-9 rounded-md border border-input bg-white px-3 text-sm sm:w-44"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {KIND_FILTERS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <Button
            aria-label="Refresh logs"
            variant="outline"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            From
            <Input
              type="date"
              className="h-9 w-40"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            To
            <Input
              type="date"
              className="h-9 w-40"
              min={from || undefined}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clear}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {loading && logs.length === 0 ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <Loader className="h-4 w-4 animate-spin" /> Loading logs
        </div>
      ) : logs.length === 0 ? (
        <div className="px-4 py-14 text-center text-sm text-slate-500">
          {hasFilters
            ? "No logs match these filters."
            : "No logs yet. Filed, approved, declined and edited overtime and leave requests will be recorded here."}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="w-10 px-3 py-2.5" />
                  <th className="px-3 py-2.5 font-medium">Date & time</th>
                  <th className="px-3 py-2.5 font-medium">Action</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 font-medium">Employee</th>
                  <th className="px-3 py-2.5 font-medium">Details</th>
                  <th className="px-3 py-2.5 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const meta = ACTION_META[log.action] ?? {
                    label: log.action,
                    style: "bg-slate-50 text-slate-700 ring-slate-500/20",
                  };
                  const changes = log.changes ?? [];
                  const expandable = changes.length > 0;
                  const isOpen = open.has(log.id);

                  return (
                    <Fragment key={log.id}>
                      <tr
                        className={`align-top text-slate-700 hover:bg-slate-50/60 ${
                          expandable ? "cursor-pointer" : ""
                        }`}
                        onClick={() => expandable && toggle(log.id)}
                      >
                        <td className="px-3 py-3 text-slate-400">
                          {expandable &&
                            (isOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            ))}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {dateTime(log.created_at)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${meta.style}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs font-medium">
                          {KIND_LABEL[log.kind] ?? log.kind}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                          {log.employee_name || "—"}
                        </td>
                        <td className="px-3 py-3 text-slate-900">
                          {log.summary}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {log.user_name || "—"}
                        </td>
                      </tr>

                      {expandable && isOpen && (
                        <tr className="bg-slate-50/60">
                          <td />
                          <td colSpan={6} className="px-3 pb-4 pt-1">
                            <table className="w-full max-w-3xl text-xs">
                              <thead className="text-slate-500">
                                <tr>
                                  <th className="w-40 py-1 pr-3 text-left font-medium">
                                    Field
                                  </th>
                                  <th className="py-1 pr-3 text-left font-medium">
                                    Before
                                  </th>
                                  <th className="py-1 text-left font-medium">
                                    After
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {changes.map((c, i) => (
                                  <tr
                                    key={`${c.field}-${i}`}
                                    className="align-top"
                                  >
                                    <td className="py-1.5 pr-3 font-medium text-slate-700">
                                      {c.label}
                                    </td>
                                    <td className="whitespace-pre-wrap break-words py-1.5 pr-3 text-red-700">
                                      {c.old === null || c.old === ""
                                        ? "—"
                                        : String(c.old)}
                                    </td>
                                    <td className="whitespace-pre-wrap break-words py-1.5 text-emerald-700">
                                      {c.new === null || c.new === ""
                                        ? "—"
                                        : String(c.new)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <span className="text-slate-500">
              Showing {firstRow}–{lastRow} of {meta.total}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">
                Page {meta.current_page} of {meta.last_page}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={loading || meta.current_page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={loading || meta.current_page >= meta.last_page}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
