"use client";

// components/reimbursement-logs.tsx  (or wherever your other *Logs components live)
//
// Same look and behavior as EmployeeLogs. Reads the paginated response of
// GET /api/admin/reimbursements/logs (Laravel ReimbursementLogController).

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, Loader, Search } from "lucide-react";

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

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

type LogRecord = {
  id: number;
  user_name: string | null;
  action: string;
  reimbursement_id: string;
  employee_name: string | null;
  employee_email: string | null;
  amount: number | null;
  summary: string;
  changes?: LogChange[] | null;
  created_at: string;
};

type ActionOption = { value: string; label: string };

const ACTIONS: ActionOption[] = [
  { value: "all", label: "All actions" },
  { value: "status", label: "Approve / Reject" },
  { value: "delete", label: "Deleted" },
];

const BADGE: Record<string, string> = {
  status: "bg-amber-50 text-amber-700 ring-amber-200",
  delete: "bg-red-50 text-red-700 ring-red-200",
  create: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  edit: "bg-blue-50 text-blue-700 ring-blue-200",
};

const ACTION_LABEL: Record<string, string> = {
  status: "Status",
  delete: "Deleted",
  create: "Added",
  edit: "Edited",
};

const formatWhen = (iso: string) => {
  const d = new Date(iso);

  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
};

const formatPeso = (n: number | null) =>
  n === null || n === undefined
    ? "—"
    : new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
      }).format(Number(n));

export default function ReimbursementLogs({
  endpoint = "/api/admin/reimbursements/logs",
  actions = ACTIONS,
}: {
  endpoint?: string;
  actions?: ActionOption[];
}) {
  const [rows, setRows] = useState<LogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [action, setAction] = useState("all");
  const [openId, setOpenId] = useState<number | null>(null);

  // debounce the search box
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 350);

    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem("adminSessionActive");
        const params = new URLSearchParams({ page: String(page) });

        if (debounced) params.set("search", debounced);
        if (action !== "all") params.set("action", action);

        const res = await fetch(`${endpoint}?${params}`, {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data?.message || "Failed to load logs");
        if (cancelled) return;

        // Laravel's paginator: data, last_page, total
        setRows(data.data ?? []);
        setLastPage(data.last_page ?? 1);
        setTotal(data.total ?? 0);
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : "Failed to load logs",
          );
          setRows([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, debounced, action, endpoint]);

  return (
    <div className="w-full min-w-0 space-y-4 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search logs"
              className="pl-9"
              placeholder="Search by employee, email, request ID, user, or summary"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select
            value={action}
            onValueChange={(v) => {
              setAction(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="h-10 w-full sm:w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              className="z-[999] border border-slate-200 bg-white text-slate-900 shadow-xl"
              position="popper"
            >
              {actions.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="whitespace-nowrap px-4 py-3">When</th>
                <th className="whitespace-nowrap px-4 py-3">User</th>
                <th className="whitespace-nowrap px-4 py-3">Action</th>
                <th className="whitespace-nowrap px-4 py-3">Employee</th>
                <th className="whitespace-nowrap px-4 py-3">Amount</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="h-48 text-center text-slate-500" colSpan={6}>
                    <span className="inline-flex items-center gap-2">
                      <Loader className="h-4 w-4 animate-spin" />
                      Loading logs...
                    </span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td className="h-48 text-center text-slate-500" colSpan={6}>
                    No logs found.
                  </td>
                </tr>
              ) : (
                rows.map((log) => {
                  const open = openId === log.id;
                  const hasChanges = Boolean(log.changes?.length);

                  return (
                    <tr
                      key={log.id}
                      className="border-b border-slate-100 align-top hover:bg-blue-50/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatWhen(log.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {log.user_name ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[log.action] ?? ""}`}
                        >
                          {ACTION_LABEL[log.action] ?? log.action}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {log.employee_name ?? "—"}
                        </div>
                        {log.employee_email && (
                          <div className="text-xs text-slate-500">
                            {log.employee_email}
                          </div>
                        )}
                        <div className="text-xs text-slate-400">
                          {log.reimbursement_id}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                        {formatPeso(log.amount)}
                      </td>
                      <td className="min-w-[280px] px-4 py-3 text-slate-700">
                        <p>{log.summary}</p>

                        {hasChanges && (
                          <button
                            className="mt-1 text-xs font-medium text-blue-600 hover:underline"
                            type="button"
                            onClick={() => setOpenId(open ? null : log.id)}
                          >
                            {open ? "Hide changes" : "Show changes"}
                          </button>
                        )}

                        {open && hasChanges && (
                          <ul className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                            {log.changes!.map((c) => (
                              <li
                                key={c.field}
                                className="flex flex-wrap gap-x-2"
                              >
                                <span className="font-semibold text-slate-800">
                                  {c.label}:
                                </span>
                                <span className="text-red-600 line-through">
                                  {c.old ?? "—"}
                                </span>
                                <span className="text-slate-400">→</span>
                                <span className="text-emerald-700">
                                  {c.new ?? "—"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-slate-500">
            Page {page} of {Math.max(lastPage, 1)}
            <span className="mx-2">·</span>
            {total} log{total === 1 ? "" : "s"}
          </p>

          <div className="flex items-center gap-2">
            <Button
              className="h-9 rounded-lg px-3"
              disabled={page <= 1 || loading}
              size="sm"
              variant="outline"
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
            >
              <ChevronLeft className="mr-1 h-4 w-4" />
              Previous
            </Button>
            <Button
              className="h-9 rounded-lg px-3"
              disabled={page >= lastPage || loading}
              size="sm"
              variant="outline"
              onClick={() => setPage((p) => Math.min(p + 1, lastPage))}
            >
              Next
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
