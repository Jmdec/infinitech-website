"use client";

// app/admin/cashVoucher/page.tsx
//
// One page for everything: create form + live preview + list of saved
// vouchers. View and Edit open as modals (no /view/[id] or /edit/[id] pages).
//
// Every fetch goes under /api/cash, which middleware.ts already maps to the
// "cash_voucher" directory. Routes this page expects (Next proxy -> Laravel):
//
//   GET    /api/cash/latest-voucher-no
//   POST   /api/cash                       create (multipart)
//   GET    /api/cash?page&per_page&search  list  -> { data, current_page, ... }
//   GET    /api/cash/:id                   one voucher
//   POST   /api/cash/:id  (_method=PUT)    edit (multipart)
//   PUT    /api/cash/:id                   cancel  { status: "cancelled" }
//   POST   /api/cash/:id/delete-otp        send delete OTP { voucher_no }
//   DELETE /api/cash/:id                   delete after OTP { otp }
//   GET    /api/cash/proxy-image?url=      signature images (avoids CORS)

import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import domtoimage from "dom-to-image";
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Edit,
  Eye,
  FileText,
  Loader2,
  PenLine,
  Save,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
// import { OTPDialog } from "@/components/ui/otp-dialog";
import AutocompleteInput from "@/components/autocomplete-input";
import { useToast } from "@/hooks/use-toast";

/* ============================================================================
 * CONFIG + TYPES
 * ========================================================================== */

const API = "/api/cash";
const LARAVEL_API_URL = process.env.NEXT_PUBLIC_API_URL;
// const ADMIN_EMAIL = "decastrojustin321@gmail.com";

const DEFAULT_RECEIVED = {
  name: "MARIA KRISSA CHAREZ R. BONGON",
  signatureUrl: "/signatures/MARIA-KRISSA-CHAREZ.png",
};
const DEFAULT_APPROVED = {
  name: "ANGELLE S. SARMIENTO",
  signatureUrl: "/signatures/ANGELLE.png",
};

interface VoucherRow {
  id: string;
  paid_to: string;
  voucher_no: string;
  date: string;
  total_amount: number;
  status: string;
}

interface VoucherDetail extends VoucherRow {
  purpose?: string | null;
  note?: string | null;
  project_details?: string | null;
  owner_client?: string | null;
  received_by_name: string;
  received_by_signature_url: string | null;
  received_by_date: string | null;
  approved_by_name: string;
  approved_by_signature_url: string | null;
  approved_by_date: string | null;
}

interface Paginated {
  data: VoucherRow[];
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
  from: number;
  to: number;
}

// Everything the printed voucher needs, already resolved (image URLs ready).
interface PaperData {
  paidTo: string;
  voucherNo: string;
  date: string;
  purpose: string;
  note: string;
  amount: number;
  projectDetails: string;
  ownerClient: string;
  receivedName: string;
  receivedSig: string;
  receivedDate: string;
  approvedName: string;
  approvedSig: string;
  approvedDate: string;
}

interface SignerState {
  name: string;
  signature: File | null;
  signatureUrl: string;
  date: string;
}

type SortKey = "voucher_no" | "date" | "paid_to" | "total_amount";

/* ============================================================================
 * STYLES (same palette as the admin Reimbursement page)
 * ========================================================================== */

const fieldClass =
  "rounded-lg border-gray-200 bg-white focus-visible:ring-blue-500";
const labelClass =
  "text-xs font-semibold uppercase tracking-wide text-gray-500";
const sectionClass =
  "space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4";
const sectionTitleClass =
  "flex items-center gap-2 text-sm font-bold text-slate-900";
const sectionIconClass = "rounded-lg bg-blue-50 p-1.5 text-blue-600";
const cardClass =
  "w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm";
const cardHeaderClass = "border-b border-gray-200 bg-white px-4 py-3";

/* ============================================================================
 * HELPERS
 * ========================================================================== */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// "September 3, 2026". Fixed format so server and client render the same.
function longDate(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime()) || d.getTime() === 0) return "";
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

function toInputDate(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime()) || d.getTime() === 0) return "";
  return d.toISOString().split("T")[0];
}

function money(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function peso(n: number): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(Number(n) || 0);
}

// Saved signatures live on Laravel. Load them through our proxy so the
// image export (canvas) is not blocked by CORS.
function savedSignatureSrc(path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) {
    return `${API}/proxy-image?url=${encodeURIComponent(path)}`;
  }
  if (path.startsWith("/signatures/") && LARAVEL_API_URL) {
    let base = LARAVEL_API_URL.replace(/\/+$/, "");
    if (base.endsWith("/api")) base = base.slice(0, -4);
    return `${API}/proxy-image?url=${encodeURIComponent(base + path)}`;
  }
  return "";
}

function detailToPaper(v: VoucherDetail): PaperData {
  return {
    paidTo: v.paid_to,
    voucherNo: v.voucher_no,
    date: v.date,
    purpose: v.purpose ?? "",
    note: v.note ?? "",
    amount: Number(v.total_amount) || 0,
    projectDetails: v.project_details ?? "",
    ownerClient: v.owner_client ?? "",
    receivedName: v.received_by_name,
    receivedSig: savedSignatureSrc(v.received_by_signature_url),
    receivedDate: v.received_by_date ?? "",
    approvedName: v.approved_by_name,
    approvedSig: savedSignatureSrc(v.approved_by_signature_url),
    approvedDate: v.approved_by_date ?? "",
  };
}

async function urlToFile(url: string, filename: string): Promise<File> {
  const response = await fetch(url);
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || "image/png" });
}

async function readError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (data?.message) return data.message;
    if (data?.errors) return JSON.stringify(data.errors);
    return JSON.stringify(data);
  } catch {
    return `Request failed (${response.status})`;
  }
}

async function exportNode(node: HTMLElement, filename: string) {
  const images = Array.from(node.querySelectorAll("img"));
  await Promise.all(
    images.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.onload = img.onerror = () => resolve();
          }),
    ),
  );

  const originalWidth = node.style.width;
  const originalMaxWidth = node.style.maxWidth;
  node.style.width = "1800px";
  node.style.maxWidth = "1800px";
  try {
    const dataUrl = await (domtoimage as any).toPng(node, {
      bgcolor: "#ffffff",
      width: 1800,
      height: node.offsetHeight,
      style: { backgroundColor: "#ffffff", boxSizing: "border-box" },
    });
    const link = document.createElement("a");
    link.download = `${filename || "untitled"}.png`;
    link.href = dataUrl;
    link.click();
  } finally {
    node.style.width = originalWidth;
    node.style.maxWidth = originalMaxWidth;
  }
}

/* ============================================================================
 * PRINTED VOUCHER (black and white, unchanged design)
 * Used by the live preview and by the View modal.
 * ========================================================================== */

const VoucherPaper = forwardRef<HTMLDivElement, { data: PaperData }>(
  ({ data }, ref) => (
    <div
      ref={ref}
      className="bg-white p-6 border-2 border-gray-300 text-black w-full text-lg"
      style={{
        fontFamily: "Arial, sans-serif",
        minWidth: "800px",
        fontSize: "14px",
      }}
    >
      <div className="flex items-start justify-between mb-6">
        <div className="flex-shrink-0">
          <img
            src="/logo.png"
            alt="Company Logo"
            className="max-h-[180px] max-w-[320px]"
            crossOrigin="anonymous"
          />
        </div>
        <div className="text-center flex-grow">
          <h2 className="text-5xl font-bold underline mr-60">CASH VOUCHER</h2>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 mb-4">
        <div className="flex items-center mt-8">
          <span className="font-semibold text-xl">Paid to:</span>
          <span className="ml-2 border-b border-black flex-grow min-h-[1.5rem] flex items-end max-w-[400px]">
            <span className="pb-1 text-xl mt-1">{data.paidTo}</span>
          </span>
        </div>
        <div className="flex flex-col items-end space-y-1 mt-4 sm:mt-0">
          <div className="flex items-center w-full justify-end">
            <div className="flex items-center">
              <span className="font-semibold text-xl">Voucher No</span>
              <span className="font-semibold ml-1 text-xl">:</span>
            </div>
            <span className="border-b border-black inline-flex items-end min-w-[185px] text-right min-h-[1.5rem] ml-2">
              <span className="pb-1 text-xl mt-2">{data.voucherNo}</span>
            </span>
          </div>
          <div className="flex items-center w-full justify-end">
            <div className="flex items-center">
              <span
                className="font-semibold text-xl"
                style={{ width: "108px", textAlign: "left" }}
              >
                Date
              </span>
              <span className="font-semibold ml-1 text-xl">:</span>
            </div>
            <span className="border-b border-black inline-flex items-end min-w-[185px] text-right min-h-[1.5rem] ml-2">
              <span className="pb-1 text-xl">{longDate(data.date)}</span>
            </span>
          </div>
        </div>
      </div>

      <div
        className="border-2 border-black mb-6"
        style={{
          height: "550px",
          display: "grid",
          gridTemplateRows: "auto 1fr",
        }}
      >
        <div className="grid grid-cols-[8fr_4fr] border-b border-black bg-gray-100 h-[50px]">
          <div className="py-2 px-2 font-semibold text-center border-r border-black flex items-center justify-center text-xl">
            PARTICULARS
          </div>
          <div className="py-2 px-2 font-semibold text-center flex items-center justify-center text-xl">
            AMOUNT
          </div>
        </div>

        <div
          className="grid grid-cols-[8fr_4fr]"
          style={{ overflow: "hidden" }}
        >
          <div
            className="border-r border-black p-4"
            style={{ overflow: "hidden" }}
          >
            <div
              style={{
                height: "200px",
                marginBottom: "20px",
                overflow: "hidden",
              }}
            >
              <div className="flex items-start">
                <span className="font-bold text-xl mr-2">PURPOSE</span>
                <span className="font-bold mr-2 text-xl">:</span>
                <div
                  className="flex-1 whitespace-pre-wrap break-words text-xl"
                  style={{ overflow: "hidden", maxHeight: "180px" }}
                >
                  {data.purpose}
                </div>
              </div>
            </div>

            <div
              style={{
                height: "150px",
                marginBottom: "20px",
                overflow: "hidden",
              }}
            >
              <div className="flex items-start">
                <span className="font-bold text-xl mr-2">NOTE</span>
                <span className="font-bold text-xl ml-10 mr-2">:</span>
                <div
                  className="flex-1 whitespace-pre-wrap break-words text-xl"
                  style={{ overflow: "hidden", maxHeight: "130px" }}
                >
                  {data.note}
                </div>
              </div>
            </div>

            <div className="flex items-end justify-end w-full">
              <span className="font-bold text-xl mt-14">TOTAL:</span>
            </div>
          </div>

          <div className="px-2 py-2 flex flex-col">
            <div style={{ flex: 1 }}></div>
            <div className="flex justify-end font-semibold pt-2 text-xl w-full">
              <span>₱{money(data.amount)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-2 border-black mb-6 p-4">
        <div className="flex items-center mb-2 whitespace-nowrap overflow-hidden">
          <span
            className="font-bold text-xl mr-2"
            style={{ width: "180px", flexShrink: 0 }}
          >
            PROJECT DETAILS
          </span>
          <span className="font-bold text-xl mr-2">:</span>
          <div
            className="border-b border-black text-xl truncate self-end"
            style={{ width: "400px", whiteSpace: "nowrap" }}
          >
            {data.projectDetails}
          </div>
        </div>
        <div className="flex items-center mb-2">
          <span
            className="font-bold text-xl"
            style={{ width: "188px", flexShrink: 0 }}
          >
            OWNER/CLIENT
          </span>
          <span className="font-semibold mr-2 text-xl">:</span>
          <div
            className="border-b border-black text-xl self-end"
            style={{ width: "400px" }}
          >
            {data.ownerClient}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-8">
        <div>
          <div className="font-semibold mb-4 text-xl">Received From</div>
          <div className="flex gap-4">
            <div style={{ width: "350px" }}>
              <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center relative mb-2">
                {data.receivedSig && (
                  <img
                    src={data.receivedSig}
                    alt="Signature"
                    className="max-h-20 max-w-[160px] object-contain absolute bottom-2"
                    crossOrigin="anonymous"
                  />
                )}
                <span className="pb-1 text-xl">{data.receivedName}</span>
              </div>
              <div className="text-base text-center font-medium">
                PRINTED NAME AND SIGNATURE
              </div>
            </div>
            <div style={{ width: "180px" }}>
              <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center mb-2">
                <span className="pb-1 text-xl">
                  {longDate(data.receivedDate)}
                </span>
              </div>
              <div className="text-base text-center font-medium">DATE</div>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <div>
            <div className="font-semibold mb-4 text-xl">Approved By</div>
            <div className="flex gap-4">
              <div style={{ width: "350px" }}>
                <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center relative mb-2">
                  {data.approvedSig && (
                    <img
                      src={data.approvedSig}
                      alt="Signature"
                      className="max-h-20 max-w-[160px] object-contain absolute bottom-2"
                      crossOrigin="anonymous"
                    />
                  )}
                  <span className="pb-1 text-xl">{data.approvedName}</span>
                </div>
                <div className="text-base text-center font-medium">
                  PRINTED NAME AND SIGNATURE
                </div>
              </div>
              <div style={{ width: "180px" }}>
                <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center mb-2">
                  <span className="pb-1 text-xl">
                    {longDate(data.approvedDate)}
                  </span>
                </div>
                <div className="text-base text-center font-medium">DATE</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  ),
);
VoucherPaper.displayName = "VoucherPaper";

/* ============================================================================
 * EDIT FORM (rendered inside the Edit modal)
 * ========================================================================== */

function SignatureField({
  label,
  currentSrc,
  cleared,
  file,
  onFile,
  onClear,
}: {
  label: string;
  currentSrc: string;
  cleared: boolean;
  file: File | null;
  onFile: (f: File | null) => void;
  onClear: () => void;
}) {
  const showCurrent = !!currentSrc && !cleared && !file;
  return (
    <div className="space-y-1.5 md:col-span-2">
      <Label className={labelClass}>{label}</Label>
      <Input
        className={fieldClass}
        type="file"
        accept="image/*"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      {file && (
        <p className="text-xs text-gray-500">New signature: {file.name}</p>
      )}
      {showCurrent && (
        <div className="mt-2 flex items-center gap-3">
          <img
            src={currentSrc}
            alt="Current signature"
            className="h-12 rounded border border-gray-200 bg-white p-1"
            crossOrigin="anonymous"
          />
          <Button type="button" variant="outline" size="sm" onClick={onClear}>
            Clear signature
          </Button>
        </div>
      )}
    </div>
  );
}

function EditVoucherForm({
  id,
  onSaved,
  onCancel,
}: {
  id: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<VoucherDetail | null>(null);
  const [f, setF] = useState({
    paid_to: "",
    voucher_no: "",
    date: "",
    total_amount: "",
    purpose: "",
    note: "",
    project_details: "",
    owner_client: "",
    status: "active",
    received_by_name: "",
    received_by_date: "",
    approved_by_name: "",
    approved_by_date: "",
  });
  const [receivedFile, setReceivedFile] = useState<File | null>(null);
  const [approvedFile, setApprovedFile] = useState<File | null>(null);
  const [receivedCleared, setReceivedCleared] = useState(false);
  const [approvedCleared, setApprovedCleared] = useState(false);

  const set = (key: keyof typeof f, value: string) =>
    setF((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        const res = await fetch(`${API}/${id}`, { cache: "no-store" });
        if (!res.ok) throw new Error(await readError(res));
        const data: VoucherDetail = await res.json();
        if (!alive) return;
        setDetail(data);
        setF({
          paid_to: data.paid_to || "",
          voucher_no: data.voucher_no || "",
          date: toInputDate(data.date),
          total_amount: String(data.total_amount ?? ""),
          purpose: data.purpose || "",
          note: data.note || "",
          project_details: data.project_details || "",
          owner_client: data.owner_client || "",
          status: data.status || "active",
          received_by_name: data.received_by_name || "",
          received_by_date: toInputDate(data.received_by_date),
          approved_by_name: data.approved_by_name || "",
          approved_by_date: toInputDate(data.approved_by_date),
        });
      } catch (e: any) {
        if (alive) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = new FormData();
      payload.append("paidTo", f.paid_to);
      payload.append("voucherNo", f.voucher_no);
      payload.append("date", f.date);
      payload.append("purpose", f.purpose);
      payload.append("note", f.note);
      payload.append("projectDetails", f.project_details);
      payload.append("ownerClient", f.owner_client);
      payload.append("status", f.status);
      payload.append(
        "particular_amount",
        (Number.parseFloat(f.total_amount) || 0).toString(),
      );

      payload.append("receivedBy[name]", f.received_by_name);
      payload.append("receivedBy[date]", f.received_by_date);
      payload.append("approvedBy[name]", f.approved_by_name);
      payload.append("approvedBy[date]", f.approved_by_date);
      if (receivedFile) payload.append("receivedBy[signature]", receivedFile);
      if (approvedFile) payload.append("approvedBy[signature]", approvedFile);
      if (receivedCleared) payload.append("received_by_signature_cleared", "1");
      if (approvedCleared) payload.append("approved_by_signature_cleared", "1");
      payload.append("_method", "PUT");

      const res = await fetch(`${API}/${id}`, {
        method: "POST",
        body: payload,
      });
      if (!res.ok) throw new Error(await readError(res));

      toast({ title: "Success", description: "Cash voucher updated." });
      onSaved();
    } catch (err: any) {
      setError(err.message);
      toast({
        title: "Error",
        description: `Failed to update cash voucher: ${err.message}`,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="py-10 text-center text-sm text-gray-500">
        Loading cash voucher...
      </p>
    );
  }
  if (!detail) {
    return (
      <p className="py-10 text-center text-sm text-red-500">
        {error || "Cash voucher not found."}
      </p>
    );
  }

  const statuses = Array.from(new Set(["active", "cancelled", f.status]));

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className={sectionClass}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label className={labelClass}>Voucher No</Label>
            <Input
              className={`${fieldClass} !bg-gray-100 font-semibold`}
              value={f.voucher_no}
              readOnly
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Date</Label>
            <Input
              className={fieldClass}
              type="date"
              value={f.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Amount</Label>
            <Input
              className={`${fieldClass} font-semibold`}
              type="number"
              step="0.01"
              value={f.total_amount}
              onChange={(e) => set("total_amount", e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className={labelClass}>Paid To</Label>
            <AutocompleteInput
              value={f.paid_to}
              onChange={(val) => set("paid_to", val)}
              type="paid_to"
              voucher="cash"
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Status</Label>
            <select
              value={f.status}
              onChange={(e) => set("status", e.target.value)}
              className="flex h-10 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {statuses.map((s) => (
                <option key={s} value={s} className="capitalize">
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Owner/Client</Label>
            <AutocompleteInput
              value={f.owner_client}
              onChange={(val) => set("owner_client", val)}
              type="owner_client"
              voucher="cash"
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Project Details</Label>
            <Input
              className={fieldClass}
              value={f.project_details}
              onChange={(e) => set("project_details", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Purpose</Label>
            <Textarea
              className={fieldClass}
              rows={3}
              value={f.purpose}
              onChange={(e) => set("purpose", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className={labelClass}>Note</Label>
            <Textarea
              className={fieldClass}
              rows={3}
              value={f.note}
              onChange={(e) => set("note", e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={sectionClass}>
          <h4 className={sectionTitleClass}>
            <span className={sectionIconClass}>
              <PenLine className="h-3.5 w-3.5" />
            </span>
            Received From
          </h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label className={labelClass}>Printed Name</Label>
              <Input
                className={fieldClass}
                value={f.received_by_name}
                onChange={(e) => set("received_by_name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className={labelClass}>Date</Label>
              <Input
                className={fieldClass}
                type="date"
                value={f.received_by_date}
                onChange={(e) => set("received_by_date", e.target.value)}
              />
            </div>
            <SignatureField
              label="Signature"
              currentSrc={savedSignatureSrc(detail.received_by_signature_url)}
              cleared={receivedCleared}
              file={receivedFile}
              onFile={(file) => {
                setReceivedFile(file);
                if (file) setReceivedCleared(false);
              }}
              onClear={() => setReceivedCleared(true)}
            />
          </div>
        </div>

        <div className={sectionClass}>
          <h4 className={sectionTitleClass}>
            <span className={sectionIconClass}>
              <PenLine className="h-3.5 w-3.5" />
            </span>
            Approved By
          </h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label className={labelClass}>Printed Name</Label>
              <Input
                className={fieldClass}
                value={f.approved_by_name}
                onChange={(e) => set("approved_by_name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className={labelClass}>Date</Label>
              <Input
                className={fieldClass}
                type="date"
                value={f.approved_by_date}
                onChange={(e) => set("approved_by_date", e.target.value)}
              />
            </div>
            <SignatureField
              label="Signature"
              currentSrc={savedSignatureSrc(detail.approved_by_signature_url)}
              cleared={approvedCleared}
              file={approvedFile}
              onFile={(file) => {
                setApprovedFile(file);
                if (file) setApprovedCleared(false);
              }}
              onClear={() => setApprovedCleared(true)}
            />
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="rounded-xl border-gray-200 text-slate-700 hover:bg-gray-50"
          onClick={onCancel}
        >
          Close
        </Button>
        <Button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-blue-600 px-10 text-white hover:bg-blue-700"
        >
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

/* ============================================================================
 * PAGE
 * ========================================================================== */

function statusVariant(status: string) {
  if (status === "active") return "default" as const;
  if (status === "cancelled") return "destructive" as const;
  return "secondary" as const;
}

function SortHead({
  label,
  k,
  sortKey,
  onSort,
  align = "left",
}: {
  label: string;
  k: SortKey;
  sortKey: SortKey | null;
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(k)}
      className={`inline-flex items-center gap-1 font-semibold ${
        sortKey === k ? "text-blue-600" : "text-gray-700"
      } ${align === "right" ? "w-full justify-end" : ""}`}
    >
      {label}
      <ArrowUpDown className="h-3.5 w-3.5" />
    </button>
  );
}

export default function CashVoucherPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"create" | "saved">("create");

  /* ---------------------------- create form ---------------------------- */
  const currentYear = new Date().getFullYear().toString().slice(-2);
  const [isFormCollapsed, setIsFormCollapsed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    paidTo: "",
    voucherNo: `CSH-${currentYear}-000001`,
    date: "",
    projectDetails: "",
    ownerClient: "",
    purpose: "",
    note: "",
  });
  const [amount, setAmount] = useState("");
  const [receivedBy, setReceivedBy] = useState<SignerState>({
    name: DEFAULT_RECEIVED.name,
    signature: null,
    signatureUrl: DEFAULT_RECEIVED.signatureUrl,
    date: "",
  });
  const [approvedBy, setApprovedBy] = useState<SignerState>({
    name: DEFAULT_APPROVED.name,
    signature: null,
    signatureUrl: DEFAULT_APPROVED.signatureUrl,
    date: "",
  });
  const previewRef = useRef<HTMLDivElement>(null);

  const total = Number.parseFloat(amount) || 0;

  const loadNextVoucherNo = async () => {
    try {
      const res = await fetch(`${API}/latest-voucher-no`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setFormData((prev) => ({ ...prev, voucherNo: data.latest_voucher_no }));
    } catch (e: any) {
      toast({
        title: "Error",
        description: `Failed to load voucher number: ${e.message}`,
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    loadNextVoucherNo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSigner = (
    type: "received" | "approved",
    patch: Partial<SignerState>,
  ) => {
    if (type === "received") setReceivedBy((p) => ({ ...p, ...patch }));
    else setApprovedBy((p) => ({ ...p, ...patch }));
  };

  const handleSignatureUpload = (file: File, type: "received" | "approved") => {
    setSigner(type, {
      signature: file,
      signatureUrl: URL.createObjectURL(file),
    });
  };

  const removeSignature = (type: "received" | "approved") => {
    const current = type === "received" ? receivedBy : approvedBy;
    if (current.signatureUrl.startsWith("blob:")) {
      URL.revokeObjectURL(current.signatureUrl);
    }
    setSigner(type, { signature: null, signatureUrl: "" });
  };

  const exportLivePreview = async () => {
    if (!previewRef.current) return;
    try {
      setIsSaving(true);
      await exportNode(previewRef.current, formData.voucherNo);
    } catch (e) {
      console.error("Export failed:", e);
      toast({
        title: "Export failed",
        description: "Failed to export voucher image. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async () => {
    setIsSaving(true);
    try {
      const payload = new FormData();
      payload.append("paidTo", formData.paidTo);
      payload.append("voucherNo", formData.voucherNo);
      payload.append("date", formData.date);
      payload.append("projectDetails", formData.projectDetails);
      payload.append("ownerClient", formData.ownerClient);
      payload.append("purpose", formData.purpose);
      payload.append("note", formData.note);
      payload.append("particular[amount]", total.toString());

      payload.append("receivedBy[name]", receivedBy.name);
      payload.append(
        "receivedBy[signature]",
        receivedBy.signature ??
          (await urlToFile(
            receivedBy.signatureUrl || DEFAULT_RECEIVED.signatureUrl,
            "received-by-signature.png",
          )),
      );
      payload.append("receivedBy[date]", receivedBy.date);

      payload.append("approvedBy[name]", approvedBy.name);
      payload.append(
        "approvedBy[signature]",
        approvedBy.signature ??
          (await urlToFile(
            approvedBy.signatureUrl || DEFAULT_APPROVED.signatureUrl,
            "approved-by-signature.png",
          )),
      );
      payload.append("approvedBy[date]", approvedBy.date);

      const res = await fetch(API, { method: "POST", body: payload });
      if (!res.ok) throw new Error(await readError(res));
      await res.json();

      toast({ title: "Success", description: "Voucher saved successfully!" });

      if (receivedBy.signatureUrl.startsWith("blob:")) {
        URL.revokeObjectURL(receivedBy.signatureUrl);
      }
      if (approvedBy.signatureUrl.startsWith("blob:")) {
        URL.revokeObjectURL(approvedBy.signatureUrl);
      }

      setFormData((prev) => ({
        ...prev,
        paidTo: "",
        date: "",
        projectDetails: "",
        ownerClient: "",
        purpose: "",
        note: "",
      }));
      setAmount("");
      setReceivedBy({
        name: DEFAULT_RECEIVED.name,
        signature: null,
        signatureUrl: DEFAULT_RECEIVED.signatureUrl,
        date: "",
      });
      setApprovedBy({
        name: DEFAULT_APPROVED.name,
        signature: null,
        signatureUrl: DEFAULT_APPROVED.signatureUrl,
        date: "",
      });

      await loadNextVoucherNo();
      setPage(1);
      setSearch("");
      reload();
    } catch (e: any) {
      toast({
        title: "Error",
        description: `Failed to save voucher: ${e.message}`,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderSigner = (
    title: string,
    type: "received" | "approved",
    person: SignerState,
  ) => (
    <div className={sectionClass}>
      <h4 className={sectionTitleClass}>
        <span className={sectionIconClass}>
          <PenLine className="h-3.5 w-3.5" />
        </span>
        {title}
      </h4>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
        <div className="space-y-1.5">
          <Label className={labelClass}>Printed Name</Label>
          <Input
            className={fieldClass}
            placeholder="Enter printed name"
            value={person.name}
            onChange={(e) => setSigner(type, { name: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label className={labelClass}>Date</Label>
          <Input
            className={fieldClass}
            type="date"
            value={person.date}
            onChange={(e) => setSigner(type, { date: e.target.value })}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className={labelClass}>Signature</Label>
        {person.signatureUrl ? (
          <div className="relative flex h-24 items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-white p-2">
            <img
              src={person.signatureUrl}
              alt="Signature"
              className="max-h-20"
              crossOrigin="anonymous"
            />
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="absolute right-1 top-1 h-7 w-7 p-0"
              onClick={() => removeSignature(type)}
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        ) : (
          <Label
            htmlFor={`${type}Signature`}
            className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-gray-300 bg-white text-sm text-gray-500 hover:border-blue-500 hover:bg-blue-50"
          >
            <Upload className="h-6 w-6 text-blue-600" />
            Click to upload signature
            <Input
              id={`${type}Signature`}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSignatureUpload(file, type);
              }}
            />
          </Label>
        )}
      </div>
    </div>
  );

  /* ------------------------------- list -------------------------------- */
  const [rows, setRows] = useState<VoucherRow[]>([]);
  const [pagination, setPagination] = useState<Omit<Paginated, "data"> | null>(
    null,
  );
  const [listLoading, setListLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const reload = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    if (tab !== "saved") return;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          setListLoading(true);
          const res = await fetch(
            `${API}?page=${page}&per_page=10&search=${encodeURIComponent(search.trim())}`,
            { signal: controller.signal, cache: "no-store" },
          );
          if (!res.ok) throw new Error(await readError(res));
          const data: Paginated = await res.json();
          if (!Array.isArray(data.data)) throw new Error("Invalid data format");
          setRows(data.data);
          setPagination({
            current_page: data.current_page,
            per_page: data.per_page,
            total: data.total,
            last_page: data.last_page,
            from: data.from,
            to: data.to,
          });
        } catch (e: any) {
          if (e?.name === "AbortError") return;
          toast({
            title: "Error",
            description: `Failed to load vouchers: ${e.message}`,
            variant: "destructive",
          });
        } finally {
          if (!controller.signal.aborted) setListLoading(false);
        }
      },
      search ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, page, search, refreshKey]);

  const onSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir("asc");
    }
  };

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sortKey === "total_amount") {
        return (Number(a.total_amount) - Number(b.total_amount)) * dir;
      }
      return String(a[sortKey]).localeCompare(String(b[sortKey])) * dir;
    });
  }, [rows, sortKey, sortDir]);

  const lastPage = pagination?.last_page || 1;
  const pageNumbers = useMemo(() => {
    const count = Math.min(5, lastPage);
    let start = 1;
    if (lastPage > 5) {
      if (page <= 3) start = 1;
      else if (page >= lastPage - 2) start = lastPage - 4;
      else start = page - 2;
    }
    return Array.from({ length: count }, (_, i) => start + i);
  }, [page, lastPage]);

  /* ------------------------------ modals ------------------------------- */
  const [viewId, setViewId] = useState<string | null>(null);
  const [viewData, setViewData] = useState<VoucherDetail | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<VoucherRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VoucherRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewId) {
      setViewData(null);
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${API}/${viewId}`, { cache: "no-store" });
        if (!res.ok) throw new Error(await readError(res));
        const data: VoucherDetail = await res.json();
        if (alive) setViewData(data);
      } catch (e: any) {
        if (alive) {
          setViewId(null);
          toast({
            title: "Error",
            description: `Failed to load voucher: ${e.message}`,
            variant: "destructive",
          });
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewId]);

  const exportViewed = async () => {
    if (!viewRef.current || !viewData) return;
    try {
      setIsExporting(true);
      await exportNode(viewRef.current, viewData.voucher_no);
      toast({ title: "Success", description: "Voucher exported." });
    } catch (e: any) {
      toast({
        title: "Export failed",
        description: e.message || "Unable to export voucher.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      const res = await fetch(`${API}/${cancelTarget.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      if (!res.ok) throw new Error(await readError(res));
      toast({
        title: "Success",
        description: `Voucher ${cancelTarget.voucher_no} cancelled.`,
      });
      reload();
    } catch (e: any) {
      toast({
        title: "Error",
        description: `Failed to cancel voucher: ${e.message}`,
        variant: "destructive",
      });
    } finally {
      setCancelTarget(null);
    }
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`${API}/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(await readError(res));
      toast({
        title: "Success",
        description: `Cash voucher ${deleteTarget.voucher_no} deleted permanently.`,
      });
      reload();
    } catch (e: any) {
      toast({
        title: "Error",
        description: `Failed to delete voucher: ${e.message}`,
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const rowActions = (row: VoucherRow): ReactNode => (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        className="h-8 w-8 p-0"
        title="View"
        onClick={() => setViewId(row.id)}
      >
        <Eye className="h-4 w-4 text-blue-600" />
        <span className="sr-only">View</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8 w-8 p-0"
        title="Edit"
        onClick={() => setEditId(row.id)}
      >
        <Edit className="h-4 w-4 text-green-600" />
        <span className="sr-only">Edit</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8 w-8 p-0"
        title="Cancel"
        disabled={row.status === "cancelled"}
        onClick={() => setCancelTarget(row)}
      >
        <Ban className="h-4 w-4 text-orange-600" />
        <span className="sr-only">Cancel</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8 w-8 p-0"
        title="Delete"
        onClick={() => setDeleteTarget(row)}
      >
        <Trash2 className="h-4 w-4 text-red-600" />
        <span className="sr-only">Delete</span>
      </Button>
    </div>
  );

  /* ------------------------------ render ------------------------------- */
  const livePaper: PaperData = {
    paidTo: formData.paidTo,
    voucherNo: formData.voucherNo,
    date: formData.date,
    purpose: formData.purpose,
    note: formData.note,
    amount: total,
    projectDetails: formData.projectDetails,
    ownerClient: formData.ownerClient,
    receivedName: receivedBy.name,
    receivedSig: receivedBy.signatureUrl,
    receivedDate: receivedBy.date,
    approvedName: approvedBy.name,
    approvedSig: approvedBy.signatureUrl,
    approvedDate: approvedBy.date,
  };

  return (
    <div className="flex w-full flex-col gap-4 text-slate-900">
      {/* Banner */}
      <div className="flex flex-col gap-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className="rounded-xl bg-white/20 p-3">
            <Wallet className="h-6 w-6 text-white" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Cash Voucher</h1>
            <p className="mt-1 text-sm text-white/80">
              Create, view and manage cash vouchers in one place.
            </p>
          </div>
        </div>
        <div className="rounded-xl bg-white/15 px-5 py-3 backdrop-blur-sm">
          <p className="text-[11px] uppercase tracking-widest text-white/70">
            {formData.voucherNo}
          </p>
          <p className="text-2xl font-bold leading-tight">₱{money(total)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {(
          [
            { key: "create", label: "Create Voucher", icon: FileText },
            { key: "saved", label: "Saved Vouchers", icon: Eye },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            type="button"
            variant={tab === key ? "default" : "outline"}
            onClick={() => setTab(key)}
            className={`rounded-xl ${
              tab === key
                ? "bg-blue-600 text-white hover:bg-blue-700"
                : "border-gray-200 bg-white text-slate-700 hover:bg-gray-50"
            }`}
          >
            <Icon className="mr-2 h-4 w-4" />
            {label}
            {key === "saved" && pagination ? ` (${pagination.total})` : ""}
          </Button>
        ))}
      </div>

      {tab === "create" && (
        <>
          {/* Create form */}
          <Card className={cardClass}>
            <CardHeader className={cardHeaderClass}>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <span className={sectionIconClass}>
                    <FileText className="h-4 w-4" />
                  </span>
                  Voucher Details
                </CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsFormCollapsed(!isFormCollapsed)}
                  className="flex items-center gap-2 text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                >
                  {isFormCollapsed ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronUp className="h-4 w-4" />
                  )}
                  {isFormCollapsed ? "Show form" : "Hide form"}
                </Button>
              </div>
            </CardHeader>
            {!isFormCollapsed && (
              <CardContent className="space-y-4 p-4">
                <div className={sectionClass}>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className={labelClass}>Paid To</Label>
                      <AutocompleteInput
                        value={formData.paidTo}
                        onChange={(val) =>
                          setFormData((p) => ({ ...p, paidTo: val }))
                        }
                        type="paid_to"
                        voucher="cash"
                        placeholder="Enter payee name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="voucherNo" className={labelClass}>
                        Voucher No
                      </Label>
                      <Input
                        id="voucherNo"
                        className={`${fieldClass} !bg-gray-100 font-semibold`}
                        value={formData.voucherNo}
                        readOnly
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="date" className={labelClass}>
                        Date
                      </Label>
                      <Input
                        id="date"
                        className={fieldClass}
                        type="date"
                        value={formData.date}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, date: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className={labelClass}>Owner/Client</Label>
                      <AutocompleteInput
                        value={formData.ownerClient}
                        onChange={(val) =>
                          setFormData((p) => ({ ...p, ownerClient: val }))
                        }
                        type="owner_client"
                        voucher="cash"
                        placeholder="Enter owner/client name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="projectDetails" className={labelClass}>
                        Project Details
                      </Label>
                      <Input
                        id="projectDetails"
                        className={fieldClass}
                        placeholder="Enter project details"
                        value={formData.projectDetails}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            projectDetails: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="amount" className={labelClass}>
                        Amount <span className="text-red-500">*</span>
                      </Label>
                      <Input
                        id="amount"
                        className={`${fieldClass} font-semibold`}
                        placeholder="0.00"
                        type="number"
                        step="0.01"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="purpose" className={labelClass}>
                        Purpose
                      </Label>
                      <Textarea
                        id="purpose"
                        className={fieldClass}
                        placeholder="Enter purpose"
                        rows={3}
                        value={formData.purpose}
                        onChange={(e) =>
                          setFormData((p) => ({
                            ...p,
                            purpose: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="note" className={labelClass}>
                        Note
                      </Label>
                      <Textarea
                        id="note"
                        className={fieldClass}
                        placeholder="Enter additional notes"
                        rows={3}
                        value={formData.note}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, note: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {renderSigner("Received From", "received", receivedBy)}
                  {renderSigner("Approved By", "approved", approvedBy)}
                </div>

                <div className="flex flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    onClick={exportLivePreview}
                    variant="outline"
                    size="lg"
                    className="rounded-xl border-gray-200 text-slate-700 hover:bg-gray-50"
                  >
                    <Download className="mr-2 h-4 w-4" /> Export as image
                  </Button>
                  <Button
                    onClick={handleSubmit}
                    size="lg"
                    disabled={isSaving}
                    className="rounded-xl bg-blue-600 px-10 text-white hover:bg-blue-700"
                  >
                    {isSaving ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" />
                    )}
                    {isSaving ? "Saving..." : "Save voucher"}
                  </Button>
                </div>
              </CardContent>
            )}
          </Card>

          {/* Live preview */}
          <Card className={cardClass}>
            <div className={`${cardHeaderClass} flex items-center gap-2`}>
              <span className={sectionIconClass}>
                <Eye className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold">Live Preview</h2>
            </div>
            <div className="overflow-x-auto p-4">
              <VoucherPaper ref={previewRef} data={livePaper} />
            </div>
          </Card>
        </>
      )}

      {tab === "saved" && (
        <Card className={cardClass}>
          <CardHeader className={cardHeaderClass}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <span className={sectionIconClass}>
                  <FileText className="h-4 w-4" />
                </span>
                Saved Vouchers
                {pagination && (
                  <span className="text-sm font-normal text-gray-500">
                    ({pagination.total})
                  </span>
                )}
              </CardTitle>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  className={`${fieldClass} pl-9 pr-9`}
                  placeholder="Search payee, voucher no..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                {search && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 p-0 text-gray-400 hover:text-gray-600"
                    onClick={() => {
                      setSearch("");
                      setPage(1);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {/* Desktop table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead className="border-b border-gray-200 bg-gray-50">
                  <tr className="text-left">
                    <th className="px-4 py-3">
                      <SortHead
                        label="Voucher No"
                        k="voucher_no"
                        sortKey={sortKey}
                        onSort={onSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortHead
                        label="Date"
                        k="date"
                        sortKey={sortKey}
                        onSort={onSort}
                      />
                    </th>
                    <th className="px-4 py-3">
                      <SortHead
                        label="Paid To"
                        k="paid_to"
                        sortKey={sortKey}
                        onSort={onSort}
                      />
                    </th>
                    <th className="px-4 py-3 text-right">
                      <SortHead
                        label="Amount"
                        k="total_amount"
                        sortKey={sortKey}
                        onSort={onSort}
                        align="right"
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Status
                    </th>
                    <th className="px-4 py-3 font-semibold text-gray-700">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-gray-100 last:border-0 hover:bg-gray-50"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        {row.voucher_no}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {longDate(row.date)}
                      </td>
                      <td className="max-w-[240px] px-4 py-3">
                        <div className="truncate" title={row.paid_to}>
                          {row.paid_to}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium">
                        {peso(row.total_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={statusVariant(row.status)}
                          className="capitalize"
                        >
                          {row.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">{rowActions(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-3 p-4 lg:hidden">
              {sortedRows.map((row) => (
                <div
                  key={row.id}
                  className="space-y-3 rounded-xl border border-gray-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold">{row.voucher_no}</div>
                      <div className="text-sm text-gray-500">
                        {longDate(row.date)}
                      </div>
                    </div>
                    <Badge
                      variant={statusVariant(row.status)}
                      className="capitalize"
                    >
                      {row.status}
                    </Badge>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-500">
                      Paid to
                    </div>
                    <div className="text-sm font-medium">{row.paid_to}</div>
                  </div>
                  <div className="flex items-center justify-between border-t border-gray-100 pt-3">
                    <div className="text-lg font-semibold">
                      {peso(row.total_amount)}
                    </div>
                    {rowActions(row)}
                  </div>
                </div>
              ))}
            </div>

            {/* Empty / loading */}
            {listLoading && sortedRows.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-500">
                Loading vouchers...
              </p>
            )}
            {!listLoading && sortedRows.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-500">
                {search
                  ? "No vouchers match your search."
                  : "No cash vouchers yet. Saved vouchers will show up here."}
              </p>
            )}

            {/* Pagination */}
            {pagination && pagination.total > 0 && (
              <div className="flex flex-col items-center justify-between gap-3 border-t border-gray-200 p-4 sm:flex-row">
                <div className="text-sm text-gray-600">
                  Showing {pagination.from} to {pagination.to} of{" "}
                  {pagination.total} results
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="mr-1 h-4 w-4" />
                    Previous
                  </Button>
                  {pageNumbers.map((n) => (
                    <Button
                      key={n}
                      variant={n === page ? "default" : "outline"}
                      size="sm"
                      className={`h-9 w-9 p-0 ${
                        n === page ? "bg-blue-600 hover:bg-blue-700" : ""
                      }`}
                      onClick={() => setPage(n)}
                    >
                      {n}
                    </Button>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3"
                    disabled={page >= lastPage}
                    onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                  >
                    Next
                    <ChevronRight className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* View modal */}
      <Dialog open={!!viewId} onOpenChange={(open) => !open && setViewId(null)}>
        <DialogContent className="max-h-[90vh] w-[95vw] max-w-[1100px] overflow-auto">
          <DialogHeader>
            <DialogTitle>
              Cash Voucher {viewData ? viewData.voucher_no : ""}
            </DialogTitle>
          </DialogHeader>
          {viewData ? (
            <>
              <div className="overflow-x-auto">
                <VoucherPaper ref={viewRef} data={detailToPaper(viewData)} />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  className="rounded-xl border-gray-200 text-slate-700 hover:bg-gray-50"
                  disabled={isExporting}
                  onClick={exportViewed}
                >
                  {isExporting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" />
                  )}
                  {isExporting ? "Exporting..." : "Export as image"}
                </Button>
              </div>
            </>
          ) : (
            <p className="py-10 text-center text-sm text-gray-500">
              Loading cash voucher...
            </p>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit modal */}
      <Dialog open={!!editId} onOpenChange={(open) => !open && setEditId(null)}>
        <DialogContent className="max-h-[90vh] w-[95vw] max-w-4xl overflow-auto">
          <DialogHeader>
            <DialogTitle>Edit Cash Voucher</DialogTitle>
          </DialogHeader>
          {editId && (
            <EditVoucherForm
              id={editId}
              onCancel={() => setEditId(null)}
              onSaved={() => {
                setEditId(null);
                reload();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Cancel confirmation */}
      <AlertDialog
        open={!!cancelTarget}
        onOpenChange={(open) => !open && setCancelTarget(null)}
      >
        <AlertDialogContent className="mx-auto w-[95vw] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 flex-shrink-0 text-orange-600" />
              Cancel voucher
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to cancel voucher{" "}
              <span className="break-all font-semibold text-gray-900">
                {cancelTarget?.voucher_no}
              </span>
              ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel className="w-full sm:w-auto">
              Keep active
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmCancel}
              className="w-full bg-orange-600 hover:bg-orange-700 sm:w-auto"
            >
              Cancel voucher
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && !isDeleting && setDeleteTarget(null)}
      >
        <AlertDialogContent className="mx-auto w-[95vw] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 flex-shrink-0 text-red-600" />
              Delete voucher
            </AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete voucher{" "}
              <span className="break-all font-semibold text-gray-900">
                {deleteTarget?.voucher_no}
              </span>
              ? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
            <AlertDialogCancel
              disabled={isDeleting}
              className="w-full sm:w-auto"
            >
              Keep voucher
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={isDeleting}
              className="w-full bg-red-600 hover:bg-red-700 sm:w-auto"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
