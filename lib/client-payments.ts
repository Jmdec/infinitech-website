// lib/client-payments.ts
// Types + helpers for Client Payment History (frontend only for now).

export const CLIENT_PAYMENTS_HREF = "/admin/client-payments";

export type PaymentStatus = "paid" | "for_billing";
export type ServiceType = "social_media" | "website" | "boosting" | "other";

export type Client = {
  id: number;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
};

export type ClientPayment = {
  id: number;
  client_id: number;
  payment_date: string; // Y-m-d
  purpose: string;
  service: ServiceType;
  /** Filled only when service is "other". */
  service_other: string | null;
  amount: number;
  status: PaymentStatus;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
};

export type ClientSummary = Client & {
  payments_count: number;
  total_paid: number;
  total_for_billing: number;
  last_payment_date: string | null;
};

export type ClientDetail = ClientSummary & { payments: ClientPayment[] };

export type ClientsOverview = {
  clients: ClientSummary[];
  summary: {
    month_label: string;
    year: number;
    collected_this_month: number;
    collected_this_year: number;
    for_billing: number;
    clients: number;
  };
};

export type ClientInput = {
  name: string;
  contact_person: string;
  email: string;
  phone: string;
  notes: string;
  is_active: boolean;
};

export const EMPTY_CLIENT_FORM: ClientInput = {
  name: "",
  contact_person: "",
  email: "",
  phone: "",
  notes: "",
  is_active: true,
};

export type PaymentInput = {
  payment_date: string;
  purpose: string;
  service: ServiceType;
  service_other: string | null;
  amount: number;
  status: PaymentStatus;
  reference_no: string | null;
  remarks: string | null;
};

export const SERVICE_OPTIONS: { value: ServiceType; label: string }[] = [
  { value: "social_media", label: "Social Media Management" },
  { value: "website", label: "Website Development" },
  { value: "boosting", label: "Boosting / Ads" },
  { value: "other", label: "Other" },
];

export const SERVICE_LABEL: Record<ServiceType, string> = {
  social_media: "Social Media",
  website: "Website",
  boosting: "Boosting",
  other: "Other",
};

export const SERVICE_TONE: Record<ServiceType, string> = {
  social_media: "bg-sky-50 text-sky-700 ring-sky-100",
  website: "bg-indigo-50 text-indigo-700 ring-indigo-100",
  boosting: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-100",
  other: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** Short label for tables: uses the typed service when "Other". */
export const serviceLabel = (p: {
  service: ServiceType;
  service_other?: string | null;
}) =>
  p.service === "other" && p.service_other?.trim()
    ? p.service_other.trim()
    : SERVICE_LABEL[p.service];

export const STATUS_LABEL: Record<PaymentStatus, string> = {
  paid: "Paid",
  for_billing: "For billing",
};

export function guessService(purpose: string): ServiceType {
  const text = purpose.toLowerCase();
  if (text.includes("social media")) return "social_media";
  if (text.includes("website")) return "website";
  if (text.includes("boost") || text.includes("ads")) return "boosting";
  return "other";
}

const PESO = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const peso = (value: number) =>
  PESO.format(Number.isFinite(value) ? value : 0);

export const fmtDate = (
  value: string | null,
  style: "long" | "short" = "long",
) => {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return date.toLocaleDateString(
    "en-US",
    style === "long"
      ? { month: "long", day: "numeric", year: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
};

export const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const todayKey = () => dateKey(new Date());

export const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("") || "?";

const AVATAR_TONES = [
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
  "bg-rose-100 text-rose-700",
  "bg-indigo-100 text-indigo-700",
];

export const avatarTone = (id: number) =>
  AVATAR_TONES[id % AVATAR_TONES.length];
