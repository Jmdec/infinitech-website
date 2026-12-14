"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Loader, Search } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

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
        const a = await get<{ data: Row[] }>(
          `/api/admin/final-pay?year=${year}`,
        );

        if (cancelled) return;
        setRows(a.data ?? []);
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

        <div className="max-h-[70vh] overflow-auto">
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
                    <tr key={r.id} className="hover:bg-blue-50/40">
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
    </div>
  );
}
