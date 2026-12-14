"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, LoaderCircle, Search } from "lucide-react";

import { formatPHTime } from "@/lib/format-ph-time";

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

type ClientPaymentLogRecord = {
  id: number;
  user_name: string | null;
  action: string;
  client_id: number | null;
  client_name: string | null;
  payment_id: number | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

const ENDPOINT = "/api/admin/client-payments/logs";

const ACTION_OPTIONS = [
  { value: "all", label: "All actions" },
  { value: "create", label: "Added" },
  { value: "edit", label: "Edited" },
  { value: "delete", label: "Deleted" },
];

const ACTION_BADGE: Record<string, string> = {
  create: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  edit: "bg-blue-50 text-blue-700 ring-blue-200",
  delete: "bg-red-50 text-red-700 ring-red-200",
};

const ACTION_LABEL: Record<string, string> = {
  create: "Added",
  edit: "Edited",
  delete: "Deleted",
};

const controlClass =
  "h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10";

export default function ClientPaymentLogs() {
  const [rows, setRows] = useState<ClientPaymentLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [action, setAction] = useState("all");
  const [openId, setOpenId] = useState<number | null>(null);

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
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page) });

        if (debounced) params.set("search", debounced);
        if (action !== "all") params.set("action", action);

        const res = await fetch(`${ENDPOINT}?${params}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(data?.message || "Could not load the activity logs.");
        }
        if (cancelled) return;

        setRows(data.data ?? []);
        setLastPage(data.last_page ?? 1);
        setTotal(data.total ?? 0);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error
              ? e.message
              : "Could not load the activity logs.",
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
  }, [page, debounced, action]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 text-slate-400"
            size={16}
          />
          <input
            aria-label="Search logs"
            className={`${controlClass} w-full pl-9`}
            placeholder="Search by client, user, or summary"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by action"
          className={`${controlClass} w-full sm:w-[170px]`}
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          {ACTION_OPTIONS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div
          className="m-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:m-5"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="w-full overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="whitespace-nowrap px-4 py-3">When</th>
              <th className="whitespace-nowrap px-4 py-3">User</th>
              <th className="whitespace-nowrap px-4 py-3">Action</th>
              <th className="whitespace-nowrap px-4 py-3">Type</th>
              <th className="whitespace-nowrap px-4 py-3">Client</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="h-48 text-center text-slate-500" colSpan={6}>
                  <span className="inline-flex items-center gap-2">
                    <LoaderCircle className="animate-spin" size={16} />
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
                    className="border-b border-slate-100 align-top text-slate-700 last:border-0 hover:bg-blue-50/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatPHTime(log.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {log.user_name ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ACTION_BADGE[log.action] ?? "bg-slate-100 text-slate-700 ring-slate-300"}`}
                      >
                        {ACTION_LABEL[log.action] ?? log.action}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {log.payment_id ? "Payment" : "Client"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {log.client_name ?? "—"}
                    </td>
                    <td className="min-w-[280px] px-4 py-3">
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
                              <span className="break-words text-red-600 line-through">
                                {c.old ?? "—"}
                              </span>
                              <span className="text-slate-400">→</span>
                              <span className="break-words text-emerald-700">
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
          <button
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={page <= 1 || loading}
            type="button"
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
          >
            <ChevronLeft aria-hidden="true" className="mr-1" size={16} />
            Previous
          </button>
          <button
            className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={page >= lastPage || loading}
            type="button"
            onClick={() => setPage((p) => Math.min(p + 1, lastPage))}
          >
            Next
            <ChevronRight aria-hidden="true" className="ml-1" size={16} />
          </button>
        </div>
      </div>
    </section>
  );
}
