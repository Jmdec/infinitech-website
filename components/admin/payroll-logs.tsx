"use client";
// components/admin/payroll-logs.tsx
// "Logs" tab of the Payroll page: who added, edited or deleted what.
// Data: GET /api/admin/payroll-logs (Laravel, table payroll_logs).

import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ChevronDown, ChevronRight, ScrollText, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Change = {
  field: string;
  label: string;
  old: string | number | boolean | null;
  new: string | number | boolean | null;
};

type LogRow = {
  id: number;
  user_name: string | null;
  action: "create" | "edit" | "delete" | "override" | "code" | string;
  subject_label: string | null;
  period_year: number | null;
  period_month: number | null;
  period_cutoff: string | null;
  summary: string;
  changes: Change[] | null;
  reason: string | null;
  created_at: string;
};

const LOGS_URL = "/api/admin/payroll/logs";

const ACTIONS: { value: string; label: string }[] = [
  { value: "create", label: "Added" },
  { value: "edit", label: "Edited" },
  { value: "delete", label: "Deleted" },
  { value: "override", label: "Override" },
  { value: "code", label: "Override code" },
];

const BADGE: Record<string, { label: string; className: string }> = {
  create: { label: "Added", className: "bg-emerald-50 text-emerald-700" },
  edit: { label: "Edited", className: "bg-blue-50 text-blue-700" },
  delete: { label: "Deleted", className: "bg-rose-50 text-rose-700" },
  override: { label: "Override", className: "bg-amber-50 text-amber-700" },
  code: { label: "Override code", className: "bg-slate-100 text-slate-600" },
};

const SELECT_CONTENT_CLASS =
  "z-[999] border border-slate-200 bg-white text-slate-900 shadow-xl";

async function logsFetch(url: string) {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  const headers = new Headers();

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, { cache: "no-store", headers });
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result?.message || "The request could not be completed.");
  }

  return result;
}

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const showValue = (v: Change["old"]): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";

  const n = Number(v);

  if (typeof v !== "string" || (v.trim() !== "" && Number.isFinite(n))) {
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }

  return String(v);
};

export default function PayrollLogs() {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [page, setPage] = useState({ current: 1, last: 1 });
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<number[]>([]);
  const requestRef = useRef(0);

  const load = useCallback(
    async (pageNumber = 1) => {
      const requestId = ++requestRef.current;

      setRows(null);
      try {
        const query = new URLSearchParams({ page: String(pageNumber) });

        if (action) query.set("action", action);
        if (search.trim()) query.set("search", search.trim());

        const result = await logsFetch(`${LOGS_URL}?${query}`);

        if (requestId !== requestRef.current) return; // outdated response
        setRows(result.data ?? []);
        setPage({
          current: result.current_page ?? 1,
          last: result.last_page ?? 1,
        });
      } catch (failure) {
        if (requestId !== requestRef.current) return;
        toast.error(
          failure instanceof Error
            ? failure.message
            : "Unable to load the payroll logs.",
        );
        setRows([]);
        setPage({ current: 1, last: 1 });
      }
    },
    [action, search],
  );

  // Reload when a filter changes. Typing in the search box waits 300ms.
  useEffect(() => {
    const timer = window.setTimeout(
      () => void load(1),
      search.trim() ? 300 : 0,
    );

    return () => window.clearTimeout(timer);
  }, [load, search]);

  const filtersActive = Boolean(search.trim() || action);

  const toggleOpen = (id: number) =>
    setOpen((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return (
    <div className="w-full min-w-0 space-y-4 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-start gap-3 p-5 sm:p-6">
          <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
            <ScrollText aria-hidden="true" size={20} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Payroll logs
            </h2>
            <p className="text-sm text-slate-500">
              Who added, edited or deleted something in payroll, and what
              changed.
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-2 border-y border-slate-100 p-4 sm:flex-row sm:items-center sm:px-6">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search payroll logs"
              className="pl-9"
              placeholder="Search user, employee or change"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select
            value={action || "all"}
            onValueChange={(v) => setAction(v === "all" ? "" : v)}
          >
            <SelectTrigger
              aria-label="Filter logs by action"
              className="w-full sm:w-[170px]"
            >
              <SelectValue placeholder="All actions" />
            </SelectTrigger>
            <SelectContent className={SELECT_CONTENT_CLASS} position="popper">
              <SelectItem value="all">All actions</SelectItem>
              {ACTIONS.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {filtersActive && (
            <Button
              className="shrink-0"
              type="button"
              variant="ghost"
              onClick={() => {
                setSearch("");
                setAction("");
              }}
            >
              Clear
            </Button>
          )}
        </div>

        {/* Results */}
        <div className="min-h-[200px]">
          {rows === null ? (
            <div className="flex min-h-40 items-center justify-center gap-3 text-sm text-slate-500">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
              Loading logs…
            </div>
          ) : rows.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-slate-500">
              {filtersActive
                ? "No logs match these filters."
                : "No payroll changes recorded yet."}
            </p>
          ) : (
            <ol className="divide-y divide-slate-100">
              {rows.map((row) => {
                const badge = BADGE[row.action] ?? {
                  label: row.action,
                  className: "bg-slate-100 text-slate-600",
                };
                const changes = row.changes ?? [];
                const expandable = changes.length > 0 || Boolean(row.reason);
                const isOpen = open.includes(row.id);
                const period =
                  row.period_month && row.period_cutoff
                    ? `${row.period_month}/${row.period_cutoff}${
                        row.period_year ? ` ${row.period_year}` : ""
                      }`
                    : null;

                return (
                  <li key={row.id} className="px-4 py-3 text-sm sm:px-6">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="min-w-0 flex-1">
                        <button
                          className="flex w-full items-start gap-1.5 text-left disabled:cursor-default"
                          disabled={!expandable}
                          type="button"
                          onClick={() => toggleOpen(row.id)}
                        >
                          {expandable ? (
                            isOpen ? (
                              <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                            )
                          ) : (
                            <span className="w-4 shrink-0" />
                          )}
                          <span className="font-medium text-slate-900">
                            {row.summary}
                          </span>
                        </button>
                        <p className="ml-5.5 mt-0.5 pl-[22px] text-xs text-slate-500">
                          {row.user_name ?? "System"}
                          {period ? ` · Period ${period}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <time className="whitespace-nowrap text-xs text-slate-500">
                          {formatDateTime(row.created_at)}
                        </time>
                      </div>
                    </div>

                    {isOpen && expandable && (
                      <div className="ml-[22px] mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                        {row.reason && (
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold text-slate-800">
                              Reason:
                            </span>{" "}
                            {row.reason}
                          </p>
                        )}

                        {changes.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[320px] text-xs">
                              <thead>
                                <tr className="text-left text-slate-500">
                                  <th className="py-1 pr-4 font-medium">
                                    Field
                                  </th>
                                  <th className="py-1 pr-4 font-medium">
                                    Before
                                  </th>
                                  <th className="py-1 font-medium">After</th>
                                </tr>
                              </thead>
                              <tbody className="tabular-nums">
                                {changes.map((c) => (
                                  <tr
                                    key={c.field}
                                    className="border-t border-slate-200"
                                  >
                                    <td className="py-1 pr-4 text-slate-700">
                                      {c.label}
                                    </td>
                                    <td className="py-1 pr-4 text-rose-700">
                                      {showValue(c.old)}
                                    </td>
                                    <td className="py-1 text-emerald-700">
                                      {showValue(c.new)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-6">
          <Button
            disabled={rows === null || page.current <= 1}
            size="sm"
            type="button"
            variant="outline"
            onClick={() => void load(page.current - 1)}
          >
            Previous
          </Button>
          <span className="text-xs text-slate-500">
            Page {page.current} of {page.last}
          </span>
          <Button
            disabled={rows === null || page.current >= page.last}
            size="sm"
            type="button"
            variant="outline"
            onClick={() => void load(page.current + 1)}
          >
            Next
          </Button>
        </div>
      </Card>
    </div>
  );
}
