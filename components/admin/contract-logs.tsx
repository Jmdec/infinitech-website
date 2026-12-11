// File: components/admin/contract-logs.tsx
"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  History,
  Loader,
  RefreshCw,
  Search,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/* ────────────────────────────────────────────────────────────────────────
   CONTRACT LOGS
   Every create / edit / delete of a contract, newest first.
   Pass contractId to show only one contract (e.g. on /admin/contracts/[id]).
   Data: GET /api/admin/contracts/logs
   ──────────────────────────────────────────────────────────────────────── */

const API = "/api/admin/contracts/logs";
const PER_PAGE = 20;

type Change = { field: string; label: string; old: string; new: string };

type LogRow = {
  id: number;
  user_name: string | null;
  action: string;
  contract_id: number | null;
  client_name: string | null;
  service: string | null;
  summary: string;
  changes: Change[] | null;
  created_at: string;
};

type Meta = {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

const ACTIONS: Record<string, { label: string; className: string }> = {
  created: {
    label: "Created",
    className: "bg-emerald-100 text-emerald-700 border-emerald-200",
  },
  updated: {
    label: "Updated",
    className: "bg-blue-100 text-blue-700 border-blue-200",
  },
  deleted: {
    label: "Deleted",
    className: "bg-red-100 text-red-700 border-red-200",
  },
};

const actionStyle = (action: string) =>
  ACTIONS[action] ?? {
    label: action.charAt(0).toUpperCase() + action.slice(1),
    className: "bg-slate-100 text-slate-700 border-slate-200",
  };

const formatWhen = (iso: string) => {
  const d = new Date(iso);

  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

// Same request style as the 13th month page (the proxy needs Authorization).
async function fetchLogs(
  params: URLSearchParams,
): Promise<{ data: LogRow[]; meta: Meta }> {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  const headers = new Headers({ Accept: "application/json" });

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API}?${params.toString()}`, {
    cache: "no-store",
    headers,
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.message || `Request failed (${response.status}).`);
  }

  return data;
}

export default function ContractLogs({ contractId }: { contractId?: number }) {
  const requestIdRef = useRef(0);

  const [logs, setLogs] = useState<LogRow[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [action, setAction] = useState("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  // Wait until typing stops before searching.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(PER_PAGE),
    });

    if (debouncedSearch) params.set("search", debouncedSearch);
    if (action !== "all") params.set("action", action);
    if (contractId) params.set("contract_id", String(contractId));

    setLoading(true);
    fetchLogs(params)
      .then((res) => {
        if (requestId !== requestIdRef.current) return;
        setLogs(res.data ?? []);
        setMeta(res.meta ?? null);
      })
      .catch((error) => {
        if (requestId !== requestIdRef.current) return;
        setLogs([]);
        setMeta(null);
        toast.error(
          error instanceof Error ? error.message : "Failed to load logs.",
        );
      })
      .finally(() => {
        if (requestId === requestIdRef.current) setLoading(false);
      });
  }, [page, debouncedSearch, action, contractId, reloadKey]);

  const toggle = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });

  const lastPage = meta?.last_page ?? 1;

  return (
    <Card className="overflow-hidden rounded-2xl border-2 border-slate-200 bg-white shadow-xl">
      {/* ── Controls ── */}
      <div className="flex flex-wrap items-center gap-3 border-b bg-gradient-to-r from-slate-50 to-blue-50/30 p-4 sm:px-6">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-blue-600" />
          <span className="font-semibold">Contract logs</span>
          {meta && (
            <span className="text-sm text-muted-foreground">
              ({meta.total})
            </span>
          )}
        </div>

        <div className="relative min-w-[220px] max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search logs"
            className="pl-9"
            placeholder="Search client, user, change..."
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
          <SelectTrigger className="w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {Object.entries(ACTIONS).map(([key, a]) => (
              <SelectItem key={key} value={key}>
                {a.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          className="ml-auto"
          disabled={loading}
          size="sm"
          title="Refresh"
          type="button"
          variant="outline"
          onClick={() => setReloadKey((k) => k + 1)}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {/* ── List ── */}
      {loading && logs.length === 0 ? (
        <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
          <Loader className="mr-2 h-4 w-4 animate-spin" />
          Loading logs...
        </div>
      ) : logs.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <History className="h-10 w-10 text-muted-foreground/50" />
          {debouncedSearch || action !== "all"
            ? "No logs match your filters."
            : "No changes recorded yet."}
        </div>
      ) : (
        <ul className={`divide-y ${loading ? "opacity-60" : ""}`}>
          {logs.map((log) => {
            const style = actionStyle(log.action);
            const changes = log.changes ?? [];
            const isOpen = expanded.has(log.id);

            return (
              <li key={log.id}>
                <button
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 sm:px-6"
                  disabled={changes.length === 0}
                  type="button"
                  onClick={() => toggle(log.id)}
                >
                  <Badge
                    className={`mt-0.5 shrink-0 ${style.className}`}
                    variant="outline"
                  >
                    {style.label}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm text-slate-900">
                      {log.summary}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {log.user_name || "System"} · {formatWhen(log.created_at)}
                    </p>
                  </div>
                  {changes.length > 0 && (
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  )}
                </button>

                {isOpen && changes.length > 0 && (
                  <div className="px-4 pb-4 sm:px-6">
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-xs text-slate-600">
                          <tr>
                            <th className="px-3 py-2 text-left font-semibold">
                              Field
                            </th>
                            <th className="px-3 py-2 text-left font-semibold">
                              Before
                            </th>
                            <th className="px-3 py-2 text-left font-semibold">
                              After
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {changes.map((c, i) => (
                            <Fragment key={`${c.field}-${i}`}>
                              <tr>
                                <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-700">
                                  {c.label}
                                </td>
                                <td className="px-3 py-2 text-slate-500 line-through decoration-slate-300">
                                  {c.old}
                                </td>
                                <td className="px-3 py-2 text-slate-900">
                                  {c.new}
                                </td>
                              </tr>
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* ── Pagination ── */}
      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-2 border-t p-3">
          <Button
            disabled={page <= 1 || loading}
            size="sm"
            type="button"
            variant="outline"
            onClick={() => setPage((p) => Math.max(p - 1, 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-medium">
            Page {page} of {lastPage}
          </span>
          <Button
            disabled={page >= lastPage || loading}
            size="sm"
            type="button"
            variant="outline"
            onClick={() => setPage((p) => Math.min(p + 1, lastPage))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </Card>
  );
}
