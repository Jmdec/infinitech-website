"use client";
// components/client-payments/ClientPaymentDetail.tsx
// One client's page: info, totals, payment table (like the spreadsheet),
// add / edit / delete payments, mark "for billing" as paid.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Mail,
  Pencil,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  User,
} from "lucide-react";
import {
  CLIENT_PAYMENTS_HREF,
  type ClientDetail,
  type ClientPayment,
  type PaymentInput,
  type PaymentStatus,
  SERVICE_TONE,
  avatarTone,
  fmtDate,
  initials,
  peso,
  plural,
  serviceLabel,
  todayKey,
} from "@/lib/client-payments";
import {
  createPayment,
  deleteClient,
  deletePayment,
  fetchClient,
  updateClient,
  updatePayment,
} from "@/lib/client-payments-store";
import ClientFormModal from "@/components/client-payments/ClientFormModal";
import PaymentFormModal, {
  emptyPaymentForm,
} from "@/components/client-payments/PaymentFormModal";

type StatusFilter = "all" | PaymentStatus;

const toInput = (p: ClientPayment): PaymentInput => ({
  payment_date: p.payment_date,
  purpose: p.purpose,
  service: p.service,
  service_other: p.service_other ?? "",
  amount: p.amount,
  status: p.status,
  reference_no: p.reference_no ?? "",
  remarks: p.remarks ?? "",
});

export default function ClientPaymentDetail({
  clientId,
}: {
  clientId: number;
}) {
  const router = useRouter();
  const [client, setClient] = useState<ClientDetail | null>(null);
  const [error, setError] = useState("");
  const [year, setYear] = useState<string>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ClientPayment | null>(null);
  const [editingClient, setEditingClient] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setClient(await fetchClient(clientId));
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to load client.",
      );
    }
  }, [clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const years = useMemo(
    () =>
      Array.from(
        new Set(
          (client?.payments ?? []).map((p) => p.payment_date.slice(0, 4)),
        ),
      ).sort((a, b) => b.localeCompare(a)),
    [client],
  );

  const rows = useMemo(
    () =>
      (client?.payments ?? []).filter(
        (p) =>
          (year === "all" || p.payment_date.startsWith(year)) &&
          (status === "all" || p.status === status),
      ),
    [client, year, status],
  );

  const shownTotal = rows.reduce((sum, p) => sum + p.amount, 0);

  const markPaid = async (payment: ClientPayment) => {
    setBusyId(payment.id);
    try {
      await updatePayment(clientId, payment.id, {
        status: "paid",
        payment_date: todayKey(),
      });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (payment: ClientPayment) => {
    if (
      !window.confirm(`Delete "${payment.purpose}" (${peso(payment.amount)})?`)
    )
      return;
    setBusyId(payment.id);
    try {
      await deletePayment(clientId, payment.id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const removeClient = async () => {
    if (!client) return;
    if (
      !window.confirm(
        `Delete ${client.name} and all ${plural(client.payments_count, "payment", "payments")}? This can't be undone.`,
      )
    )
      return;
    await deleteClient(clientId);
    router.push(CLIENT_PAYMENTS_HREF);
  };

  if (error && !client) {
    return (
      <div className="space-y-4">
        <Link
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          href={CLIENT_PAYMENTS_HREF}
        >
          <ArrowLeft className="h-4 w-4" /> All clients
        </Link>
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-3xl bg-slate-100" />
        <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <Link
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        href={CLIENT_PAYMENTS_HREF}
      >
        <ArrowLeft className="h-4 w-4" /> All clients
      </Link>

      {/* client header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold ${avatarTone(client.id)}`}
          >
            {initials(client.name)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {client.name}
              </h1>
              {!client.is_active && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  Inactive
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
              {client.contact_person && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5" /> {client.contact_person}
                </span>
              )}
              {client.email && (
                <a
                  className="inline-flex items-center gap-1 hover:text-slate-800"
                  href={`mailto:${client.email}`}
                >
                  <Mail className="h-3.5 w-3.5" /> {client.email}
                </a>
              )}
              {client.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" /> {client.phone}
                </span>
              )}
              {!client.contact_person && !client.email && !client.phone && (
                <span>No contact details yet</span>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              onClick={() => setEditingClient(true)}
              type="button"
            >
              <Pencil className="h-4 w-4" /> Edit
            </button>
            <button
              aria-label="Delete client"
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              onClick={() => void removeClient()}
              type="button"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {client.notes && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-100">
            <StickyNote className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="whitespace-pre-line">{client.notes}</p>
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Total paid</p>
            <p className="text-xl font-bold tabular-nums text-emerald-700">
              {peso(client.total_paid)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-500">For billing</p>
            <p className="text-xl font-bold tabular-nums text-amber-700">
              {peso(client.total_for_billing)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-500">Last payment</p>
            <p className="text-xl font-bold text-slate-900">
              {client.last_payment_date
                ? fmtDate(client.last_payment_date, "short")
                : "—"}
            </p>
          </div>
        </div>
      </section>

      {/* payments */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="mr-auto text-base font-semibold text-slate-900">
            Payment history
          </h2>
          <select
            aria-label="Filter by year"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            onChange={(e) => setYear(e.target.value)}
            value={year}
          >
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            value={status}
          >
            <option value="all">All status</option>
            <option value="paid">Paid</option>
            <option value="for_billing">For billing</option>
          </select>
          <button
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
            onClick={() => setAdding(true)}
            type="button"
          >
            <Plus className="h-4 w-4" /> Add payment
          </button>
        </div>

        {rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">
            No payments here yet.
          </p>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Purpose</th>
                    <th className="px-3 py-2.5">Service</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-5 py-2.5 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((p) => (
                    <tr className="align-top hover:bg-slate-50/60" key={p.id}>
                      <td className="whitespace-nowrap px-5 py-3 text-slate-700">
                        {fmtDate(p.payment_date)}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-slate-900">
                          {p.purpose}
                        </p>
                        {(p.reference_no || p.remarks) && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {[
                              p.reference_no && `Ref ${p.reference_no}`,
                              p.remarks,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${SERVICE_TONE[p.service]}`}
                        >
                          {serviceLabel(p)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {p.status === "paid" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                          </span>
                        ) : (
                          <button
                            className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-100 hover:bg-amber-100 disabled:opacity-60"
                            disabled={busyId === p.id}
                            onClick={() => void markPaid(p)}
                            title="Mark as paid today"
                            type="button"
                          >
                            For billing · mark paid
                          </button>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-slate-900">
                        {peso(p.amount)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <button
                          aria-label="Edit payment"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          onClick={() => setEditing(p)}
                          type="button"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          aria-label="Delete payment"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          disabled={busyId === p.id}
                          onClick={() => void remove(p)}
                          type="button"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50">
                    <td
                      className="px-5 py-3 text-sm font-semibold text-slate-600"
                      colSpan={4}
                    >
                      Total ({plural(rows.length, "entry", "entries")})
                    </td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums text-slate-900">
                      {peso(shownTotal)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* mobile list */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {rows.map((p) => (
                <li className="px-5 py-4" key={p.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">{p.purpose}</p>
                      <p className="text-xs text-slate-500">
                        {fmtDate(p.payment_date, "short")} · {serviceLabel(p)}
                      </p>
                    </div>
                    <p className="whitespace-nowrap font-semibold tabular-nums text-slate-900">
                      {peso(p.amount)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    {p.status === "paid" ? (
                      <span className="text-xs font-semibold text-emerald-700">
                        Paid
                      </span>
                    ) : (
                      <button
                        className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-100"
                        disabled={busyId === p.id}
                        onClick={() => void markPaid(p)}
                        type="button"
                      >
                        For billing · mark paid
                      </button>
                    )}
                    <button
                      className="ml-auto text-xs font-medium text-slate-500"
                      onClick={() => setEditing(p)}
                      type="button"
                    >
                      Edit
                    </button>
                    <button
                      className="text-xs font-medium text-rose-600"
                      onClick={() => void remove(p)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
              <li className="flex justify-between bg-slate-50 px-5 py-3 text-sm font-semibold">
                <span className="text-slate-600">Total</span>
                <span className="tabular-nums text-slate-900">
                  {peso(shownTotal)}
                </span>
              </li>
            </ul>
          </>
        )}
      </section>

      {adding && (
        <PaymentFormModal
          initial={emptyPaymentForm()}
          onClose={() => setAdding(false)}
          onSubmit={async (values) => {
            await createPayment(clientId, values);
            setAdding(false);
            await load();
          }}
          submitLabel="Add payment"
          title={`Add payment · ${client.name}`}
        />
      )}

      {editing && (
        <PaymentFormModal
          initial={toInput(editing)}
          onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            await updatePayment(clientId, editing.id, values);
            setEditing(null);
            await load();
          }}
          submitLabel="Save changes"
          title="Edit payment"
        />
      )}

      {editingClient && (
        <ClientFormModal
          initial={{
            name: client.name,
            contact_person: client.contact_person ?? "",
            email: client.email ?? "",
            phone: client.phone ?? "",
            notes: client.notes ?? "",
            is_active: client.is_active,
          }}
          onClose={() => setEditingClient(false)}
          onSubmit={async (values) => {
            await updateClient(clientId, values);
            setEditingClient(false);
            await load();
          }}
          showActive
          submitLabel="Save"
          title="Edit client"
        />
      )}
    </div>
  );
}
