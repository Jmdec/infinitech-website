"use client";

// "My Reimbursement" page content, available to ALL roles (employee, HR, superadmin).
// Place next to the page file: app/admin/my-reimbursement/employee-reimbursement-view.tsx
//
// Users can FILE a reimbursement request and TRACK their own requests.
// They do not see other people's requests or any approve/reject controls.
// Same layout + colors as the My Leave page. Form fields, validation and the
// payload are copied from the original reimbursement-form-dialog.
//
// After a successful submit, HR is notified by email through
// /api/admin/reimbursements/notify (same pattern as the leave notify route).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Loader2,
  Receipt,
  Send,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PurposeTreeField,
  type PurposeErrorKey,
  type PurposeFieldRefs,
} from "@/components/reimbursement/purpose-tree-field";
import {
  EMPTY_FORM,
  TRANSPORTATION_META,
  formatCurrency,
  formatDate,
  getPurposeDisplay,
  type Reimbursement,
  type ReimbursementFormValues,
  type ReimbursementStatus,
} from "@/lib/reimbursement-types";

/* ============================================================================
 * CONFIG / HELPERS
 * ========================================================================== */

// Change this if your Laravel route is named differently.
const API_BASE = "/api/admin/reimbursements";

// Next.js route that sends the email (app/api/admin/reimbursements/notify/route.ts)
const NOTIFY_ENDPOINT = "/api/admin/reimbursements/notify";

type SessionLike = Record<string, any>;

const pick = (obj: SessionLike | null, ...paths: string[]) => {
  for (const path of paths) {
    const value = path
      .split(".")
      .reduce<any>((current, key) => current?.[key], obj);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
};

async function readJson<T = any>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errors = data.errors
      ? Object.values(data.errors as Record<string, string[]>)
          .flat()
          .join(" ")
      : "";
    throw new Error(
      errors ||
        data.message ||
        data.error ||
        "The request could not be completed.",
    );
  }
  return data as T;
}

function adminFetch(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("adminSessionActive")
      : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

// Standard local@domain.tld shape (same as the original dialog).
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const Required = () => <span className="text-red-500">*</span>;

const STATUS_STYLES: Record<ReimbursementStatus, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  rejected: "bg-rose-50 text-rose-800 ring-rose-600/20",
};
const STATUS_DOT: Record<ReimbursementStatus, string> = {
  pending: "bg-amber-500",
  approved: "bg-emerald-500",
  rejected: "bg-rose-500",
};
const STATUS_LABEL: Record<ReimbursementStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
};

function StatusBadge({ status }: { status: ReimbursementStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

// One entry per field we can highlight + scroll to. Order = top-to-bottom
// order of the form (same as the original dialog).
type FieldKey =
  | "email"
  | "employee_name"
  | "expense_date"
  | "amount"
  | PurposeErrorKey
  | "proof";

const FIELD_ORDER: FieldKey[] = [
  "email",
  "employee_name",
  "expense_date",
  "amount",
  "transportation_types",
  "departure",
  "destination",
  "mileage_purpose",
  "distance_km",
  "parking_purpose",
  "project_building_unit",
  "office_expense_types",
  "personal_types",
  "other_description",
  "proof",
];

const PURPOSE_ERROR_KEYS: PurposeErrorKey[] = [
  "transportation_types",
  "departure",
  "destination",
  "mileage_purpose",
  "parking_purpose",
  "distance_km",
  "project_building_unit",
  "office_expense_types",
  "personal_types",
  "other_description",
];

type ProofItem = { url: string; file: File };
type StatusFilter = "all" | ReimbursementStatus;

const errorInput = "border-red-500 focus-visible:ring-red-500";

function Field({
  label,
  htmlFor,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-sm font-medium text-slate-800">
        {label} {required && <Required />}
      </Label>
      {children}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

function FormSection({
  title,
  required,
  children,
}: {
  title: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h3 className="border-b border-slate-100 pb-2 text-sm font-semibold text-slate-900">
        {title} {required && <Required />}
      </h3>
      {children}
    </section>
  );
}

/* ============================================================================
 * MY REIMBURSEMENT VIEW
 * ========================================================================== */

export default function EmployeeReimbursementView({
  session,
}: {
  session: SessionLike | null;
}) {
  const sessionEmail = String(
    pick(session, "email", "user.email", "employee.email") ?? "",
  );
  const sessionName = String(
    pick(session, "employee.name", "name", "user.name") ?? "",
  );
  // Sent to the notify route so it can look up the employee record.
  const sessionEmployeeId = pick(session, "employee.id", "employee_id");

  const [values, setValues] = useState<ReimbursementFormValues>({
    ...EMPTY_FORM,
    email: sessionEmail,
    employee_name: sessionName,
  });
  const [proofItems, setProofItems] = useState<ProofItem[]>([]);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [saving, setSaving] = useState(false);

  const [mine, setMine] = useState<Reimbursement[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [trackEmail, setTrackEmail] = useState(sessionEmail);

  // Session loads async in the page wrapper — prefill once it arrives, but
  // never overwrite something the user already typed.
  useEffect(() => {
    setValues((v) => ({
      ...v,
      email: v.email || sessionEmail,
      employee_name: v.employee_name || sessionName,
    }));
    setTrackEmail((t) => t || sessionEmail);
  }, [sessionEmail, sessionName]);

  /* ── refs for scroll-to-first-error ── */
  const emailRef = useRef<HTMLInputElement>(null);
  const employeeNameRef = useRef<HTMLInputElement>(null);
  const expenseDateRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const transportationTypesRef = useRef<HTMLElement>(null);
  const departureRef = useRef<HTMLElement>(null);
  const destinationRef = useRef<HTMLElement>(null);
  const mileagePurposeRef = useRef<HTMLElement>(null);
  const parkingPurposeRef = useRef<HTMLElement>(null);
  const distanceKmRef = useRef<HTMLElement>(null);
  const projectBuildingUnitRef = useRef<HTMLElement>(null);
  const officeExpenseTypesRef = useRef<HTMLElement>(null);
  const personalTypesRef = useRef<HTMLElement>(null);
  const otherDescriptionRef = useRef<HTMLElement>(null);
  const proofRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const purposeFieldRefs: PurposeFieldRefs = {
    transportation_types: transportationTypesRef,
    departure: departureRef,
    destination: destinationRef,
    mileage_purpose: mileagePurposeRef,
    parking_purpose: parkingPurposeRef,
    distance_km: distanceKmRef,
    project_building_unit: projectBuildingUnitRef,
    office_expense_types: officeExpenseTypesRef,
    personal_types: personalTypesRef,
    other_description: otherDescriptionRef,
  };

  const fieldRefs: Partial<Record<FieldKey, React.RefObject<HTMLElement>>> = {
    email: emailRef,
    employee_name: employeeNameRef,
    expense_date: expenseDateRef,
    amount: amountRef,
    proof: proofRef,
    ...purposeFieldRefs,
  };

  const purposeErrors = Object.fromEntries(
    PURPOSE_ERROR_KEYS.filter((k) => errors[k]).map((k) => [
      k,
      errors[k] as string,
    ]),
  );

  /* ── derived flags (same logic as the original dialog) ── */
  const needsProjectUnit = values.transportation_types.some(
    (t) => TRANSPORTATION_META[t]?.needsProjectUnit,
  );
  const isMileageSelected = values.transportation_types.some(
    (t) => TRANSPORTATION_META[t]?.needsDistance,
  );
  const isParkingFeesSelected = values.transportation_types.some(
    (t) => TRANSPORTATION_META[t]?.needsPurpose,
  );

  const clearError = (key: FieldKey) =>
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  // Release object-URL previews on unmount.
  const proofItemsRef = useRef<ProofItem[]>([]);
  proofItemsRef.current = proofItems;
  useEffect(
    () => () =>
      proofItemsRef.current.forEach((i) => URL.revokeObjectURL(i.url)),
    [],
  );

  /* ── proof upload ── */
  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const newItems = Array.from(fileList)
      .filter((file) => file.type.startsWith("image/"))
      .map((file) => ({ url: URL.createObjectURL(file), file }));
    if (newItems.length === 0) {
      toast.error("Only image files (screenshots) can be added as proof.");
    } else {
      clearError("proof");
    }
    setProofItems((prev) => [...prev, ...newItems]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemoveProof = (index: number) =>
    setProofItems((prev) => {
      URL.revokeObjectURL(prev[index].url);
      return prev.filter((_, i) => i !== index);
    });

  /* ── scroll + focus first invalid field ── */
  const scrollToField = (key: FieldKey) => {
    const el = fieldRefs[key]?.current;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    if (typeof el.focus === "function") {
      window.setTimeout(() => el.focus(), 300);
    }
  };

  // Drops a purpose sub-field's error as soon as it becomes valid.
  const handlePurposeChange = (patch: Partial<ReimbursementFormValues>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      const merged = { ...values, ...patch };

      if (next.transportation_types && merged.transportation_types.length > 0)
        delete next.transportation_types;
      if (next.departure && merged.departure?.trim()) delete next.departure;
      if (next.destination && merged.destination?.trim())
        delete next.destination;
      if (next.mileage_purpose && merged.mileage_purpose?.trim())
        delete next.mileage_purpose;
      if (next.parking_purpose && merged.parking_purpose?.trim())
        delete next.parking_purpose;
      if (next.distance_km && merged.distance_km && merged.distance_km > 0)
        delete next.distance_km;
      if (next.project_building_unit && merged.project_building_unit?.trim())
        delete next.project_building_unit;
      if (next.office_expense_types && merged.office_expense_types.length > 0)
        delete next.office_expense_types;
      if (next.personal_types && merged.personal_types.length > 0)
        delete next.personal_types;
      if (next.other_description && merged.other_description?.trim())
        delete next.other_description;
      return next;
    });
  };

  /* ── validation (copied from the dialog) ── */
  const validate = (): boolean => {
    const trimmedEmail = values.email.trim();
    const nextErrors: Partial<Record<FieldKey, string>> = {};

    if (!trimmedEmail) nextErrors.email = "Email is required.";
    else if (!EMAIL_REGEX.test(trimmedEmail))
      nextErrors.email = "Enter a valid email address.";

    if (!values.employee_name.trim())
      nextErrors.employee_name = "Employee Full Name is required.";

    if (!values.expense_date)
      nextErrors.expense_date = "Date of Expense is required.";

    if (values.purpose_category === "transportation") {
      if (values.transportation_types.length === 0)
        nextErrors.transportation_types =
          "Select at least one Transportation type.";
      if (isMileageSelected) {
        if (!values.departure?.trim())
          nextErrors.departure = "Enter the Departure point.";
        if (!values.destination?.trim())
          nextErrors.destination = "Enter the Destination point.";
        if (!values.mileage_purpose?.trim())
          nextErrors.mileage_purpose = "Enter the Purpose of the trip.";
        if (!values.distance_km || values.distance_km <= 0)
          nextErrors.distance_km =
            "Enter the distance (km) to compute the amount.";
      }
      if (isParkingFeesSelected && !values.parking_purpose?.trim())
        nextErrors.parking_purpose = "Enter the Purpose for the parking fee.";
      if (needsProjectUnit && !values.project_building_unit?.trim())
        nextErrors.project_building_unit =
          "Project/Building/Unit is required for this purpose.";
    }

    if (values.purpose_category === "office_expenses") {
      if (values.office_expense_types.length === 0)
        nextErrors.office_expense_types =
          "Select at least one office expense type.";
      if (!values.other_description?.trim())
        nextErrors.other_description =
          "Please describe what this office expense is for.";
    }

    if (
      values.purpose_category === "personal" &&
      values.personal_types.length === 0
    )
      nextErrors.personal_types = "Select at least one personal expense type.";

    if (
      values.purpose_category === "others" &&
      !values.other_description?.trim()
    )
      nextErrors.other_description =
        "Please describe the expense for management approval.";

    if (!isMileageSelected && (!values.amount || values.amount <= 0))
      nextErrors.amount = "Amount must be greater than zero.";

    if (proofItems.length === 0)
      nextErrors.proof = "Upload at least one screenshot as proof of expense.";

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = FIELD_ORDER.find((k) => k in nextErrors);
      toast.error(
        (firstKey && nextErrors[firstKey]) ||
          "Please check the highlighted fields.",
      );
      if (firstKey) requestAnimationFrame(() => scrollToField(firstKey));
      return false;
    }
    return true;
  };

  /* ── load my requests ── */
  // NOTE: filtered by email on the client. Better: add a server-side
  // `?mine=true` filter so employees never receive other people's records.
  const loadMine = useCallback(async () => {
    const email = trackEmail.trim().toLowerCase();
    if (!email) return;
    setLoadingMine(true);
    try {
      const data = await readJson<{ data: Reimbursement[] }>(
        await adminFetch(`${API_BASE}?email=${encodeURIComponent(email)}`, {
          cache: "no-store",
        }),
      );
      setMine(data.data.filter((r) => (r.email ?? "").toLowerCase() === email));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to load your reimbursements.",
      );
    } finally {
      setLoadingMine(false);
    }
  }, [trackEmail]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  /* ── email notification to HR ── */
  // Fire-and-forget: the request is already saved, so a failed email only
  // shows a warning and never blocks or rolls back the reimbursement.
  // The server takes the name, department and email from the session; the
  // values below are only the request details.
  const sendNotification = async (payload: {
    id?: string | number;
    employee_id?: unknown;
    employee_name: string;
    email: string;
    expense_date: string;
    amount: number;
    purpose: string;
    proof_count: number;
  }) => {
    try {
      // Plain fetch: the route reads the adminToken cookie (same as leave).
      // The Bearer token is sent as a fallback.
      const response = await adminFetch(NOTIFY_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await readJson(response);
    } catch (error) {
      toast(
        error instanceof Error && error.message
          ? `Request saved, but the email notification failed: ${error.message}`
          : "Request saved, but the email notification couldn't be sent.",
        { icon: "⚠️" },
      );
    }
  };

  /* ── submit (same multipart payload as the original dialog) ── */
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;

    const formData = new FormData();
    formData.append("email", values.email.trim());
    formData.append("employee_name", values.employee_name);
    formData.append("expense_date", values.expense_date);
    formData.append("amount", String(values.amount));
    formData.append("purpose_category", values.purpose_category);

    values.transportation_types.forEach((t) =>
      formData.append("transportation_types[]", t),
    );
    if (isMileageSelected) {
      formData.append("departure", values.departure ?? "");
      formData.append("destination", values.destination ?? "");
      formData.append("mileage_purpose", values.mileage_purpose ?? "");
      if (values.distance_km !== null)
        formData.append("distance_km", String(values.distance_km));
    }
    if (isParkingFeesSelected)
      formData.append("parking_purpose", values.parking_purpose ?? "");
    if (values.project_building_unit)
      formData.append("project_building_unit", values.project_building_unit);
    values.office_expense_types.forEach((t) =>
      formData.append("office_expense_types[]", t),
    );
    values.personal_types.forEach((t) =>
      formData.append("personal_types[]", t),
    );
    if (Object.keys(values.personal_details).length > 0)
      formData.append(
        "personal_details",
        JSON.stringify(values.personal_details),
      );
    if (values.other_description)
      formData.append("other_description", values.other_description);
    proofItems.forEach((item) =>
      formData.append("proof_files[]", item.file, item.file.name),
    );

    setSaving(true);
    try {
      const res = await readJson<any>(
        await adminFetch(API_BASE, { method: "POST", body: formData }),
      );
      const created = (res?.data ?? res) as Partial<Reimbursement>;
      toast.success("Reimbursement request sent for review.");

      // Build the email payload NOW, before the form is reset below.
      let purpose = "";
      try {
        purpose = getPurposeDisplay(created as Reimbursement);
      } catch {
        /* fall through to the category name */
      }
      void sendNotification({
        id: created.id,
        employee_id: sessionEmployeeId,
        employee_name: values.employee_name.trim(),
        email: values.email.trim(),
        expense_date: values.expense_date,
        amount: Number(created.amount ?? values.amount) || 0,
        purpose: purpose || values.purpose_category,
        proof_count: proofItems.length,
      });

      proofItems.forEach((i) => URL.revokeObjectURL(i.url));
      setProofItems([]);
      setErrors({});
      setValues({
        ...EMPTY_FORM,
        email: values.email,
        employee_name: values.employee_name,
      });

      // If the session had no email, start tracking by the one just used.
      if (
        trackEmail.trim().toLowerCase() === values.email.trim().toLowerCase()
      ) {
        await loadMine();
      } else if (!trackEmail) {
        setTrackEmail(values.email.trim());
      } else {
        await loadMine();
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn't submit the reimbursement.",
      );
    } finally {
      setSaving(false);
    }
  };

  /* ── my requests: stats + filtered list ── */
  const stats = useMemo(() => {
    const base = {
      pending: { count: 0, total: 0 },
      approved: { count: 0, total: 0 },
      rejected: { count: 0, total: 0 },
    };
    mine.forEach((r) => {
      if (base[r.status]) {
        base[r.status].count += 1;
        base[r.status].total += Number(r.amount) || 0;
      }
    });
    return base;
  }, [mine]);

  const myRequests = useMemo(
    () =>
      [...mine]
        .filter((r) => filter === "all" || r.status === filter)
        .sort(
          (a, b) =>
            b.expense_date.localeCompare(a.expense_date) ||
            String(b.created_at).localeCompare(String(a.created_at)),
        ),
    [mine, filter],
  );

  const inputClass = (hasError: boolean) => (hasError ? errorInput : "");

  return (
    <section className="mx-auto max-w-[1400px] space-y-5 p-1 sm:p-2">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg">
        <div className="flex items-center gap-3 p-5 sm:p-7">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 sm:h-12 sm:w-12">
            <Receipt className="h-6 w-6 text-white sm:h-7 sm:w-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              My reimbursement
            </h1>
            <p className="mt-1 text-sm text-blue-100">
              Submit your expense details and track the status of your requests.
              {sessionName ? ` Filing as ${sessionName}.` : ""}
            </p>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_520px]">
        {/* ── Request form (first on mobile, right on desktop) ── */}
        <Card className="order-1 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:order-2">
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Request a reimbursement
          </h2>

          <form onSubmit={submit} noValidate className="space-y-6">
            <FormSection title="Your details">
              <Field
                label="Email"
                htmlFor="email"
                required
                error={errors.email}
              >
                <Input
                  id="email"
                  ref={emailRef}
                  type="email"
                  value={values.email}
                  onChange={(e) => {
                    const next = e.target.value;
                    setValues((v) => ({ ...v, email: next }));
                    if (
                      errors.email &&
                      (next.trim() === "" || EMAIL_REGEX.test(next.trim()))
                    )
                      clearError("email");
                  }}
                  onBlur={(e) => {
                    const trimmed = e.target.value.trim();
                    if (trimmed && !EMAIL_REGEX.test(trimmed))
                      setErrors((prev) => ({
                        ...prev,
                        email: "Enter a valid email address.",
                      }));
                    else clearError("email");
                  }}
                  placeholder="employee@abicrealty.com"
                  aria-invalid={!!errors.email}
                  className={inputClass(!!errors.email)}
                />
              </Field>

              <Field
                label="Employee full name"
                htmlFor="employee_name"
                required
                error={errors.employee_name}
              >
                <Input
                  id="employee_name"
                  ref={employeeNameRef}
                  value={values.employee_name}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, employee_name: e.target.value }));
                    if (e.target.value.trim()) clearError("employee_name");
                  }}
                  placeholder="Juan Dela Cruz"
                  aria-invalid={!!errors.employee_name}
                  className={inputClass(!!errors.employee_name)}
                />
              </Field>
            </FormSection>

            <FormSection title="Expense">
              <div
                className={`grid gap-4 ${isMileageSelected ? "" : "sm:grid-cols-2"}`}
              >
                <Field
                  label="Date of expense"
                  htmlFor="expense_date"
                  required
                  error={errors.expense_date}
                >
                  <Input
                    id="expense_date"
                    ref={expenseDateRef}
                    type="date"
                    value={values.expense_date}
                    onChange={(e) => {
                      setValues((v) => ({
                        ...v,
                        expense_date: e.target.value,
                      }));
                      if (e.target.value) clearError("expense_date");
                    }}
                    aria-invalid={!!errors.expense_date}
                    className={inputClass(!!errors.expense_date)}
                  />
                </Field>

                {/* Editable UNLESS "Mileage" is selected: then the amount is
                    computed from the distance inside the Purpose section. */}
                {!isMileageSelected && (
                  <Field
                    label="Amount"
                    htmlFor="amount"
                    required
                    error={errors.amount}
                  >
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
                        ₱
                      </span>
                      <Input
                        id="amount"
                        ref={amountRef}
                        type="number"
                        min={0}
                        step="0.01"
                        value={values.amount || ""}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setValues((v) => ({ ...v, amount: next }));
                          if (next > 0) clearError("amount");
                        }}
                        placeholder="0.00"
                        aria-invalid={!!errors.amount}
                        className={`pl-7 ${inputClass(!!errors.amount)}`}
                      />
                    </div>
                  </Field>
                )}
              </div>
            </FormSection>

            <FormSection title="Purpose" required>
              <PurposeTreeField
                value={values}
                onChange={handlePurposeChange}
                errors={purposeErrors}
                fieldRefs={purposeFieldRefs}
              />
            </FormSection>

            {/* Proof */}
            <FormSection title="Proof of expense" required>
              <div
                ref={proofRef}
                tabIndex={-1}
                className={`space-y-3 rounded-xl ${
                  errors.proof
                    ? "ring-2 ring-red-500 ring-offset-4 ring-offset-white"
                    : ""
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex w-full items-center gap-3 rounded-xl border-2 border-dashed px-4 py-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    errors.proof
                      ? "border-red-400 bg-red-50/40"
                      : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-blue-600 ring-1 ring-slate-200">
                    <Upload className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900">
                      Add receipt screenshots
                    </span>
                    <span className="block text-xs text-slate-500">
                      Images only. You can select more than one.
                    </span>
                  </span>
                </button>

                {proofItems.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {proofItems.map((item, i) => (
                      <div
                        key={`${item.url}-${i}`}
                        className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.url}
                          alt={`Proof ${i + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label={`Remove proof ${i + 1}`}
                          onClick={() => handleRemoveProof(i)}
                          className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {errors.proof && (
                  <p className="text-xs text-red-600">{errors.proof}</p>
                )}
              </div>
            </FormSection>

            {/* Sticky footer: total stays visible while scrolling the form */}
            <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-between gap-3 rounded-b-2xl border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Total amount</p>
                <p className="truncate text-base font-semibold tabular-nums text-slate-900">
                  {formatCurrency(values.amount || 0)}
                </p>
              </div>
              <Button
                type="submit"
                disabled={saving}
                className="h-11 flex-1 bg-gradient-to-r from-blue-600 to-purple-600 font-semibold text-white hover:from-blue-700 hover:to-purple-700 sm:flex-none sm:px-8"
              >
                {saving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                {saving ? "Sending…" : "Send request"}
              </Button>
            </div>
          </form>
        </Card>

        {/* ── Summary + my requests ── */}
        <div className="order-2 min-w-0 space-y-5 xl:order-1">
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["pending", Clock, "text-amber-600", "bg-amber-50"],
                ["approved", CheckCircle2, "text-emerald-600", "bg-emerald-50"],
                ["rejected", XCircle, "text-rose-600", "bg-rose-50"],
              ] as const
            ).map(([status, Icon, iconColor, iconBg]) => (
              <Card
                key={status}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}
                  >
                    <Icon className={`h-5 w-5 ${iconColor}`} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">
                      {STATUS_LABEL[status]}
                    </p>
                    <p className="text-lg font-semibold tabular-nums text-slate-900">
                      {stats[status].count}
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        {formatCurrency(stats[status].total)}
                      </span>
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <h2 className="font-semibold text-slate-900">
                My requests{" "}
                <span className="font-normal text-slate-500">
                  ({myRequests.length})
                </span>
              </h2>
              <div className="flex items-center gap-1.5">
                {(["all", "pending", "approved", "rejected"] as const).map(
                  (key) => (
                    <Button
                      key={key}
                      type="button"
                      size="sm"
                      variant={filter === key ? "default" : "outline"}
                      onClick={() => setFilter(key)}
                      className={
                        filter === key
                          ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700"
                          : ""
                      }
                    >
                      {key === "all" ? "All" : STATUS_LABEL[key]}
                    </Button>
                  ),
                )}
              </div>
            </div>

            {myRequests.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500">
                {loadingMine
                  ? "Loading…"
                  : mine.length === 0
                    ? "You have no reimbursement requests yet. Use the form to send one."
                    : "No requests match this filter."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {myRequests.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-medium text-slate-900"
                        title={getPurposeDisplay(r)}
                      >
                        {getPurposeDisplay(r)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatDate(r.expense_date)} · {r.id}
                        {r.proof?.length
                          ? ` · ${r.proof.length} proof${r.proof.length > 1 ? "s" : ""}`
                          : ""}
                      </p>
                      {r.admin_remarks && (
                        <p className="mt-1 rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-600">
                          Remarks: {r.admin_remarks}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={r.status} />
                      <span className="text-sm font-semibold tabular-nums text-slate-900">
                        {formatCurrency(Number(r.amount) || 0)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {loadingMine && myRequests.length > 0 && (
              <div className="flex items-center justify-center gap-2 border-t border-slate-100 p-4 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Refreshing
              </div>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
