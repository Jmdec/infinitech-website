"use client";

// app/admin/chequeVoucher/page.tsx
//
// One page for everything: create form + live preview + list of saved
// vouchers. View and Edit open as modals.
//
// Routes this page uses (your existing Next proxies):
//
//   GET    /api/check/voucher-next-no
//   GET    /api/check/encashment-received-by-suggestions?search=
//   POST   /api/check                                  create (multipart)
//   GET    /api/cheque-vouchers?page&per_page&search   list
//   GET    /api/cheque-vouchers/:id                    one voucher
//   POST   /api/cheque-vouchers/:id  (_method=PUT)     edit (multipart)
//   PUT    /api/cheque-vouchers/:id                    cancel { status: "cancelled" }
//   POST   /api/send-delete-otp                        send delete OTP
//   POST   /api/admin/cheque/delete                    delete after OTP
//   GET    /api/proxy-image?url=                       signature images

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
import AutocompleteInput from "@/components/autocomplete-input";
import { useToast } from "@/hooks/use-toast";

/* ============================================================================
 * CONFIG + TYPES
 * ========================================================================== */

const API = "/api/check";
const LARAVEL_API_URL = process.env.NEXT_PUBLIC_API_URL;

const DEFAULT_RECEIVED = {
  name: "DHARLENE JANE SADSAD",
  signatureUrl: "/signatures/dharlene-esign.png",
};
const DEFAULT_APPROVED = {
  name: "MARIA KRISSA CHAREZ R. BONGON",
  signatureUrl: "/signatures/MARIA-KRISSA-CHAREZ.png",
};

const bankGroups = {
  banks: [
    "1st Valley Bank",
    "ACA Rural Bank",
    "Allied Bank",
    "Allied Bank (Personal)",
    "ANZ Bank",
    "Asia United Bank",
    "Bank of China",
    "Bank of Commerce",
    "Bank of Commerce (Personal)",
    "Bank of The Philippine Islands",
    "Bank of The Philippine Islands (Personal)",
    "BDO Bank",
    "BDO Bank (Personal)",
    "BDO Network Bank",
    "BPI Direct BanKo",
    "BPI Direct BanKo (Personal)",
    "BPI Family Savings Bank",
    "BPI Securities",
    "China Bank",
    "China Bank (Personal)",
    "China Banking Corporation",
    "Chinabank",
    "Citibank",
    "CTBC Bank",
    "DBP (Development Bank of the Philippines)",
    "Digio Bank",
    "East West Bank",
    "Equicom Savings Bank",
    "GSIS Bank",
    "ICBC (Industrial and Commercial Bank of China)",
    "ING Bank",
    "Landbank of the Philippines",
    "LBP",
    "Manila Bank",
    "Maybank",
    "Metrobank",
    "Metrobank (Personal)",
    "Metropolitan Bank and Trust Company",
    "Mizuho Bank",
    "Mizuho Corporate Bank",
    "MUFG Bank",
    "National Cooperative Bank",
    "National Investment and Development Authority",
    "NWRB",
    "Oriental Bank of Commerce",
    "PagIBIG Fund",
    "PH Bank",
    "Philippine Bank of Communications",
    "Philippine Veteran Bank",
    "PhilComBank",
    "PHILGEPS",
    "PNB",
    "PNB (Personal)",
    "Philippine National Bank",
    "PNB Investment Corporation",
    "Probinsyano Bank",
    "RCBC",
    "RCBC (Personal)",
    "Rizal Commercial Banking Corporation",
    "Robinsons Bank",
    "Security Bank",
    "Security Bank (Personal)",
    "Serv-Bank",
    "Southpoint Bank",
    "Standard Chartered Bank",
    "Sterling Bank of Asia",
    "SunBank",
    "Taihan Bank",
    "Tristate Bank",
    "Tristate Bank of the Philippines",
    "Unionbank",
    "Unionbank (Personal)",
    "Union Bank of the Philippines",
    "United Coconut Planters Bank",
    "UCPB",
    "Bank of Makati",
    "Wealth Bank of the Philippines",
    "YES Bank",
  ],
  ewallets: [
    "GCash",
    "Maya",
    "GoTyme",
    "Coins.ph",
    "Instapay",
    "PayLoad",
    "AUB Pay",
    "Remitly",
    "OFW.ph",
    "IdeaSpree",
    "Alipay",
    "WeChat Pay",
  ],
};

const EXPENSE_LABELS = {
  clientExpense: "Client Expense",
  clientMoney: "Client Money",
  abicExpense: "ABIC Expense",
} as const;

type ExpenseKey = keyof typeof EXPENSE_LABELS;
type Expenses = Record<ExpenseKey, boolean>;
type PaymentMode = "encashment" | "deposit";

const NO_EXPENSES: Expenses = {
  clientExpense: false,
  clientMoney: false,
  abicExpense: false,
};

const NO_ENCASHMENT = { receivedBy: "", dateReceived: "", arNo: "" };
type Encashment = typeof NO_ENCASHMENT;

const EMPTY_FORM = {
  paidTo: "",
  date: "",
  amount: "",
  purpose: "",
  note: "",
  bank: "",
  checkDate: "",
  checkNo: "",
  accountName: "",
  accountNumber: "",
  projectDetails: "",
  ownerClient: "",
};

interface VoucherRow {
  id: string;
  paid_to: string;
  voucher_no: string;
  date: string;
  amount: number | null;
  check_no: string | null;
  status: string;
}

interface VoucherDetail extends VoucherRow {
  purpose?: string | null;
  note?: string | null;
  bank?: string | null;
  check_date?: string | null;
  account_name?: string | null;
  account_number?: string | null;
  project_details?: string | null;
  owner_client?: string | null;
  received_by_name: string;
  received_by_signature_url: string | null;
  received_by_date: string | null;
  approved_by_name: string;
  approved_by_signature_url: string | null;
  approved_by_date: string | null;
  encashment_or_deposit?: string | null;
  payment_mode?: string | null;
  encashment_received_by?: string | null;
  encashment_date_received?: string | null;
  encashment_ar_no?: string | null;
  expense_client_expense?: boolean;
  expense_client_money?: boolean;
  expense_abic_expense?: boolean;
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

interface PaperData {
  paidTo: string;
  voucherNo: string;
  date: string;
  amount: number;
  purpose: string;
  note: string;
  isEncashment: boolean;
  bank: string;
  checkDate: string;
  checkNo: string;
  accountName: string;
  accountNumber: string;
  encashment: Encashment;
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

type SignerType = "received" | "approved";
type SortKey = "voucher_no" | "date" | "paid_to" | "amount";

/* ============================================================================
 * STYLES (same as the Cash Voucher page)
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
const selectClass =
  "flex h-10 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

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

function getMode(v: VoucherDetail): PaymentMode {
  return (v.encashment_or_deposit ?? v.payment_mode) === "encashment"
    ? "encashment"
    : "deposit";
}

// Keeps the Note textarea in sync with the expense checkboxes.
function toggleNoteLine(note: string, label: string, checked: boolean) {
  const lines = note.split("\n").filter((line) => line.trim() !== label);
  if (checked) lines.push(label);
  return lines.filter((line, i) => line || i > 0).join("\n");
}

// Saved signatures live on Laravel. Load them through the proxy so the
// image export (canvas) is not blocked by CORS.
function savedSignatureSrc(path: string | null | undefined): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) {
    return `/api/proxy-image?url=${encodeURIComponent(path)}`;
  }
  if (path.startsWith("/signatures/") && LARAVEL_API_URL) {
    let base = LARAVEL_API_URL.replace(/\/+$/, "");
    if (base.endsWith("/api")) base = base.slice(0, -4);
    return `/api/proxy-image?url=${encodeURIComponent(base + path)}`;
  }
  return "";
}

function detailToPaper(v: VoucherDetail): PaperData {
  return {
    paidTo: v.paid_to,
    voucherNo: v.voucher_no,
    date: v.date,
    amount: Number(v.amount) || 0,
    purpose: v.purpose ?? "",
    note: v.note ?? "",
    isEncashment: getMode(v) === "encashment",
    bank: v.bank ?? "",
    checkDate: v.check_date ?? "",
    checkNo: v.check_no ?? "",
    accountName: v.account_name ?? "",
    accountNumber: v.account_number ?? "",
    encashment: {
      receivedBy: v.encashment_received_by ?? "",
      dateReceived: v.encashment_date_received ?? "",
      arNo: v.encashment_ar_no ?? "",
    },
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
  if (!response.ok) throw new Error(`Signature image not found: ${url}`);
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || "image/png" });
}

async function readError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (data?.errors && Object.keys(data.errors).length > 0) {
      return Object.values(data.errors).flat().join(", ");
    }
    return data?.message || JSON.stringify(data);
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
 * PRINTED VOUCHER (same design as the old create page)
 * Used by the live preview and by the View modal.
 * ========================================================================== */

function PaperRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start">
      <span
        className="font-bold text-base"
        style={{ width: "200px", flexShrink: 0 }}
      >
        {label}
      </span>
      <span className="font-semibold mr-2 text-xl" style={{ flexShrink: 0 }}>
        :
      </span>
      <span
        className="border-b border-black pb-1 text-xl self-end"
        style={{
          overflow: "hidden",
          width: "400px",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
          minHeight: "32px",
        }}
      >
        {value}
      </span>
    </div>
  );
}

function PaperBlock({
  label,
  value,
  height,
  marginBottom,
}: {
  label: string;
  value: string;
  height: number;
  marginBottom: number;
}) {
  return (
    <div style={{ height, marginBottom, overflow: "hidden" }}>
      <div className="flex items-start">
        <span
          className="font-bold text-base mt-1"
          style={{ width: "100px", flexShrink: 0 }}
        >
          {label}
        </span>
        <span className="font-semibold mr-2 text-xl" style={{ flexShrink: 0 }}>
          :
        </span>
        <div
          className="pb-1 text-xl"
          style={{
            flex: 1,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflow: "hidden",
            maxHeight: height - 10,
          }}
        >
          {value}
        </div>
      </div>
    </div>
  );
}

function PaperSigner({
  title,
  name,
  signature,
  date,
  large = false,
}: {
  title: string;
  name: string;
  signature: string;
  date: string;
  large?: boolean;
}) {
  return (
    <div>
      <div className="font-semibold mb-4 text-base">{title}</div>
      <div className="flex gap-4">
        <div style={{ width: "350px" }}>
          <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center relative mb-2">
            {signature && (
              <img
                src={signature}
                alt="Signature"
                className={`object-contain absolute bottom-2 ${
                  large ? "max-h-36 max-w-[240px]" : "max-h-20 max-w-[160px]"
                }`}
                crossOrigin="anonymous"
              />
            )}
            <span className="pb-1 text-xl">{name}</span>
          </div>
          <div className="text-base text-center font-medium">
            PRINTED NAME AND SIGNATURE
          </div>
        </div>
        <div style={{ width: "180px" }}>
          <div className="border-b-2 border-black min-h-[60px] flex items-end justify-center mb-2">
            <span className="pb-1 text-xl">{longDate(date)}</span>
          </div>
          <div className="text-base text-center font-medium">DATE</div>
        </div>
      </div>
    </div>
  );
}

const VoucherPaper = forwardRef<HTMLDivElement, { data: PaperData }>(
  ({ data }, ref) => {
    const amount = data.amount ? `₱${money(data.amount)}` : "";
    return (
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
            <h2 className="text-5xl font-bold underline mr-60">
              CHEQUE VOUCHER
            </h2>
          </div>
        </div>

        <div className="flex items-end justify-between mb-4">
          <div className="flex items-end mt-8">
            <span className="font-semibold text-2xl whitespace-nowrap">
              Paid to:
            </span>
            <span className="ml-2 border-b border-black min-h-[1.5rem] flex items-end max-w-[600px]">
              <span className="pb-1 text-2xl font-semibold mt-1 whitespace-nowrap">
                {data.paidTo}
              </span>
            </span>
          </div>
          <div className="flex flex-col gap-3">
            {[
              ["Voucher No :", data.voucherNo],
              ["Date :", longDate(data.date)],
            ].map(([label, value]) => (
              <div key={label} className="flex items-end gap-2">
                <span
                  className="font-semibold text-xl whitespace-nowrap"
                  style={{ minWidth: "120px" }}
                >
                  {label}
                </span>
                <span className="border-b border-black pb-1 text-xl w-48 min-h-[32px]">
                  {value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border-2 border-black mb-6">
          <div className="grid grid-cols-[8fr_4fr] border-b border-black bg-gray-100 h-[50px]">
            <div className="py-2 px-2 font-semibold text-center border-r border-black flex items-center justify-center text-xl">
              PARTICULARS
            </div>
            <div className="py-2 px-2 font-semibold text-center flex items-center justify-center text-xl">
              AMOUNT
            </div>
          </div>

          <div className="grid grid-cols-[8fr_4fr] overflow-hidden">
            <div className="border-r border-black p-4 overflow-hidden">
              <PaperBlock
                label="PURPOSE"
                value={data.purpose}
                height={150}
                marginBottom={5}
              />
              <PaperBlock
                label="NOTE"
                value={data.note}
                height={100}
                marginBottom={16}
              />

              {data.isEncashment ? (
                <>
                  <PaperRow
                    label="RECEIVED BY"
                    value={data.encashment.receivedBy}
                  />
                  <PaperRow
                    label="DATE RECEIVED"
                    value={longDate(data.encashment.dateReceived)}
                  />
                  <PaperRow label="AR NO." value={data.encashment.arNo} />
                </>
              ) : (
                <>
                  <PaperRow label="BANK" value={data.bank} />
                  <PaperRow
                    label="CHECK DATE"
                    value={longDate(data.checkDate)}
                  />
                  <PaperRow label="CHECK NO." value={data.checkNo} />
                  <PaperRow label="PAYEE" value={data.accountName} />
                  <PaperRow label="ACCOUNT NUMBER" value={data.accountNumber} />
                </>
              )}
              <PaperRow label="AMOUNT" value={amount} />

              <div className="flex items-end justify-end w-full mt-2">
                <span className="font-bold text-2xl">TOTAL:</span>
              </div>
            </div>

            <div className="p-1 pr-4 flex flex-col justify-end">
              <div className="text-3xl font-bold text-right pb-2">{amount}</div>
            </div>
          </div>
        </div>

        <div className="border-2 border-black mb-6 p-4">
          <div className="grid grid-cols-2 gap-4">
            {[
              ["PROJECT DETAILS", data.projectDetails, "180px"],
              ["OWNER/CLIENT", data.ownerClient, "160px"],
            ].map(([label, value, width]) => (
              <div key={label} className="flex items-start">
                <span
                  className="font-bold text-base whitespace-nowrap"
                  style={{ width, flexShrink: 0 }}
                >
                  {label}
                </span>
                <span className="font-bold mr-2 text-xl">:</span>
                <div
                  className="border-b border-black text-xl self-end"
                  style={{
                    flex: 1,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    minHeight: "28px",
                  }}
                >
                  {value}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8">
          <PaperSigner
            title="Received From"
            name={data.receivedName}
            signature={data.receivedSig}
            date={data.receivedDate}
            large
          />
          <div className="flex justify-end">
            <PaperSigner
              title="Approved By"
              name={data.approvedName}
              signature={data.approvedSig}
              date={data.approvedDate}
            />
          </div>
        </div>
      </div>
    );
  },
);
VoucherPaper.displayName = "VoucherPaper";

/* ============================================================================
 * SHARED FORM FIELDS (create + edit)
 * ========================================================================== */

function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <Label className={labelClass}>{label}</Label>
      {children}
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h4 className={sectionTitleClass}>
      <span className={sectionIconClass}>
        <PenLine className="h-3.5 w-3.5" />
      </span>
      {children}
    </h4>
  );
}

function ModeToggle({
  mode,
  onChange,
}: {
  mode: PaymentMode;
  onChange: (mode: PaymentMode) => void;
}) {
  return (
    <div className="inline-flex rounded-xl bg-gray-200 p-1">
      {(["encashment", "deposit"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold capitalize ${
            mode === m
              ? "bg-blue-600 text-white shadow"
              : "text-gray-600 hover:text-slate-900"
          }`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

function BankSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={selectClass}
    >
      <option value="">Select a bank</option>
      <optgroup label="Banks">
        {bankGroups.banks.map((bank) => (
          <option key={bank} value={bank}>
            {bank}
          </option>
        ))}
      </optgroup>
      <optgroup label="E-WALLET">
        {bankGroups.ewallets.map((wallet) => (
          <option key={wallet} value={wallet}>
            {wallet}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

function ExpenseChips({
  value,
  onToggle,
}: {
  value: Expenses;
  onToggle: (key: ExpenseKey, checked: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {(Object.keys(EXPENSE_LABELS) as ExpenseKey[]).map((key) => (
        <label
          key={key}
          className={`flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
            value[key]
              ? "border-blue-600 bg-blue-50 font-semibold text-blue-700"
              : "border-gray-200 bg-white text-gray-600"
          }`}
        >
          <input
            type="checkbox"
            checked={value[key]}
            onChange={(e) => onToggle(key, e.target.checked)}
            className="h-4 w-4 accent-blue-600"
          />
          {EXPENSE_LABELS[key]}
        </label>
      ))}
    </div>
  );
}

function EncashmentFields({
  value,
  onChange,
}: {
  value: Encashment;
  onChange: (value: Encashment) => void;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  const search = async (query: string) => {
    if (!query) return setSuggestions([]);
    try {
      const res = await fetch(
        `/api/check/encashment-received-by-suggestions?search=${encodeURIComponent(query)}`,
      );
      const data = await res.json();
      setSuggestions(data.suggestions || []);
      setOpen(true);
    } catch {
      setSuggestions([]);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Field label="Received By">
        <div className="relative">
          <Input
            className={fieldClass}
            placeholder="Enter name"
            autoComplete="off"
            value={value.receivedBy}
            onChange={(e) => {
              onChange({ ...value, receivedBy: e.target.value });
              search(e.target.value);
            }}
            onFocus={() => value.receivedBy && search(value.receivedBy)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
          />
          {open && suggestions.length > 0 && (
            <ul className="absolute z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {suggestions.map((s) => (
                <li
                  key={s}
                  className="cursor-pointer px-3 py-2 text-sm hover:bg-gray-100"
                  onMouseDown={() => {
                    onChange({ ...value, receivedBy: s });
                    setOpen(false);
                  }}
                >
                  {s}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Field>
      <Field label="Date Received">
        <Input
          className={fieldClass}
          type="date"
          value={value.dateReceived}
          onChange={(e) => onChange({ ...value, dateReceived: e.target.value })}
        />
      </Field>
      <Field label="AR No">
        <Input
          className={fieldClass}
          placeholder="Enter AR number"
          value={value.arNo}
          onChange={(e) => onChange({ ...value, arNo: e.target.value })}
        />
      </Field>
    </div>
  );
}

/* ============================================================================
 * EDIT FORM (rendered inside the Edit modal)
 * ========================================================================== */

function SignatureField({
  currentSrc,
  cleared,
  file,
  onFile,
  onClear,
}: {
  currentSrc: string;
  cleared: boolean;
  file: File | null;
  onFile: (f: File | null) => void;
  onClear: () => void;
}) {
  return (
    <Field label="Signature" className="md:col-span-2">
      <Input
        className={fieldClass}
        type="file"
        accept="image/*"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      {file && (
        <p className="text-xs text-gray-500">New signature: {file.name}</p>
      )}
      {!!currentSrc && !cleared && !file && (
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
    </Field>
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
  const [mode, setMode] = useState<PaymentMode>("deposit");
  const [encashment, setEncashment] = useState<Encashment>(NO_ENCASHMENT);
  const [expenses, setExpenses] = useState<Expenses>(NO_EXPENSES);
  const [f, setF] = useState({
    paid_to: "",
    voucher_no: "",
    date: "",
    amount: "",
    purpose: "",
    note: "",
    bank: "",
    check_date: "",
    check_no: "",
    account_name: "",
    account_number: "",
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
        const res = await fetch(`${API}/${id}`, { cache: "no-store" });
        if (!res.ok) throw new Error(await readError(res));
        const d: VoucherDetail = await res.json();
        if (!alive) return;
        setDetail(d);
        setMode(getMode(d));
        setEncashment({
          receivedBy: d.encashment_received_by || "",
          dateReceived: toInputDate(d.encashment_date_received),
          arNo: d.encashment_ar_no || "",
        });
        setExpenses({
          clientExpense: !!d.expense_client_expense,
          clientMoney: !!d.expense_client_money,
          abicExpense: !!d.expense_abic_expense,
        });
        setF({
          paid_to: d.paid_to || "",
          voucher_no: d.voucher_no || "",
          date: toInputDate(d.date),
          amount: String(d.amount ?? ""),
          purpose: d.purpose || "",
          note: d.note || "",
          bank: d.bank || "",
          check_date: toInputDate(d.check_date),
          check_no: d.check_no || "",
          account_name: d.account_name || "",
          account_number: d.account_number || "",
          project_details: d.project_details || "",
          owner_client: d.owner_client || "",
          status: d.status || "active",
          received_by_name: d.received_by_name || "",
          received_by_date: toInputDate(d.received_by_date),
          approved_by_name: d.approved_by_name || "",
          approved_by_date: toInputDate(d.approved_by_date),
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
      const common = [
        "paid_to",
        "voucher_no",
        "date",
        "purpose",
        "note",
        "status",
        "project_details",
        "owner_client",
        "received_by_name",
        "received_by_date",
        "approved_by_name",
        "approved_by_date",
      ] as const;
      common.forEach((key) => payload.append(key, f[key]));
      payload.append("amount", String(Number.parseFloat(f.amount) || 0));
      payload.append("payment_mode", mode);

      if (mode === "deposit") {
        if (f.bank) payload.append("bank", f.bank);
        payload.append("check_date", f.check_date);
        payload.append("check_no", f.check_no);
        payload.append("account_name", f.account_name);
        payload.append("account_number", f.account_number);
      } else {
        payload.append("encashment[receivedBy]", encashment.receivedBy);
        payload.append("encashment[dateReceived]", encashment.dateReceived);
        payload.append("encashment[arNo]", encashment.arNo);
      }

      (Object.keys(expenses) as ExpenseKey[]).forEach((key) =>
        payload.append(`expenseTypes[${key}]`, String(expenses[key])),
      );

      if (receivedFile) payload.append("received_by_signature", receivedFile);
      if (approvedFile) payload.append("approved_by_signature", approvedFile);
      if (receivedCleared) payload.append("received_by_signature_cleared", "1");
      if (approvedCleared) payload.append("approved_by_signature_cleared", "1");
      payload.append("_method", "PUT");

      const res = await fetch(`${API}/${id}`, {
        method: "POST",
        body: payload,
      });
      if (!res.ok) throw new Error(await readError(res));

      toast({ title: "Success", description: "Cheque voucher updated." });
      onSaved();
    } catch (err: any) {
      setError(err.message);
      toast({
        title: "Error",
        description: `Failed to update cheque voucher: ${err.message}`,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="py-10 text-center text-sm text-gray-500">
        Loading cheque voucher...
      </p>
    );
  }
  if (!detail) {
    return (
      <p className="py-10 text-center text-sm text-red-500">
        {error || "Cheque voucher not found."}
      </p>
    );
  }

  const statuses = Array.from(
    new Set([
      "active",
      "Done",
      "approved",
      "cancelled",
      "rejected",
      "completed",
      f.status,
    ]),
  );

  const signerFields = (type: SignerType) => {
    const received = type === "received";
    const nameKey = received ? "received_by_name" : "approved_by_name";
    const dateKey = received ? "received_by_date" : "approved_by_date";
    return (
      <div className={sectionClass}>
        <SectionTitle>
          {received ? "Received From" : "Approved By"}
        </SectionTitle>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Printed Name">
            <Input
              className={fieldClass}
              value={f[nameKey]}
              onChange={(e) => set(nameKey, e.target.value)}
            />
          </Field>
          <Field label="Date">
            <Input
              className={fieldClass}
              type="date"
              value={f[dateKey]}
              onChange={(e) => set(dateKey, e.target.value)}
            />
          </Field>
          <SignatureField
            currentSrc={savedSignatureSrc(
              received
                ? detail.received_by_signature_url
                : detail.approved_by_signature_url,
            )}
            cleared={received ? receivedCleared : approvedCleared}
            file={received ? receivedFile : approvedFile}
            onFile={(file) => {
              (received ? setReceivedFile : setApprovedFile)(file);
              if (file) {
                (received ? setReceivedCleared : setApprovedCleared)(false);
              }
            }}
            onClear={() =>
              (received ? setReceivedCleared : setApprovedCleared)(true)
            }
          />
        </div>
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className={sectionClass}>
        <ModeToggle mode={mode} onChange={setMode} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Voucher No">
            <Input
              className={`${fieldClass} !bg-gray-100 font-semibold`}
              value={f.voucher_no}
              readOnly
            />
          </Field>
          <Field label="Date">
            <Input
              className={fieldClass}
              type="date"
              value={f.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </Field>
          <Field label="Amount">
            <Input
              className={`${fieldClass} font-semibold`}
              type="number"
              step="0.01"
              value={f.amount}
              onChange={(e) => set("amount", e.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Paid To">
            <AutocompleteInput
              value={f.paid_to}
              onChange={(val) => set("paid_to", val)}
              type="paid_to"
              voucher="cheque"
            />
          </Field>
          <Field label="Status">
            <select
              value={f.status}
              onChange={(e) => set("status", e.target.value)}
              className={selectClass}
            >
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Purpose">
            <Textarea
              className={fieldClass}
              rows={3}
              value={f.purpose}
              onChange={(e) => set("purpose", e.target.value)}
            />
          </Field>
          <Field label="Note">
            <Textarea
              className={fieldClass}
              rows={3}
              value={f.note}
              onChange={(e) => set("note", e.target.value)}
            />
            <ExpenseChips
              value={expenses}
              onToggle={(key, checked) => {
                setExpenses((p) => ({ ...p, [key]: checked }));
                setF((p) => ({
                  ...p,
                  note: toggleNoteLine(p.note, EXPENSE_LABELS[key], checked),
                }));
              }}
            />
          </Field>
          <Field label="Project Details">
            <Input
              className={fieldClass}
              value={f.project_details}
              onChange={(e) => set("project_details", e.target.value)}
            />
          </Field>
          <Field label="Owner/Client">
            <AutocompleteInput
              value={f.owner_client}
              onChange={(val) => set("owner_client", val)}
              type="owner_client"
              voucher="cheque"
            />
          </Field>
        </div>
      </div>

      <div className={sectionClass}>
        {mode === "encashment" ? (
          <EncashmentFields value={encashment} onChange={setEncashment} />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Bank">
              <BankSelect value={f.bank} onChange={(v) => set("bank", v)} />
            </Field>
            <Field label="Check Date">
              <Input
                className={fieldClass}
                type="date"
                value={f.check_date}
                onChange={(e) => set("check_date", e.target.value)}
              />
            </Field>
            <Field label="Check No">
              <AutocompleteInput
                value={f.check_no}
                onChange={(val) => set("check_no", val)}
                type="check_no"
                voucher="cheque"
              />
            </Field>
            <Field label="Payee">
              <AutocompleteInput
                value={f.account_name}
                onChange={(val) => set("account_name", val)}
                type="account_name"
                voucher="cheque"
              />
            </Field>
            <Field label="Account Number">
              <AutocompleteInput
                value={f.account_number}
                onChange={(val) => set("account_number", val)}
                type="account_number"
                voucher="cheque"
              />
            </Field>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {signerFields("received")}
        {signerFields("approved")}
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="rounded-xl"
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

const newSigner = (d: typeof DEFAULT_RECEIVED): SignerState => ({
  name: d.name,
  signature: null,
  signatureUrl: d.signatureUrl,
  date: "",
});

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "voucher_no", label: "Voucher No" },
  { key: "date", label: "Date" },
  { key: "paid_to", label: "Paid To" },
  { key: "amount", label: "Amount" },
];

export default function ChequeVoucherPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"create" | "saved">("create");

  /* ---------------------------- create form ---------------------------- */
  const [isFormCollapsed, setIsFormCollapsed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPreview, setIsExportingPreview] = useState(false);
  const [voucherNo, setVoucherNo] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("deposit");
  const [encashment, setEncashment] = useState<Encashment>(NO_ENCASHMENT);
  const [expenses, setExpenses] = useState<Expenses>(NO_EXPENSES);
  const [receivedBy, setReceivedBy] = useState(() =>
    newSigner(DEFAULT_RECEIVED),
  );
  const [approvedBy, setApprovedBy] = useState(() =>
    newSigner(DEFAULT_APPROVED),
  );
  const previewRef = useRef<HTMLDivElement>(null);

  const total = Number.parseFloat(form.amount) || 0;
  const setField = (key: keyof typeof EMPTY_FORM, value: string) =>
    setForm((p) => ({ ...p, [key]: value }));

  const loadNextVoucherNo = async () => {
    try {
      const res = await fetch("/api/check/voucher-next-no", {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(await readError(res));
      const data = await res.json();
      setVoucherNo(data.nextVoucherNo);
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

  const setSigner = (type: SignerType, patch: Partial<SignerState>) => {
    const update = type === "received" ? setReceivedBy : setApprovedBy;
    update((p) => ({ ...p, ...patch }));
  };

  const removeSignature = (type: SignerType) => {
    const current = type === "received" ? receivedBy : approvedBy;
    if (current.signatureUrl.startsWith("blob:")) {
      URL.revokeObjectURL(current.signatureUrl);
    }
    setSigner(type, { signature: null, signatureUrl: "" });
  };

  const exportLivePreview = async () => {
    if (!previewRef.current) return;
    try {
      setIsExportingPreview(true);
      await exportNode(previewRef.current, voucherNo);
    } catch (e) {
      console.error("Export failed:", e);
      toast({
        title: "Export failed",
        description: "Failed to export voucher image. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExportingPreview(false);
    }
  };

  const handleSubmit = async () => {
    setIsSaving(true);
    try {
      const payload = new FormData();
      payload.append("voucherNo", voucherNo);
      (Object.keys(form) as (keyof typeof EMPTY_FORM)[]).forEach((key) => {
        if (key === "bank" && !form.bank) return;
        payload.append(key, form[key]);
      });
      payload.append("paymentMode", paymentMode);
      if (paymentMode === "encashment") {
        payload.append("encashment[receivedBy]", encashment.receivedBy);
        payload.append("encashment[dateReceived]", encashment.dateReceived);
        payload.append("encashment[arNo]", encashment.arNo);
      }
      (Object.keys(expenses) as ExpenseKey[]).forEach((key) =>
        payload.append(`expenseTypes[${key}]`, String(expenses[key])),
      );

      const signers = [
        ["receivedBy", receivedBy, DEFAULT_RECEIVED],
        ["approvedBy", approvedBy, DEFAULT_APPROVED],
      ] as const;
      for (const [key, person, fallback] of signers) {
        payload.append(`${key}[name]`, person.name);
        payload.append(`${key}[date]`, person.date);
        payload.append(
          `${key}[signature]`,
          person.signature ??
            (await urlToFile(
              person.signatureUrl || fallback.signatureUrl,
              `${key}-signature.png`,
            )),
        );
      }

      const res = await fetch("/api/check", { method: "POST", body: payload });
      if (!res.ok) throw new Error(await readError(res));

      toast({ title: "Success", description: "Voucher saved successfully!" });

      [receivedBy, approvedBy].forEach((p) => {
        if (p.signatureUrl.startsWith("blob:")) {
          URL.revokeObjectURL(p.signatureUrl);
        }
      });
      setForm(EMPTY_FORM);
      setPaymentMode("deposit");
      setEncashment(NO_ENCASHMENT);
      setExpenses(NO_EXPENSES);
      setReceivedBy(newSigner(DEFAULT_RECEIVED));
      setApprovedBy(newSigner(DEFAULT_APPROVED));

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
    type: SignerType,
    person: SignerState,
  ) => (
    <div className={sectionClass}>
      <SectionTitle>{title}</SectionTitle>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
        <Field label="Printed Name">
          <Input
            className={fieldClass}
            placeholder="Enter printed name"
            value={person.name}
            onChange={(e) => setSigner(type, { name: e.target.value })}
          />
        </Field>
        <Field label="Date">
          <Input
            className={fieldClass}
            type="date"
            value={person.date}
            onChange={(e) => setSigner(type, { date: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Signature">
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
          <label className="flex h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-gray-300 bg-white text-sm text-gray-500 hover:border-blue-500 hover:bg-blue-50">
            <Upload className="h-6 w-6 text-blue-600" />
            Click to upload signature
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setSigner(type, {
                    signature: file,
                    signatureUrl: URL.createObjectURL(file),
                  });
                }
              }}
            />
          </label>
        )}
      </Field>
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
          const { data, ...meta }: Paginated = await res.json();
          if (!Array.isArray(data)) throw new Error("Invalid data format");
          setRows(data);
          setPagination(meta);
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
      if (sortKey === "amount") {
        return (Number(a.amount) - Number(b.amount)) * dir;
      }
      return String(a[sortKey]).localeCompare(String(b[sortKey])) * dir;
    });
  }, [rows, sortKey, sortDir]);

  const lastPage = pagination?.last_page || 1;
  const firstNumber = Math.max(1, Math.min(page - 2, lastPage - 4));
  const pageNumbers = Array.from(
    { length: Math.min(5, lastPage) },
    (_, i) => firstNumber + i,
  );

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
    setViewData(null);
    if (!viewId) return;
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
        description: `Cheque voucher ${deleteTarget.voucher_no} deleted permanently.`,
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
      {[
        {
          title: "View",
          icon: <Eye className="h-4 w-4 text-blue-600" />,
          run: () => setViewId(row.id),
        },
        {
          title: "Edit",
          icon: <Edit className="h-4 w-4 text-green-600" />,
          run: () => setEditId(row.id),
        },
        {
          title: "Cancel",
          icon: <Ban className="h-4 w-4 text-orange-600" />,
          run: () => setCancelTarget(row),
          disabled: row.status === "cancelled",
        },
        {
          title: "Delete",
          icon: <Trash2 className="h-4 w-4 text-red-600" />,
          run: () => setDeleteTarget(row),
        },
      ].map((action) => (
        <Button
          key={action.title}
          variant="outline"
          size="sm"
          className="h-8 w-8 p-0"
          title={action.title}
          disabled={action.disabled}
          onClick={action.run}
        >
          {action.icon}
          <span className="sr-only">{action.title}</span>
        </Button>
      ))}
    </div>
  );

  /* ------------------------------ render ------------------------------- */
  const livePaper: PaperData = {
    ...form,
    voucherNo,
    amount: total,
    isEncashment: paymentMode === "encashment",
    encashment,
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
            <h1 className="text-3xl font-bold tracking-tight">
              Cheque Voucher
            </h1>
            <p className="mt-1 text-sm text-white/80">
              Create, view and manage cheque vouchers in one place.
            </p>
          </div>
        </div>
        <div className="rounded-xl bg-white/15 px-5 py-3 backdrop-blur-sm">
          <p className="text-[11px] uppercase tracking-widest text-white/70">
            {voucherNo || "Voucher"}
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
                  className="flex items-center gap-2 text-blue-600"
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
                  <ModeToggle mode={paymentMode} onChange={setPaymentMode} />
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <Field label="Paid To">
                      <AutocompleteInput
                        value={form.paidTo}
                        onChange={(val) => setField("paidTo", val)}
                        type="paid_to"
                        voucher="cheque"
                        placeholder="Enter payee name"
                      />
                    </Field>
                    <Field label="Voucher No">
                      <Input
                        className={`${fieldClass} !bg-gray-100 font-semibold`}
                        value={voucherNo}
                        readOnly
                      />
                    </Field>
                    <Field label="Date">
                      <Input
                        className={fieldClass}
                        type="date"
                        value={form.date}
                        onChange={(e) => setField("date", e.target.value)}
                      />
                    </Field>
                    <Field label="Amount">
                      <Input
                        className={`${fieldClass} font-semibold`}
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={form.amount}
                        onChange={(e) => setField("amount", e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Purpose">
                      <Textarea
                        className={fieldClass}
                        rows={3}
                        placeholder="Enter purpose"
                        value={form.purpose}
                        onChange={(e) => setField("purpose", e.target.value)}
                      />
                    </Field>
                    <Field label="Note">
                      <Textarea
                        className={fieldClass}
                        rows={3}
                        placeholder="Enter note"
                        value={form.note}
                        onChange={(e) => setField("note", e.target.value)}
                      />
                      <ExpenseChips
                        value={expenses}
                        onToggle={(key, checked) => {
                          setExpenses((p) => ({ ...p, [key]: checked }));
                          setForm((p) => ({
                            ...p,
                            note: toggleNoteLine(
                              p.note,
                              EXPENSE_LABELS[key],
                              checked,
                            ),
                          }));
                        }}
                      />
                    </Field>
                  </div>
                </div>

                <div className={sectionClass}>
                  {paymentMode === "encashment" ? (
                    <EncashmentFields
                      value={encashment}
                      onChange={setEncashment}
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
                      <Field label="Bank">
                        <BankSelect
                          value={form.bank}
                          onChange={(v) => setField("bank", v)}
                        />
                      </Field>
                      <Field label="Check Date">
                        <Input
                          className={fieldClass}
                          type="date"
                          value={form.checkDate}
                          onChange={(e) =>
                            setField("checkDate", e.target.value)
                          }
                        />
                      </Field>
                      <Field label="Check No">
                        <AutocompleteInput
                          value={form.checkNo}
                          onChange={(val) => setField("checkNo", val)}
                          type="check_no"
                          voucher="cheque"
                          placeholder="Enter check number"
                        />
                      </Field>
                      <Field label="Payee">
                        <AutocompleteInput
                          value={form.accountName}
                          onChange={(val) => setField("accountName", val)}
                          type="account_name"
                          voucher="cheque"
                          placeholder="Enter payee name"
                        />
                      </Field>
                      <Field label="Account Number">
                        <AutocompleteInput
                          value={form.accountNumber}
                          onChange={(val) => setField("accountNumber", val)}
                          type="account_number"
                          voucher="cheque"
                          placeholder="Enter account number"
                        />
                      </Field>
                    </div>
                  )}
                </div>

                <div className={sectionClass}>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Project Details">
                      <Input
                        className={fieldClass}
                        placeholder="Enter project details"
                        value={form.projectDetails}
                        onChange={(e) =>
                          setField("projectDetails", e.target.value)
                        }
                      />
                    </Field>
                    <Field label="Owner/Client">
                      <AutocompleteInput
                        value={form.ownerClient}
                        onChange={(val) => setField("ownerClient", val)}
                        type="owner_client"
                        voucher="cheque"
                        placeholder="Enter owner/client name"
                      />
                    </Field>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {renderSigner("Received From", "received", receivedBy)}
                  {renderSigner("Approved By", "approved", approvedBy)}
                </div>

                <div className="flex flex-col gap-3 border-t border-gray-200 pt-4 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    size="lg"
                    className="rounded-xl"
                    disabled={isExportingPreview}
                    onClick={exportLivePreview}
                  >
                    <Download className="mr-2 h-4 w-4" />
                    {isExportingPreview ? "Exporting..." : "Export as image"}
                  </Button>
                  <Button
                    size="lg"
                    disabled={isSaving}
                    onClick={handleSubmit}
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
              </CardTitle>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  className={`${fieldClass} pl-9 pr-9`}
                  placeholder="Search payee, voucher no, check no..."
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
                    className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 p-0 text-gray-400"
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
                    {COLUMNS.map(({ key, label }) => (
                      <th key={key} className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onSort(key)}
                          className={`inline-flex items-center gap-1 font-semibold ${
                            sortKey === key ? "text-blue-600" : "text-gray-700"
                          }`}
                        >
                          {label}
                          <ArrowUpDown className="h-3.5 w-3.5" />
                        </button>
                      </th>
                    ))}
                    {["Check No", "Status", "Actions"].map((label) => (
                      <th
                        key={label}
                        className="px-4 py-3 font-semibold text-gray-700"
                      >
                        {label}
                      </th>
                    ))}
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
                      <td className="whitespace-nowrap px-4 py-3 font-medium">
                        ₱{money(Number(row.amount) || 0)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono">
                        {row.check_no}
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
                  <div className="text-sm font-medium">{row.paid_to}</div>
                  <div className="flex items-center justify-between border-t border-gray-100 pt-3">
                    <div className="text-lg font-semibold">
                      ₱{money(Number(row.amount) || 0)}
                    </div>
                    {rowActions(row)}
                  </div>
                </div>
              ))}
            </div>

            {sortedRows.length === 0 && (
              <p className="px-4 py-10 text-center text-sm text-gray-500">
                {listLoading
                  ? "Loading vouchers..."
                  : search
                    ? "No vouchers match your search."
                    : "No cheque vouchers yet."}
              </p>
            )}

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
                    onClick={() => setPage(page - 1)}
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
                    onClick={() => setPage(page + 1)}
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
            <DialogTitle>Cheque Voucher {viewData?.voucher_no}</DialogTitle>
          </DialogHeader>
          {viewData ? (
            <>
              <div className="overflow-x-auto">
                <VoucherPaper ref={viewRef} data={detailToPaper(viewData)} />
              </div>
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  className="rounded-xl"
                  disabled={isExporting}
                  onClick={exportViewed}
                >
                  <Download className="mr-2 h-4 w-4" />
                  {isExporting ? "Exporting..." : "Export as image"}
                </Button>
              </div>
            </>
          ) : (
            <p className="py-10 text-center text-sm text-gray-500">
              Loading cheque voucher...
            </p>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit modal */}
      <Dialog open={!!editId} onOpenChange={(open) => !open && setEditId(null)}>
        <DialogContent className="max-h-[90vh] w-[95vw] max-w-4xl overflow-auto">
          <DialogHeader>
            <DialogTitle>Edit Cheque Voucher</DialogTitle>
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
