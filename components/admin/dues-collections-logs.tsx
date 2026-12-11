"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import toast from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type LogChange = {
  field: string;
  label: string;
  old: string | null;
  new: string | null;
};

type DcAction =
  | "label_create"
  | "label_rename"
  | "label_delete"
  | "entry_create"
  | "entry_edit"
  | "entry_delete"
  | "entry_settle"
  | "proof";

type DcLogRow = {
  id: number;
  user_name: string | null;
  action: DcAction;
  target_label: string | null;
  summary: string;
  changes: LogChange[] | null;
  created_at: string;
};

type Meta = { current_page: number; last_page: number; total: number };
type GroupTab = "all" | "entries" | "settled" | "labels" | "proof";

const GROUP_TABS: { key: GroupTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "entries", label: "Entries" },
  { key: "settled", label: "Paid / Collected" },
  { key: "labels", label: "Labels" },
  { key: "proof", label: "Proof" },
];

const BADGE: Record<DcAction, { label: string; cls: string }> = {
  label_create: {
    label: "Label added",
    cls: "bg-blue-50 text-blue-700 ring-blue-200",
  },
  label_rename: {
    label: "Label renamed",
    cls: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  label_delete: {
    label: "Label deleted",
    cls: "bg-red-50 text-red-700 ring-red-200",
  },
  entry_create: {
    label: "Entry added",
    cls: "bg-blue-50 text-blue-700 ring-blue-200",
  },
  entry_edit: {
    label: "Entry edited",
    cls: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  entry_delete: {
    label: "Entry deleted",
    cls: "bg-red-50 text-red-700 ring-red-200",
  },
  entry_settle: {
    label: "Status",
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
  proof: {
    label: "Proof",
    cls: "bg-violet-50 text-violet-700 ring-violet-200",
  },
};

const PER_PAGE = 20;

const fmtStamp = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
};

export default function DuesCollectionsLogs() {
  const [logs, setLogs] = useState<DcLogRow[]>([]);
  const [meta, setMeta] = useState<Meta>({
    current_page: 1,
    last_page: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [group, setGroup] = useState<GroupTab>("all");
  const [openId, setOpenId] = useState<number | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("adminSessionActive");
      const params = new URLSearchParams({
        page: String(page),
        per_page: String(PER_PAGE),
      });
      if (debounced) params.set("search", debounced);
      if (group !== "all") params.set("group", group);

      const response = await fetch(
        `/api/admin/dues-collections/logs?${params.toString()}`,
        {
          cache: "no-store",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      const data = await response.json().catch(() => null);

      if (requestId !== requestRef.current) return;
      if (!response.ok) {
        throw new Error(
          data?.message || `Request failed (${response.status}).`,
        );
      }

      setLogs(data?.data ?? []);
      setMeta(data?.meta ?? { current_page: 1, last_page: 1, total: 0 });
    } catch (e) {
      if (requestId !== requestRef.current) return;
      const message = e instanceof Error ? e.message : "Unable to load logs.";
      setError(message);
      toast.error(message);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [page, debounced, group]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
        {GROUP_TABS.map((t) => (
          <button
            key={t.key}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              group === t.key
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
            type="button"
            onClick={() => {
              setGroup(t.key);
              setPage(1);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 sm:p-5">
        <div className="relative min-w-[240px] max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            aria-label="Search logs"
            className="pl-9"
            placeholder="Search by entry, label or user"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button
          className="ml-auto h-10"
          disabled={loading}
          variant="outline"
          onClick={() => void load()}
        >
          <RefreshCw
            className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      <div className="divide-y divide-slate-100">
        {loading && logs.length === 0 ? (
          <div className="flex h-40 items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading logs...
          </div>
        ) : error && logs.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-3">
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        ) : logs.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-sm text-slate-500">
            No logs found.
          </div>
        ) : (
          logs.map((log) => {
            const badge = BADGE[log.action] ?? {
              label: log.action,
              cls: "bg-slate-50 text-slate-700 ring-slate-200",
            };
            const hasChanges = !!log.changes && log.changes.length > 0;
            const open = openId === log.id;

            return (
              <div key={log.id} className="px-4 py-3 sm:px-6">
                <button
                  className="flex w-full items-start gap-3 text-left"
                  disabled={!hasChanges}
                  type="button"
                  onClick={() => setOpenId(open ? null : log.id)}
                >
                  <span
                    className={`mt-0.5 shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900">
                      {log.summary}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {log.user_name || "System"} · {fmtStamp(log.created_at)}
                    </span>
                  </span>
                  {hasChanges && (
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  )}
                </button>

                {open && hasChanges && (
                  <ul className="mt-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:ml-[110px]">
                    {log.changes!.map((c, i) => (
                      <li
                        key={`${c.field}-${i}`}
                        className="flex flex-wrap gap-x-2 text-slate-700"
                      >
                        <span className="font-semibold text-slate-900">
                          {c.label}:
                        </span>
                        {c.old !== null && c.old !== "" ? (
                          <>
                            <span className="text-slate-500 line-through">
                              {c.old}
                            </span>
                            <span>→</span>
                            <span>{c.new ?? "—"}</span>
                          </>
                        ) : (
                          <span>{c.new ?? "—"}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-xs text-slate-500">
          Page {meta.current_page} of {Math.max(meta.last_page, 1)}
          <span className="mx-2">·</span>
          {meta.total} log{meta.total === 1 ? "" : "s"}
        </p>

        {meta.last_page > 1 && (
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
              disabled={page >= meta.last_page || loading}
              size="sm"
              variant="outline"
              onClick={() => setPage((p) => Math.min(p + 1, meta.last_page))}
            >
              Next
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
