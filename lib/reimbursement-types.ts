// ---------------------------------------------------------------------------
// Shared types, constants & formatters for the Reimbursement module.
// Place at: lib/reimbursement-types.ts
// ---------------------------------------------------------------------------

export type ReimbursementStatus = "pending" | "approved" | "rejected";

export type PurposeCategory =
  | "transportation"
  | "office_expenses"
  | "personal"
  | "others";

export type TransportationType =
  | "client_viewing"
  | "move_in_process"
  | "move_out_process"
  | "contract_signing"
  | "unit_checking_inspection"
  | "site_visits"
  | "bank_transactions"
  | "government_office_transactions"
  | "document_delivery_pickup"
  | "parking_fees"
  | "toll_fees"
  | "van_gas"
  | "emergency_company_errands"
  | "mileage";

export type OfficeExpenseType =
  | "unit_202"
  | "unit_311"
  | "unit_303_305"
  | "abic_realty"
  | "infinitech_advertising"
  | "g_limit_studio"
  | "courier_shipping"
  | "tools_materials";

export type PersonalType = "medical_assistance" | "medicine" | "meals";

export interface Reimbursement {
  id: string;
  email: string;
  employee_name: string;
  expense_date: string;
  amount: number;
  purpose_category: PurposeCategory;
  transportation_types: TransportationType[];
  departure: string | null;
  destination: string | null;
  mileage_purpose: string | null;
  parking_purpose: string | null;
  distance_km: number | null;
  project_building_unit: string | null;
  office_expense_types: OfficeExpenseType[];
  personal_types: PersonalType[];
  personal_details: Partial<Record<PersonalType, string>>;
  other_description: string | null;
  proof: string[];
  status: ReimbursementStatus;
  admin_remarks: string | null;
  // Set when the money has been released (only possible once approved).
  released_at?: string | null;
  release_proof?: string[];
  release_group_id?: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Purpose metadata — mirrors the form's branching structure
// ---------------------------------------------------------------------------

export const PURPOSE_META: Record<PurposeCategory, { label: string }> = {
  transportation: { label: "Transportation" },
  office_expenses: { label: "Office Expenses" },
  personal: { label: "Personal" },
  others: { label: "Others (subject for Management Approval)" },
};

export const PURPOSE_ORDER: PurposeCategory[] = [
  "transportation",
  "office_expenses",
  "personal",
  "others",
];

// Fixed rate used to auto-compute the transportation Amount from Distance.
export const TRANSPORTATION_RATE_PER_KM = 15;

export const TRANSPORTATION_META: Record<
  TransportationType,
  {
    label: string;
    needsProjectUnit: boolean;
    needsDistance?: boolean;
    needsPurpose?: boolean;
  }
> = {
  client_viewing: { label: "Client Viewing", needsProjectUnit: true },
  move_in_process: { label: "Move-in process", needsProjectUnit: true },
  move_out_process: { label: "Move-out process", needsProjectUnit: true },
  contract_signing: { label: "Contract Signing", needsProjectUnit: true },
  unit_checking_inspection: {
    label: "Unit checking/inspection",
    needsProjectUnit: true,
  },
  site_visits: { label: "Site visits", needsProjectUnit: true },
  bank_transactions: {
    label: "Bank transactions",
    needsProjectUnit: false,
  },
  government_office_transactions: {
    label: "Government office transactions",
    needsProjectUnit: false,
  },
  document_delivery_pickup: {
    label: "Document delivery/pick-up",
    needsProjectUnit: false,
  },
  parking_fees: {
    label: "Parking fees",
    needsProjectUnit: false,
    needsPurpose: true,
  },
  toll_fees: {
    label: "Toll Fees",
    needsProjectUnit: false,
  },
  van_gas: {
    label: "Van Gas",
    needsProjectUnit: false,
  },
  emergency_company_errands: {
    label: "Emergency company errands",
    needsProjectUnit: false,
  },
  mileage: {
    label: "Mileage",
    needsProjectUnit: false,
    needsDistance: true,
  },
};

export const TRANSPORTATION_ORDER: TransportationType[] = [
  "client_viewing",
  "move_in_process",
  "move_out_process",
  "contract_signing",
  "unit_checking_inspection",
  "site_visits",
  "bank_transactions",
  "government_office_transactions",
  "document_delivery_pickup",
  "parking_fees",
  "toll_fees",
  "van_gas",
  "emergency_company_errands",
  "mileage",
];

export const OFFICE_EXPENSE_LABELS: Record<OfficeExpenseType, string> = {
  unit_202: "202",
  unit_311: "311",
  unit_303_305: "303 & 305",
  abic_realty: "ABIC Realty",
  infinitech_advertising: "Infinitech Advertising",
  g_limit_studio: "G-Limit Studio",
  courier_shipping: "Courier/shipping fees",
  tools_materials: "Tools or materials purchased for office use",
};

export const OFFICE_EXPENSE_ORDER: OfficeExpenseType[] = [
  "unit_202",
  "unit_311",
  "unit_303_305",
  "abic_realty",
  "infinitech_advertising",
  "g_limit_studio",
  "courier_shipping",
  "tools_materials",
];

export const PERSONAL_LABELS: Record<PersonalType, string> = {
  medical_assistance: "Medical Assistance",
  medicine: "Medicine",
  meals: "Meals (with prior approval)",
};

export const PERSONAL_ORDER: PersonalType[] = [
  "medical_assistance",
  "medicine",
  "meals",
];

export const PROJECT_UNIT_SUGGESTIONS = [
  "PMR Astra 204",
  "202",
  "311",
  "303 & 305",
];

export function isMileageEntry(r: Reimbursement): boolean {
  return (
    r.purpose_category === "transportation" &&
    (r.transportation_types ?? []).includes("mileage")
  );
}

export function isParkingFeesEntry(r: Reimbursement): boolean {
  return (
    r.purpose_category === "transportation" &&
    (r.transportation_types ?? []).includes("parking_fees")
  );
}

export function getPurposeDisplay(r: Reimbursement): string {
  const base = PURPOSE_META[r.purpose_category].label;

  // The backend may send null/undefined instead of [] — don't trust the TS
  // type at runtime.
  const transportationTypes = r.transportation_types ?? [];
  const officeExpenseTypes = r.office_expense_types ?? [];
  const personalTypes = r.personal_types ?? [];

  if (
    r.purpose_category === "transportation" &&
    transportationTypes.length > 0
  ) {
    const subLabels = transportationTypes
      .filter((t) => TRANSPORTATION_META[t])
      .map((t) => TRANSPORTATION_META[t].label)
      .join(", ");
    const needsProjectUnit = transportationTypes.some(
      (t) => TRANSPORTATION_META[t]?.needsProjectUnit,
    );
    const routeSuffix =
      r.departure && r.destination
        ? ` (${r.departure} → ${r.destination})`
        : "";
    const mileagePurposeSuffix = r.mileage_purpose
      ? ` — ${r.mileage_purpose}`
      : "";
    const parkingPurposeSuffix =
      transportationTypes.includes("parking_fees") && r.parking_purpose
        ? ` — ${r.parking_purpose}`
        : "";
    const distanceSuffix = r.distance_km ? ` [${r.distance_km} km]` : "";
    if (needsProjectUnit && r.project_building_unit) {
      return `${base} — ${subLabels} (${r.project_building_unit})${routeSuffix}${mileagePurposeSuffix}${parkingPurposeSuffix}${distanceSuffix}`;
    }
    return `${base} — ${subLabels}${routeSuffix}${mileagePurposeSuffix}${parkingPurposeSuffix}${distanceSuffix}`;
  }
  if (
    r.purpose_category === "office_expenses" &&
    officeExpenseTypes.length > 0
  ) {
    const subLabels = officeExpenseTypes
      .filter((t) => OFFICE_EXPENSE_LABELS[t])
      .map((t) => OFFICE_EXPENSE_LABELS[t])
      .join(", ");
    const descriptionSuffix = r.other_description
      ? `: ${r.other_description}`
      : "";
    return `${base} — ${subLabels}${descriptionSuffix}`;
  }
  if (r.purpose_category === "personal" && personalTypes.length > 0) {
    const subLabels = personalTypes
      .filter((t) => PERSONAL_LABELS[t])
      .map((t) => PERSONAL_LABELS[t])
      .join(", ");
    return `${base} — ${subLabels}`;
  }
  if (r.purpose_category === "others" && r.other_description) {
    return `${base}: ${r.other_description}`;
  }
  return base;
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

export const PAGE_SIZE = 10;

export const formatDate = (dateString: string) => {
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "2-digit",
  });
};

export const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(amount);

export const STATUS_BADGE_VARIANT: Record<
  ReimbursementStatus,
  "default" | "destructive" | "secondary"
> = {
  pending: "secondary",
  approved: "default",
  rejected: "destructive",
};

// ---------------------------------------------------------------------------
// Form values shape
// ---------------------------------------------------------------------------

export type ReimbursementFormValues = Omit<
  Reimbursement,
  | "id"
  | "created_at"
  | "status"
  | "admin_remarks"
  | "released_at"
  | "release_proof"
  | "release_group_id"
>;

export const EMPTY_FORM: ReimbursementFormValues = {
  email: "",
  employee_name: "",
  expense_date: new Date().toISOString().slice(0, 10),
  amount: 0,
  purpose_category: "transportation",
  transportation_types: [],
  departure: "",
  destination: "",
  mileage_purpose: "",
  parking_purpose: "",
  distance_km: null,
  project_building_unit: "",
  office_expense_types: [],
  personal_types: [],
  personal_details: {},
  other_description: "",
  proof: [],
};
