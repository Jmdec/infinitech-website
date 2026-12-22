// File: components/admin/ob-shared.tsx
"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Who is logged in (from the My Profile endpoint).
export function useMe() {
  const [me, setMe] = useState<{ id: number | null; name: string } | null>(
    null,
  );

  useEffect(() => {
    api("/api/admin/my-profile")
      .then((d) => {
        const p = d?.data?.employee ?? d?.data ?? d?.employee ?? d;
        const name =
          p?.full_name ||
          [p?.first_name, p?.middle_name, p?.last_name, p?.suffix]
            .filter(Boolean)
            .join(" ") ||
          p?.name ||
          "";
        // Only treat the id as an employee id if this is an employee record.
        setMe({ id: p?.first_name ? p.id : null, name });
      })
      .catch(() => toast.error("Could not load your name."));
  }, []);

  return me;
}

export type ObRecord = {
  id: number;
  employee_name: string;
  destination: string;
  purpose: string;
  ob_date: string;
  status: "Pending" | "Done";
  done_at?: string | null;
  created_at?: string;
  proof_url?: string | null;
  proof_uploaded?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
};

export async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || "Request failed. Please try again.");
  }
  return data;
}

// "2026-12-23" -> "December 23, 2026" (T00:00:00 avoids timezone shifts)
const longDate = (v: string) =>
  new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const time = (v?: string | null) =>
  v
    ? new Date(v).toLocaleTimeString("en-PH", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "--:--";

const duration = (a?: string, b?: string | null) => {
  if (!a || !b) return "--";
  // Count by clock minute so it matches the Out and Back times shown.
  const minute = (v: string) => Math.floor(+new Date(v) / 60000);
  const m = Math.max(0, minute(b) - minute(a));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};

const TABS = [
  ["All", "Total"],
  ["Pending", "On OB"],
  ["Done", "Returned"],
] as const;

// Shared console layout for both OB pages.
export function ObBoard({
  title,
  subtitle,
  records,
  base,
  onNew,
  onMarkDone,
}: {
  title: string;
  subtitle: string;
  records: ObRecord[];
  base: string;
  onNew: () => void;
  onMarkDone: (record: ObRecord) => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("All");
  const [query, setQuery] = useState("");
  const [proof, setProof] = useState<ObRecord | null>(null);

  const rows = records.filter(
    (r) =>
      (tab === "All" || r.status === tab) &&
      `${r.employee_name} ${r.destination} ${r.purpose}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );

  return (
    <div className="min-h-full space-y-4 bg-slate-100 p-3 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 p-5 text-white shadow-lg sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <MapPin className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
            <p className="text-sm text-blue-100">{subtitle}</p>
          </div>
        </div>
        <Button
          className="bg-white font-semibold text-blue-700 hover:bg-blue-50"
          onClick={onNew}
        >
          <Plus className="mr-1 h-4 w-4" />
          New OB
        </Button>
      </header>

      <div className="grid grid-cols-3 gap-3">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={tab === key}
            className={`rounded-xl border bg-white px-4 py-3 text-left ${tab === key ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200 hover:border-blue-300"}`}
            type="button"
            onClick={() => setTab(key)}
          >
            <span className="block font-mono text-2xl tabular-nums text-slate-900">
              {records.filter((r) => key === "All" || r.status === key).length}
            </span>
            <span className="text-xs text-slate-500">{label}</span>
          </button>
        ))}
      </div>

      <section className="rounded-lg border border-slate-300 bg-white">
        <div className="border-b p-3">
          <input
            aria-label="Search OB records"
            className="h-9 w-full max-w-sm rounded-md border border-slate-300 px-3 text-sm focus:outline-cyan-600"
            placeholder="Search name, destination, purpose"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                {[
                  "Ref",
                  "Employee",
                  "Destination",
                  "Date",
                  "Out",
                  "Back",
                  "Duration",
                  "Status",
                  "Proof",
                ].map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className="cursor-pointer hover:bg-blue-50 focus-visible:bg-blue-50"
                  tabIndex={0}
                  onClick={() => setProof(r)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget)
                      setProof(r);
                  }}
                >
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                    OB-{String(r.id).padStart(4, "0")}
                  </td>
                  <td className="px-3 font-medium text-slate-900">
                    {r.employee_name}
                  </td>
                  <td className="max-w-[260px] px-3">
                    <p className="truncate">{r.destination}</p>
                    <p className="truncate text-xs text-slate-500">
                      {r.purpose}
                    </p>
                  </td>
                  <td className="px-3">{longDate(r.ob_date)}</td>
                  <td className="px-3 font-mono text-xs">
                    {time(r.created_at)}
                  </td>
                  <td className="px-3 font-mono text-xs">{time(r.done_at)}</td>
                  <td className="px-3 font-mono text-xs">
                    {duration(r.created_at, r.done_at)}
                  </td>
                  <td className="px-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium ${r.status === "Done" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {r.status === "Done" ? "Done" : "On OB"}
                    </span>
                  </td>
                  <td className="px-3">
                    {r.status === "Done" ? (
                      <Button size="sm" variant="outline">
                        View
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkDone(r);
                        }}
                      >
                        Mark done
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td
                    className="px-3 py-10 text-center text-slate-500"
                    colSpan={9}
                  >
                    No OB records here. Use New OB to file one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog open={!!proof} onOpenChange={(o) => !o && setProof(null)}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto bg-white">
          {proof && (
            <>
              <DialogHeader>
                <DialogTitle>{proof.employee_name}</DialogTitle>
                <DialogDescription>
                  OB-{String(proof.id).padStart(4, "0")}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Destination", proof.destination],
                  ["Purpose", proof.purpose],
                  ["Date", longDate(proof.ob_date)],
                  ["Status", proof.status === "Done" ? "Done" : "On OB"],
                  ["Out", time(proof.created_at)],
                  ["Back", time(proof.done_at)],
                  ["Duration", duration(proof.created_at, proof.done_at)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className="break-words font-medium text-slate-900">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              {proof.status === "Done" ? (
                <img
                  alt="OB screenshot"
                  className="w-full rounded-lg border"
                  src={`${base}/${proof.id}/proof`}
                />
              ) : (
                <Button
                  onClick={() => {
                    setProof(null);
                    onMarkDone(proof);
                  }}
                >
                  Mark done
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Pagbalik galing OB: upload ng screenshot, saka magiging Done.
export function MarkDoneDialog({
  record,
  base,
  onClose,
  onDone,
}: {
  record: ObRecord | null;
  base: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => setFile(null), [record?.id]);

  useEffect(() => {
    const url = file ? URL.createObjectURL(file) : "";
    setPreview(url);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  const submit = async () => {
    if (!record || !file) return;
    setSending(true);
    try {
      const body = new FormData();
      body.append("proof", file);
      await api(`${base}/${record.id}/done`, { method: "POST", body });
      toast.success("OB marked done.");
      onDone();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={!!record} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto bg-white">
        <DialogHeader>
          <DialogTitle>Mark OB as done</DialogTitle>
          <DialogDescription>
            Upload your screenshot. The street and location must be visible.
          </DialogDescription>
        </DialogHeader>
        <input
          accept="image/png,image/jpeg,image/webp"
          aria-label="Screenshot"
          className="w-full rounded-lg border p-2 text-sm"
          type="file"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {preview && (
          <img
            alt="Screenshot preview"
            className="w-full rounded-lg"
            src={preview}
          />
        )}
        <Button disabled={!file || sending} onClick={submit}>
          {sending ? "Uploading..." : "Upload and mark done"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
