"use client";
// components/client-payments/ClientFormModal.tsx
// Add / edit a client. Used by the cards page and the client page.

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import type { ClientInput } from "@/lib/client-payments";

const INPUT =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

export default function ClientFormModal({
  title,
  submitLabel,
  initial,
  showActive = false,
  onClose,
  onSubmit,
}: {
  title: string;
  submitLabel: string;
  initial: ClientInput;
  showActive?: boolean;
  onClose: () => void;
  onSubmit: (values: ClientInput) => Promise<void>;
}) {
  const [values, setValues] = useState<ClientInput>(initial);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const set = (key: keyof ClientInput, value: string | boolean) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!values.name.trim()) {
      setError("Client name is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSubmit(values);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Unable to save client.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      aria-labelledby="client-form-title"
      aria-modal="true"
      className="fixed inset-0 z-[60] !mt-0 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={() => !saving && onClose()}
      role="dialog"
    >
      <form
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <div className="flex items-center justify-between">
          <h2
            className="text-lg font-semibold text-slate-900"
            id="client-form-title"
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
          <label className="block text-sm font-medium text-slate-700">
            Client name <span className="text-rose-600">*</span>
            <input
              autoFocus
              className={`${INPUT} mt-1`}
              onChange={(e) => set("name", e.target.value)}
              placeholder="e.g. Hilee Tumbler"
              value={values.name}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Contact person
            <input
              className={`${INPUT} mt-1`}
              onChange={(e) => set("contact_person", e.target.value)}
              value={values.contact_person}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Email
              <input
                className={`${INPUT} mt-1`}
                onChange={(e) => set("email", e.target.value)}
                type="email"
                value={values.email}
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Phone
              <input
                className={`${INPUT} mt-1`}
                onChange={(e) => set("phone", e.target.value)}
                value={values.phone}
              />
            </label>
          </div>
          <label className="block text-sm font-medium text-slate-700">
            Notes
            <textarea
              className={`${INPUT} mt-1 min-h-[80px]`}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Contract terms, billing reminders…"
              value={values.notes}
            />
          </label>
          {showActive && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                checked={values.is_active}
                className="h-4 w-4 rounded border-slate-300"
                onChange={(e) => set("is_active", e.target.checked)}
                type="checkbox"
              />
              Active client
            </label>
          )}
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
