"use client";

// Place at: components/reimbursement/purpose-tree-field.tsx
// Requires: components/ui/input, label, textarea and lib/utils (cn).

import {
  Briefcase,
  Car,
  Check,
  HeartPulse,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  OFFICE_EXPENSE_LABELS,
  OFFICE_EXPENSE_ORDER,
  PERSONAL_LABELS,
  PERSONAL_ORDER,
  PURPOSE_ORDER,
  TRANSPORTATION_META,
  TRANSPORTATION_ORDER,
  TRANSPORTATION_RATE_PER_KM,
  type OfficeExpenseType,
  type PersonalType,
  type PurposeCategory,
  type TransportationType,
} from "@/lib/reimbursement-types";

const Required = () => <span className="text-red-500">*</span>;

// Each Purpose gets an icon and a one-line hint, so the label can stay short
// ("Transportation" no longer gets clipped) and the choice explains itself.
const PURPOSE_CARDS: Record<
  PurposeCategory,
  { label: string; hint: string; icon: LucideIcon }
> = {
  transportation: {
    label: "Transportation",
    hint: "Trips, tolls, parking, mileage",
    icon: Car,
  },
  office_expenses: {
    label: "Office Expenses",
    hint: "Units, supplies, courier",
    icon: Briefcase,
  },
  personal: {
    label: "Personal",
    hint: "Medical, medicine, meals",
    icon: HeartPulse,
  },
  others: {
    label: "Others",
    hint: "Needs management approval",
    icon: MoreHorizontal,
  },
};

// Every sub-field the parent's validate() can flag has its own key. The
// parent owns the error messages and refs; this component only reads them.
export type PurposeErrorKey =
  | "transportation_types"
  | "departure"
  | "destination"
  | "mileage_purpose"
  | "parking_purpose"
  | "distance_km"
  | "project_building_unit"
  | "office_expense_types"
  | "personal_types"
  | "other_description";

export type PurposeErrors = Partial<Record<PurposeErrorKey, string>>;
export type PurposeFieldRefs = Partial<
  Record<PurposeErrorKey, React.RefObject<HTMLElement>>
>;

export interface PurposeTreeValue {
  purpose_category: PurposeCategory;
  transportation_types: TransportationType[];
  departure: string | null;
  destination: string | null;
  mileage_purpose: string | null;
  parking_purpose: string | null;
  distance_km: number | null;
  amount: number;
  project_building_unit: string | null;
  office_expense_types: OfficeExpenseType[];
  personal_types: PersonalType[];
  personal_details: Partial<Record<PersonalType, string>>;
  other_description: string | null;
}

interface PurposeTreeFieldProps {
  value: PurposeTreeValue;
  onChange: (patch: Partial<PurposeTreeValue>) => void;
  errors?: PurposeErrors;
  fieldRefs?: PurposeFieldRefs;
}

const errInput = "border-red-500 focus-visible:ring-red-500";
const subLabel = "text-xs font-medium text-slate-600";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-red-600">{message}</p>;
}

// Follow-up fields that belong to the card above them: a blue rule on the
// left plus a light tint, instead of a floating box.
function NestedField({ children }: { children: React.ReactNode }) {
  return (
    <div className="col-span-full -mt-1 mb-1 ml-3 rounded-r-lg border-l-2 border-blue-500 bg-blue-50/60 p-3">
      {children}
    </div>
  );
}

// Single-select card for the 4 Purpose options (2x2 grid).
function PurposeCard({
  label,
  hint,
  icon: Icon,
  selected,
  onClick,
}: {
  label: string;
  hint: string;
  icon: LucideIcon;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
        selected
          ? "border-blue-600 bg-blue-50"
          : "border-slate-200 bg-white hover:border-slate-300",
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
          selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500",
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block text-sm text-slate-900",
            selected ? "font-semibold" : "font-medium",
          )}
        >
          {label}
        </span>
        <span className="block text-xs leading-snug text-slate-500">
          {hint}
        </span>
      </span>
    </button>
  );
}

// Multi-select card (checkbox) for the Type lists. `error` paints an
// unselected card red when the whole group is missing a selection.
function CheckboxCard({
  label,
  selected,
  error,
  onClick,
}: {
  label: string;
  selected: boolean;
  error?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      aria-invalid={!!error && !selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
        selected
          ? "border-blue-600 bg-blue-50 font-medium text-slate-900"
          : error
            ? "border-red-400 bg-white text-slate-800 hover:border-red-500"
            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300",
      )}
    >
      <span
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
          selected
            ? "border-blue-600 bg-blue-600"
            : error
              ? "border-red-400"
              : "border-slate-300",
        )}
      >
        {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
      </span>
      <span className="min-w-0 leading-snug">{label}</span>
    </button>
  );
}

// A titled block under the Purpose cards. The grid is auto-fill, so it uses
// as many columns as the container actually has room for (1 on a phone,
// 2 in the desktop form column) instead of guessing from the viewport.
function BelowSection({
  label,
  required,
  hint,
  selectedCount,
  grid,
  error,
  errorMessage,
  sectionRef,
  children,
}: {
  label?: string;
  required?: boolean;
  hint?: string;
  selectedCount?: number;
  grid?: boolean;
  error?: boolean;
  errorMessage?: string;
  sectionRef?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={sectionRef as React.RefObject<HTMLDivElement>}
      tabIndex={error ? -1 : undefined}
      className={cn(
        "space-y-2.5",
        error &&
          "rounded-lg ring-2 ring-red-500 ring-offset-4 ring-offset-white",
      )}
    >
      {label && (
        <div className="flex items-center justify-between gap-2">
          <Label className="text-sm font-medium text-slate-800">
            {label} {required && <Required />}
            {hint && (
              <span className="ml-1.5 text-xs font-normal text-slate-500">
                {hint}
              </span>
            )}
          </Label>
          {!!selectedCount && (
            <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white">
              {selectedCount} selected
            </span>
          )}
        </div>
      )}
      <div
        className={cn(
          grid
            ? "grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2"
            : "space-y-2",
        )}
      >
        {children}
      </div>
      <FieldError message={errorMessage} />
    </div>
  );
}

const ProjectUnitInput = ({
  value,
  onChange,
  error,
  fieldRef,
}: {
  value: string | null;
  onChange: (v: string) => void;
  error?: string;
  fieldRef?: React.RefObject<HTMLElement>;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor="project_building_unit" className={subLabel}>
      Project/Building/Unit (Example: PMR Astra 204) <Required />
    </Label>
    <Input
      id="project_building_unit"
      ref={fieldRef as React.RefObject<HTMLInputElement>}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      placeholder="PMR Astra 204"
      aria-invalid={!!error}
      className={error ? errInput : undefined}
    />
    <FieldError message={error} />
  </div>
);

// Single free-text "Purpose" for "Parking fees", collected once at the end of
// the Type list like Project/Building/Unit.
const ParkingPurposeInput = ({
  value,
  onChange,
  error,
  fieldRef,
}: {
  value: string | null;
  onChange: (v: string) => void;
  error?: string;
  fieldRef?: React.RefObject<HTMLElement>;
}) => (
  <div className="space-y-1.5">
    <Label htmlFor="parking_purpose" className={subLabel}>
      Parking purpose <Required />
    </Label>
    <Input
      id="parking_purpose"
      ref={fieldRef as React.RefObject<HTMLInputElement>}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      placeholder="e.g. Client meeting at BGC"
      aria-invalid={!!error}
      className={error ? errInput : undefined}
    />
    <FieldError message={error} />
  </div>
);

// Mileage block: route on one row, trip purpose, then Distance next to the
// locked Amount it produces.
const DistanceAmountInput = ({
  departure,
  destination,
  mileagePurpose,
  distanceKm,
  amount,
  errors,
  fieldRefs,
  onDepartureChange,
  onDestinationChange,
  onMileagePurposeChange,
  onDistanceChange,
}: {
  departure: string | null;
  destination: string | null;
  mileagePurpose: string | null;
  distanceKm: number | null;
  amount: number;
  errors?: PurposeErrors;
  fieldRefs?: PurposeFieldRefs;
  onDepartureChange: (v: string) => void;
  onDestinationChange: (v: string) => void;
  onMileagePurposeChange: (v: string) => void;
  onDistanceChange: (raw: string) => void;
}) => {
  const errClass = (hasError: boolean) => (hasError ? errInput : undefined);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="departure" className={subLabel}>
          Departure <Required />
        </Label>
        <Input
          id="departure"
          ref={fieldRefs?.departure as React.RefObject<HTMLInputElement>}
          value={departure ?? ""}
          onChange={(e) => onDepartureChange(e.target.value)}
          placeholder="e.g. Head Office"
          aria-invalid={!!errors?.departure}
          className={errClass(!!errors?.departure)}
        />
        <FieldError message={errors?.departure} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="destination" className={subLabel}>
          Destination <Required />
        </Label>
        <Input
          id="destination"
          ref={fieldRefs?.destination as React.RefObject<HTMLInputElement>}
          value={destination ?? ""}
          onChange={(e) => onDestinationChange(e.target.value)}
          placeholder="e.g. Client Site"
          aria-invalid={!!errors?.destination}
          className={errClass(!!errors?.destination)}
        />
        <FieldError message={errors?.destination} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="mileage_purpose" className={subLabel}>
          Trip purpose <Required />
        </Label>
        <Input
          id="mileage_purpose"
          ref={fieldRefs?.mileage_purpose as React.RefObject<HTMLInputElement>}
          value={mileagePurpose ?? ""}
          onChange={(e) => onMileagePurposeChange(e.target.value)}
          placeholder="e.g. Client meeting"
          aria-invalid={!!errors?.mileage_purpose}
          className={errClass(!!errors?.mileage_purpose)}
        />
        <FieldError message={errors?.mileage_purpose} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="distance_km" className={subLabel}>
          Distance (km) <Required />
        </Label>
        <Input
          id="distance_km"
          ref={fieldRefs?.distance_km as React.RefObject<HTMLInputElement>}
          type="number"
          min={0}
          step="0.1"
          value={distanceKm ?? ""}
          onChange={(e) => onDistanceChange(e.target.value)}
          placeholder="e.g. 12"
          aria-invalid={!!errors?.distance_km}
          className={errClass(!!errors?.distance_km)}
        />
        <FieldError message={errors?.distance_km} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mileage_amount" className={subLabel}>
          Amount (auto)
        </Label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
            ₱
          </span>
          <Input
            id="mileage_amount"
            type="number"
            value={amount || ""}
            placeholder="0.00"
            disabled
            readOnly
            className="cursor-not-allowed bg-slate-100 pl-7 opacity-80"
          />
        </div>
      </div>
      <p className="text-xs text-slate-500 sm:col-span-2">
        ₱{TRANSPORTATION_RATE_PER_KM.toFixed(2)} per km. The amount is computed
        from the distance and can't be edited.
      </p>
    </div>
  );
};

const PERSONAL_DETAILS_LABEL: Partial<Record<PersonalType, string>> = {
  meals: "Approver",
};

const PERSONAL_DETAILS_PLACEHOLDER: Partial<Record<PersonalType, string>> = {
  medical_assistance: "e.g. clinic name or reason for visit",
  medicine: "e.g. prescribed medicine or pharmacy",
  meals: "e.g. name of the approver",
};

export function PurposeTreeField({
  value,
  onChange,
  errors,
  fieldRefs,
}: PurposeTreeFieldProps) {
  const selectCategory = (category: PurposeCategory) => {
    if (category === value.purpose_category) return;
    onChange({
      purpose_category: category,
      transportation_types: [],
      departure: "",
      destination: "",
      mileage_purpose: "",
      parking_purpose: "",
      distance_km: null,
      // Leaving Transportation means Amount is no longer auto-computed.
      amount: 0,
      project_building_unit: "",
      office_expense_types: [],
      personal_types: [],
      personal_details: {},
      other_description: "",
    });
  };

  const toggleTransportationType = (type: TransportationType) => {
    const has = value.transportation_types.includes(type);
    const next = has
      ? value.transportation_types.filter((t) => t !== type)
      : [...value.transportation_types, type];

    // Unchecking Mileage / Parking fees clears their stale data.
    const clearingDistance = has && TRANSPORTATION_META[type]?.needsDistance;
    const clearingPurpose = has && TRANSPORTATION_META[type]?.needsPurpose;

    onChange({
      transportation_types: next,
      ...(clearingDistance
        ? {
            departure: "",
            destination: "",
            mileage_purpose: "",
            distance_km: null,
            amount: 0,
          }
        : {}),
      ...(clearingPurpose ? { parking_purpose: "" } : {}),
    });
  };

  const toggleOfficeExpenseType = (type: OfficeExpenseType) => {
    const has = value.office_expense_types.includes(type);
    const next = has
      ? value.office_expense_types.filter((t) => t !== type)
      : [...value.office_expense_types, type];
    onChange({ office_expense_types: next });
  };

  const togglePersonalType = (type: PersonalType) => {
    const has = value.personal_types.includes(type);
    const next = has
      ? value.personal_types.filter((t) => t !== type)
      : [...value.personal_types, type];
    const nextDetails = { ...value.personal_details };
    if (has) delete nextDetails[type];
    onChange({ personal_types: next, personal_details: nextDetails });
  };

  const setPersonalDetail = (type: PersonalType, text: string) => {
    onChange({
      personal_details: { ...value.personal_details, [type]: text },
    });
  };

  // Distance drives Amount, rounded to 2 decimals to avoid float noise.
  const handleDistanceChange = (raw: string) => {
    const distance = raw === "" ? null : Number(raw);
    onChange({
      distance_km: distance,
      amount:
        distance !== null && distance > 0
          ? Number((distance * TRANSPORTATION_RATE_PER_KM).toFixed(2))
          : 0,
    });
  };

  const needsProjectUnit = value.transportation_types.some(
    (t) => TRANSPORTATION_META[t]?.needsProjectUnit,
  );
  const isParkingFeesSelected = value.transportation_types.some(
    (t) => TRANSPORTATION_META[t]?.needsPurpose,
  );

  return (
    <div className="space-y-4">
      {/* The section heading ("Purpose *") is rendered by the parent form. */}
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
        {PURPOSE_ORDER.map((category) => {
          const card = PURPOSE_CARDS[category];
          return (
            <PurposeCard
              key={category}
              label={card.label}
              hint={card.hint}
              icon={card.icon}
              selected={value.purpose_category === category}
              onClick={() => selectCategory(category)}
            />
          );
        })}
      </div>

      {/* Transportation -> Type (checkboxes). Mileage nests its own block;
          Parking purpose and Project/Unit are shared fields at the end. */}
      {value.purpose_category === "transportation" && (
        <BelowSection
          label="Type"
          required
          hint="Select all that apply"
          selectedCount={value.transportation_types.length}
          grid
          error={!!errors?.transportation_types}
          errorMessage={errors?.transportation_types}
          sectionRef={fieldRefs?.transportation_types}
        >
          {TRANSPORTATION_ORDER.map((type) => {
            const meta = TRANSPORTATION_META[type];
            const selected = value.transportation_types.includes(type);
            return (
              <div key={type} className="contents">
                <CheckboxCard
                  label={meta.label}
                  selected={selected}
                  error={!!errors?.transportation_types}
                  onClick={() => toggleTransportationType(type)}
                />
                {selected && meta.needsDistance && (
                  <NestedField>
                    <DistanceAmountInput
                      departure={value.departure}
                      destination={value.destination}
                      mileagePurpose={value.mileage_purpose}
                      distanceKm={value.distance_km}
                      amount={value.amount}
                      errors={errors}
                      fieldRefs={fieldRefs}
                      onDepartureChange={(v) => onChange({ departure: v })}
                      onDestinationChange={(v) => onChange({ destination: v })}
                      onMileagePurposeChange={(v) =>
                        onChange({ mileage_purpose: v })
                      }
                      onDistanceChange={handleDistanceChange}
                    />
                  </NestedField>
                )}
              </div>
            );
          })}
          {isParkingFeesSelected && (
            <NestedField>
              <ParkingPurposeInput
                value={value.parking_purpose}
                onChange={(v) => onChange({ parking_purpose: v })}
                error={errors?.parking_purpose}
                fieldRef={fieldRefs?.parking_purpose}
              />
            </NestedField>
          )}
          {needsProjectUnit && (
            <NestedField>
              <ProjectUnitInput
                value={value.project_building_unit}
                onChange={(v) => onChange({ project_building_unit: v })}
                error={errors?.project_building_unit}
                fieldRef={fieldRefs?.project_building_unit}
              />
            </NestedField>
          )}
        </BelowSection>
      )}

      {/* Office Expenses -> Type + required Description (other_description) */}
      {value.purpose_category === "office_expenses" && (
        <>
          <BelowSection
            label="Type"
            required
            hint="Select all that apply"
            selectedCount={value.office_expense_types.length}
            grid
            error={!!errors?.office_expense_types}
            errorMessage={errors?.office_expense_types}
            sectionRef={fieldRefs?.office_expense_types}
          >
            {OFFICE_EXPENSE_ORDER.map((type) => (
              <CheckboxCard
                key={type}
                label={OFFICE_EXPENSE_LABELS[type]}
                selected={value.office_expense_types.includes(type)}
                error={!!errors?.office_expense_types}
                onClick={() => toggleOfficeExpenseType(type)}
              />
            ))}
          </BelowSection>

          <div className="space-y-1.5">
            <Label htmlFor="office_expense_description" className={subLabel}>
              What is this expense for? <Required />
            </Label>
            <Input
              id="office_expense_description"
              ref={
                fieldRefs?.other_description as React.RefObject<HTMLInputElement>
              }
              value={value.other_description ?? ""}
              onChange={(e) => onChange({ other_description: e.target.value })}
              placeholder="Short description"
              aria-invalid={!!errors?.other_description}
              className={errors?.other_description ? errInput : undefined}
            />
            <FieldError message={errors?.other_description} />
          </div>
        </>
      )}

      {/* Personal -> Type, each selected type gets its own detail field */}
      {value.purpose_category === "personal" && (
        <BelowSection
          label="Type"
          required
          hint="Select all that apply"
          selectedCount={value.personal_types.length}
          grid
          error={!!errors?.personal_types}
          errorMessage={errors?.personal_types}
          sectionRef={fieldRefs?.personal_types}
        >
          {PERSONAL_ORDER.map((type) => {
            const selected = value.personal_types.includes(type);
            return (
              <div key={type} className="contents">
                <CheckboxCard
                  label={PERSONAL_LABELS[type]}
                  selected={selected}
                  error={!!errors?.personal_types}
                  onClick={() => togglePersonalType(type)}
                />
                {selected && (
                  <NestedField>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`personal_details_${type}`}
                        className={subLabel}
                      >
                        {PERSONAL_DETAILS_LABEL[type] ||
                          "Additional details (optional)"}
                      </Label>
                      <Input
                        id={`personal_details_${type}`}
                        value={value.personal_details[type] ?? ""}
                        onChange={(e) =>
                          setPersonalDetail(type, e.target.value)
                        }
                        placeholder={
                          PERSONAL_DETAILS_PLACEHOLDER[type] ||
                          "Add any relevant details"
                        }
                      />
                    </div>
                  </NestedField>
                )}
              </div>
            );
          })}
        </BelowSection>
      )}

      {/* Others -> Description, no Type list */}
      {value.purpose_category === "others" && (
        <div className="space-y-1.5">
          <Label htmlFor="other_description" className={subLabel}>
            Describe the expense (subject for Management Approval) <Required />
          </Label>
          <Textarea
            id="other_description"
            ref={
              fieldRefs?.other_description as React.RefObject<HTMLTextAreaElement>
            }
            value={value.other_description ?? ""}
            onChange={(e) => onChange({ other_description: e.target.value })}
            placeholder="Describe the expense..."
            rows={4}
            aria-invalid={!!errors?.other_description}
            className={cn(
              "min-h-[100px] resize-y bg-white",
              errors?.other_description && errInput,
            )}
          />
          <FieldError message={errors?.other_description} />
        </div>
      )}
    </div>
  );
}
