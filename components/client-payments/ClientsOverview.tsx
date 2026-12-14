"use client";
// components/client-payments/ClientsOverview.tsx
// Client Payment History: summary tiles + one card per client, plus a Logs tab.
// Clicking a card opens /admin/client-payments/[id].

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarDays,
  Plus,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react";
import {
  CLIENT_PAYMENTS_HREF,
  EMPTY_CLIENT_FORM,
  type ClientsOverview as Overview,
  avatarTone,
  fmtDate,
  initials,
  peso,
  plural,
} from "@/lib/client-payments";
import { createClient, fetchOverview } from "@/lib/client-payments-store";
import ClientFormModal from "@/components/client-payments/ClientFormModal";
import ClientPaymentLogs from "@/components/client-payments/ClientPaymentLogs";

type SortKey = "name" | "total" | "recent";
type Filter = "all" | "active" | "billing" | "inactive";
type Tab = "clients" | "logs";

const TABS: { key: Tab; label: string }[] = [
  { key: "clients", label: "Clients" },
  { key: "logs", label: "Logs" },
];

function Tile({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p
        className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${tone}`}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export default function ClientsOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("name");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<Tab>("clients");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      setData(await fetchOverview());
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to load clients.",
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const clients = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.clients
      .filter((c) => !q || c.name.toLowerCase().includes(q))
      .filter((c) => {
        if (filter === "active") return c.is_active;
        if (filter === "inactive") return !c.is_active;
        if (filter === "billing") return c.total_for_billing > 0;
        return true;
      })
      .sort((a, b) => {
        if (sort === "total") return b.total_paid - a.total_paid;
        if (sort === "recent")
          return (b.last_payment_date ?? "").localeCompare(
            a.last_payment_date ?? "",
          );
        return a.name.localeCompare(b.name);
      });
  }, [data, query, sort, filter]);

  const summary = data?.summary;

  return (
    <div className="space-y-6 pb-8">
      <header className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-r from-sky-600 to-indigo-600 px-6 py-8 text-white shadow-lg sm:px-9">
        <div className="absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-sky-100">
              <Wallet aria-hidden="true" className="h-3.5 w-3.5" />
              Finance
            </p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
              Client Payment History
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/90 sm:text-base">
              Pick a client to see and record their payments.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-sm font-medium hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
              disabled={refreshing}
              onClick={() => void load()}
              type="button"
            >
              <RefreshCw
                aria-hidden="true"
                className={refreshing ? "animate-spin" : ""}
                size={16}
              />
              Refresh
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              onClick={() => setAdding(true)}
              type="button"
            >
              <Plus aria-hidden="true" size={16} />
              Add client
            </button>
          </div>
        </div>
      </header>

      {/* tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              tab === t.key
                ? "border-blue-600 text-blue-600"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
            key={t.key}
            onClick={() => setTab(t.key)}
            type="button"
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "logs" ? (
        <ClientPaymentLogs />
      ) : (
        <>
          {error && (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {/* summary tiles */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {summary ? (
              <>
                <Tile
                  label={`Collected in ${summary.month_label}`}
                  tone="text-sky-800"
                  value={peso(summary.collected_this_month)}
                />
                <Tile
                  label={`Collected in ${summary.year}`}
                  tone="text-emerald-700"
                  value={peso(summary.collected_this_year)}
                />
                <Tile
                  hint="Entries marked for billing"
                  label="Waiting for payment"
                  tone="text-amber-700"
                  value={peso(summary.for_billing)}
                />
                <Tile
                  label="Clients"
                  tone="text-slate-900"
                  value={String(summary.clients)}
                />
              </>
            ) : (
              Array.from({ length: 4 }).map((_, i) => (
                <div
                  className="h-24 animate-pulse rounded-2xl bg-slate-100"
                  key={i}
                />
              ))
            )}
          </div>

          {/* toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search clients</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search clients…"
                value={query}
              />
            </label>
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
              {(
                [
                  ["all", "All"],
                  ["active", "Active"],
                  ["billing", "For billing"],
                  ["inactive", "Inactive"],
                ] as [Filter, string][]
              ).map(([value, label]) => (
                <button
                  className={`rounded-md px-3 py-1.5 font-medium ${
                    filter === value
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                  key={value}
                  onClick={() => setFilter(value)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="Sort clients"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              onChange={(e) => setSort(e.target.value as SortKey)}
              value={sort}
            >
              <option value="name">Sort: Name</option>
              <option value="total">Sort: Total paid</option>
              <option value="recent">Sort: Latest payment</option>
            </select>
          </div>

          {/* client cards */}
          {!data ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  className="h-40 animate-pulse rounded-2xl bg-slate-100"
                  key={i}
                />
              ))}
            </div>
          ) : clients.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <Building2 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-600">
                No clients match.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {clients.map((client) => (
                <Link
                  className={`group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    client.is_active ? "" : "opacity-70"
                  }`}
                  href={`${CLIENT_PAYMENTS_HREF}/${client.id}`}
                  key={client.id}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${avatarTone(client.id)}`}
                    >
                      {initials(client.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {client.name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {plural(client.payments_count, "payment", "payments")}
                        {!client.is_active && " · Inactive"}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                  </div>

                  <p className="mt-4 text-xs font-medium text-slate-500">
                    Total paid
                  </p>
                  <p className="text-xl font-bold tabular-nums text-slate-900">
                    {peso(client.total_paid)}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {client.last_payment_date
                        ? `Last paid ${fmtDate(client.last_payment_date, "short")}`
                        : "No payments yet"}
                    </span>
                    {client.total_for_billing > 0 && (
                      <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 ring-1 ring-amber-100">
                        {peso(client.total_for_billing)} for billing
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      {adding && (
        <ClientFormModal
          initial={EMPTY_CLIENT_FORM}
          onClose={() => setAdding(false)}
          onSubmit={async (values) => {
            await createClient(values);
            setAdding(false);
            await load();
          }}
          submitLabel="Add client"
          title="Add client"
        />
      )}
    </div>
  );
}
