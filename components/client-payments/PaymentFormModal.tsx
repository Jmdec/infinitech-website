"use client";
// components/client-payments/PaymentFormModal.tsx
// Add / edit one payment row for a client.

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import {
  type PaymentInput,
  type PaymentStatus,
  type ServiceType,
  SERVICE_OPTIONS,
  guessService,
  todayKey,
} from "@/lib/client-payments";

export const emptyPaymentForm = (): PaymentInput => ({
  payment_date: todayKey(),
  purpose: "",
  service: "social_media",
  service_other: "",
  amount: 0,
  status: "paid",
  reference_no: "",
  remarks: "",
});

const INPUT =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

export default function PaymentFormModal({
  title,
  submitLabel,
  initial,
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initial: PaymentInput;
  onClose: () => void;
  onSubmit: (values: PaymentInput) => Promise<void>;
}) {
  const [values, setValues] = useState<PaymentInput>(initial);
  const [amountText, setAmountText] = useState(
    initial.amount ? String(initial.amount) : "",
  );
  const [serviceTouched, setServiceTouched] = useState(
    Boolean(initial.purpose),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const setPurpose = (purpose: string) =>
    setValues((current) => ({
      ...current,
      purpose,
      service: serviceTouched ? current.service : guessService(purpose),
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(amountText.replace(/,/g, ""));
    if (!values.payment_date) return setError("Date is required.");
    if (!values.purpose.trim()) return setError("Purpose is required.");
    if (!Number.isFinite(amount) || amount <= 0)
      return setError("Amount must be more than zero.");
    if (values.service === "other" && !values.service_other?.trim())
      return setError("Please specify the service.");

    setSaving(true);
    setError("");
    try {
      await onSubmit({ ...values, amount });
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to save payment.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      aria-labelledby="payment-form-title"
      aria-modal="true"
      className="fixed inset-0 z-[60] !mt-0 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={() => !saving && onClose()}
      role="dialog"
    >
      <form
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="flex items-center justify-between">
          <h2
            className="text-lg font-semibold text-slate-900"
            id="payment-form-title"
          >
            {title}
          </h2>
          <button
            aria-label="Close"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
            type="button"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Date <span className="text-rose-600">*</span>
              <input
                className={`${INPUT} mt-1`}
                onChange={(e) =>
                  setValues((c) => ({ ...c, payment_date: e.target.value }))
                }
                type="date"
                value={values.payment_date}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Amount (₱) <span className="text-rose-600">*</span>
              <input
                className={`${INPUT} mt-1 tabular-nums`}
                inputMode="decimal"
                onChange={(e) =>
                  setAmountText(e.target.value.replace(/[^0-9.,]/g, ""))
                }
                placeholder="0.00"
                value={amountText}
              />
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-700">
            Purpose <span className="text-rose-600">*</span>
            <input
              autoFocus
              className={`${INPUT} mt-1`}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Social Media Management - December 2026"
              value={values.purpose}
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Service
              <select
                className={`${INPUT} mt-1`}
                onChange={(e) => {
                  setServiceTouched(true);
                  setValues((c) => ({
                    ...c,
                    service: e.target.value as ServiceType,
                  }));
                }}
                value={values.service}
              >
                {SERVICE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="text-sm font-medium text-slate-700">
              <legend>Status</legend>
              <div className="mt-1 flex rounded-lg border border-slate-300 p-0.5">
                {(
                  [
                    ["paid", "Paid"],
                    ["for_billing", "For billing"],
                  ] as [PaymentStatus, string][]
                ).map(([value, label]) => (
                  <button
                    className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium ${
                      values.status === value
                        ? value === "paid"
                          ? "bg-emerald-600 text-white"
                          : "bg-amber-500 text-white"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                    key={value}
                    onClick={() => setValues((c) => ({ ...c, status: value }))}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {values.service === "other" && (
            <label className="block text-sm font-medium text-slate-700">
              Specify service <span className="text-rose-600">*</span>
              <input
                autoFocus
                className={`${INPUT} mt-1`}
                onChange={(e) =>
                  setValues((c) => ({ ...c, service_other: e.target.value }))
                }
                placeholder="e.g. Logo Design, Photography, Hosting Renewal"
                value={values.service_other ?? ""}
              />
            </label>
          )}

          <label className="block text-sm font-medium text-slate-700">
            Reference / OR no.
            <input
              className={`${INPUT} mt-1`}
              onChange={(e) =>
                setValues((c) => ({ ...c, reference_no: e.target.value }))
              }
              value={values.reference_no ?? ""}
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Remarks
            <textarea
              className={`${INPUT} mt-1 min-h-[70px]`}
              onChange={(e) =>
                setValues((c) => ({ ...c, remarks: e.target.value }))
              }
              value={values.remarks ?? ""}
            />
          </label>
        </div>

        {error && (
          <p className="mt-3 text-sm text-rose-700" role="alert">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            disabled={saving}
            type="submit"
          >
            {saving ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
