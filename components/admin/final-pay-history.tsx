"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Loader, Search } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type Employee } from "@/components/admin/employee-types";

type Row = {
  id: number;
  employee_id: number;
  last_working_day: string;
  period_month: number;
  cutoff: string;
  status: "draft" | "final";
  gross_pay: number;
  total_deduction: number;
  net_pay: number;
  updated_at: string | null;
};
type Log = {
  id: number;
  employee_id: number;
  action: string;
  reason: string | null;
  user_id: number | null;
  created_at: string | null;
  net_pay: number | null;
  last_working_day: string | null;
};

const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const nameOf = (e?: Employee) => {
  if (!e) return "—";

  const x = e as any;
  const given = [x.first_name, x.middle_name, x.suffix]
    .filter(Boolean)
    .join(" ");

  return [x.last_name, given].filter(Boolean).join(", ") || "—";
};

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

const ACTION_STYLE: Record<string, string> = {
  created: "bg-blue-50 text-blue-700 ring-blue-200",
  updated: "bg-slate-50 text-slate-700 ring-slate-200",
  finalized: "bg-green-50 text-green-700 ring-green-200",
  unlocked: "bg-amber-50 text-amber-700 ring-amber-200",
  deleted: "bg-red-50 text-red-700 ring-red-200",
};

async function get<T>(url: string): Promise<T> {
  const token = localStorage.getItem("adminSessionActive");
  const res = await fetch(url, {
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const data = await res.json().catch(() => null);

  if (!res.ok)
    throw new Error(data?.message || `Request failed (${res.status}).`);

  return data as T;
}

export default function FinalPayHistory({
  year,
  employees,
}: {
  year: number;
  employees: Employee[];
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [empFilter, setEmpFilter] = useState<number | null>(null);

  const byId = useMemo(() => {
    const m = new Map<number, Employee>();

    employees.forEach((e) => m.set(e.id, e));

    return m;
  }, [employees]);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    (async () => {
      try {
        const [a, b] = await Promise.all([
          get<{ data: Row[] }>(`/api/admin/final-pay?year=${year}`),
          get<{ data: Log[] }>(`/api/admin/final-pay/history?year=${year}`),
        ]);

        if (cancelled) return;
        setRows(a.data ?? []);
        setLogs(b.data ?? []);
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error ? error.message : "Failed to load history",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [year]);

  const query = q.trim().toLowerCase();
  const shownRows = rows.filter((r) => {
    const e = byId.get(r.employee_id);

    return (
      !query ||
      nameOf(e).toLowerCase().includes(query) ||
      String(e?.id_number ?? "")
        .toLowerCase()
        .includes(query)
    );
  });
  const shownLogs = logs.filter(
    (l) => empFilter === null || l.employee_id === empFilter,
  );

  const th =
    "whitespace-nowrap border-b border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500";
  const td = "whitespace-nowrap border-b border-slate-100 px-3 py-2 text-sm";

  return (
    <div className="w-full min-w-0 space-y-5 px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-semibold text-slate-800">
            Final pay records · {year}
          </h2>
          <div className="relative ml-auto min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search final pays"
              className="h-10 pl-9"
              placeholder="Search by name or ID number"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        <div className="max-h-[50vh] overflow-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead className="sticky top-0">
              <tr>
                <th className={th}>ID</th>
                <th className={th}>Employee</th>
                <th className={th}>Last working day</th>
                <th className={`${th} text-right`}>Gross</th>
                <th className={`${th} text-right`}>Deductions</th>
                <th className={`${th} text-right`}>Net pay</th>
                <th className={th}>Status</th>
                <th className={th}>Updated</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    className="h-32 text-center text-sm text-slate-500"
                    colSpan={8}
                  >
                    <Loader className="mr-2 inline h-4 w-4 animate-spin" />
                    Loading...
                  </td>
                </tr>
              ) : shownRows.length === 0 ? (
                <tr>
                  <td
                    className="h-32 text-center text-sm text-slate-500"
                    colSpan={8}
                  >
                    No final pay saved for {year}.
                  </td>
                </tr>
              ) : (
                shownRows.map((r) => {
                  const e = byId.get(r.employee_id);

                  return (
                    <tr
                      key={r.id}
                      className={`cursor-pointer hover:bg-blue-50/40 ${
                        empFilter === r.employee_id ? "bg-blue-50" : ""
                      }`}
                      onClick={() =>
                        setEmpFilter((cur) =>
                          cur === r.employee_id ? null : r.employee_id,
                        )
                      }
                    >
                      <td className={`${td} font-mono text-xs`}>
                        {e?.id_number ?? "—"}
                      </td>
                      <td className={`${td} font-medium`}>{nameOf(e)}</td>
                      <td className={td}>{r.last_working_day}</td>
                      <td className={`${td} text-right tabular-nums`}>
                        {money(r.gross_pay)}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>
                        {money(r.total_deduction)}
                      </td>
                      <td
                        className={`${td} text-right font-semibold tabular-nums`}
                      >
                        {money(r.net_pay)}
                      </td>
                      <td className={td}>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                            r.status === "final"
                              ? "bg-green-50 text-green-700 ring-green-200"
                              : "bg-amber-50 text-amber-700 ring-amber-200"
                          }`}
                        >
                          {r.status === "final" ? "Final" : "Draft"}
                        </span>
                      </td>
                      <td className={`${td} text-xs text-slate-500`}>
                        {when(r.updated_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-semibold text-slate-800">
            Activity log
            {empFilter !== null && (
              <span className="ml-2 font-normal text-slate-500">
                · {nameOf(byId.get(empFilter))}
              </span>
            )}
          </h2>
          {empFilter !== null && (
            <Button
              className="ml-auto h-8"
              type="button"
              variant="ghost"
              onClick={() => setEmpFilter(null)}
            >
              Show all
            </Button>
          )}
        </div>

        <div className="max-h-[50vh] overflow-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead className="sticky top-0">
              <tr>
                <th className={th}>When</th>
                <th className={th}>Employee</th>
                <th className={th}>Action</th>
                <th className={th}>Last working day</th>
                <th className={`${th} text-right`}>Net pay</th>
                <th className={th}>Reason</th>
                <th className={th}>By (user)</th>
              </tr>
            </thead>
            <tbody>
              {shownLogs.length === 0 ? (
                <tr>
                  <td
                    className="h-24 text-center text-sm text-slate-500"
                    colSpan={7}
                  >
                    No activity yet.
                  </td>
                </tr>
              ) : (
                shownLogs.map((l) => (
                  <tr key={l.id}>
                    <td className={`${td} text-xs text-slate-500`}>
                      {when(l.created_at)}
                    </td>
                    <td className={`${td} font-medium`}>
                      {nameOf(byId.get(l.employee_id))}
                    </td>
                    <td className={td}>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${
                          ACTION_STYLE[l.action] ?? ACTION_STYLE.updated
                        }`}
                      >
                        {l.action}
                      </span>
                    </td>
                    <td className={td}>{l.last_working_day ?? "—"}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      {l.net_pay !== null ? money(l.net_pay) : "—"}
                    </td>
                    <td
                      className={`${td} max-w-[260px] truncate text-slate-600`}
                    >
                      {l.reason ?? "—"}
                    </td>
                    <td className={`${td} text-xs text-slate-500`}>
                      {l.user_id ?? "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
