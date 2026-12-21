"use client";

// app/admin/reimbursements/page.tsx
//
// Admin side of Reimbursements: review, approve/reject (with remarks),
// release (proof of release required) and delete requests, plus a Logs tab.
// Self-contained on purpose: it only needs Button, Card and Input from
// components/ui, the types file (lib/reimbursement-types.ts) and
// components/reimbursement-logs.tsx.
//
// Tick the checkboxes, then:
//   - "Approve all" / "Reject all"  -> bulk decision on the selected PENDING rows
//   - "Release all"                 -> ONE proof of release for the selected APPROVED rows
//   - "Export Excel" / "Print / PDF"-> Liquidation Form (lib/liquidation-export.ts, needs `npm i exceljs`)
//
// Rows released together share a `release_group_id`, so the table shows them
// side by side under one group header with the shared proof.
//
// After a successful approve/reject, the EMPLOYEE is notified by email through
// /api/admin/reimbursements/decision-notify.
//
// NOTE: add `release_group_id?: string | null;` to the Reimbursement type in
// lib/reimbursement-types.ts.

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  HandCoins,
  History,
  ImagePlus,
  Loader2,
  Paperclip,
  Printer,
  Receipt,
  Search,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import ReimbursementLogs from "@/components/reimbursement-logs";
import {
  exportLiquidationXlsx,
  printLiquidation,
} from "@/lib/liquidation-export";
import {
  PAGE_SIZE,
  PERSONAL_LABELS,
  PERSONAL_ORDER,
  formatCurrency,
  formatDate,
  getPurposeDisplay,
  isMileageEntry,
  isParkingFeesEntry,
  type Reimbursement,
  type ReimbursementStatus,
} from "@/lib/reimbursement-types";

/* ============================================================================
 * HELPERS
 * ========================================================================== */

const API_BASE = "/api/admin/reimbursements";

// Next.js route that emails the employee (app/api/admin/reimbursements/decision-notify/route.ts)
const DECISION_NOTIFY_ENDPOINT = "/api/admin/reimbursements/decision-notify";

const MAX_RELEASE_PROOF = 5;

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

function newGroupId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `grp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// A request belongs to a "released together" group only when it is released
// AND carries a group id.
const groupKeyOf = (r: Reimbursement) =>
  r.released_at && r.release_group_id ? r.release_group_id : null;

// Each group gets its own color so neighbouring groups don't blend together.
// Full class names on purpose (Tailwind can't see dynamically built ones).
const GROUP_COLORS = [
  {
    row: "bg-sky-50",
    header: "bg-sky-100",
    border: "border-sky-500",
    text: "text-sky-900",
    pill: "bg-sky-500",
  },
  {
    row: "bg-violet-50",
    header: "bg-violet-100",
    border: "border-violet-500",
    text: "text-violet-900",
    pill: "bg-violet-500",
  },
  {
    row: "bg-emerald-50",
    header: "bg-emerald-100",
    border: "border-emerald-500",
    text: "text-emerald-900",
    pill: "bg-emerald-500",
  },
  {
    row: "bg-amber-50",
    header: "bg-amber-100",
    border: "border-amber-500",
    text: "text-amber-900",
    pill: "bg-amber-500",
  },
  {
    row: "bg-rose-50",
    header: "bg-rose-100",
    border: "border-rose-500",
    text: "text-rose-900",
    pill: "bg-rose-500",
  },
  {
    row: "bg-teal-50",
    header: "bg-teal-100",
    border: "border-teal-500",
    text: "text-teal-900",
    pill: "bg-teal-500",
  },
];

const groupLabel = (i: number) => `Group ${String.fromCharCode(65 + (i % 26))}`;

// Puts rows of the same group next to each other (at the position of the
// first member) while keeping the existing order of everything else.
function clusterByGroup(rows: Reimbursement[]) {
  const groups = new Map<string, Reimbursement[]>();
  rows.forEach((r) => {
    const k = groupKeyOf(r);
    if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
  });
  const placed = new Set<string>();
  const out: Reimbursement[] = [];
  rows.forEach((r) => {
    const k = groupKeyOf(r);
    if (!k) {
      out.push(r);
      return;
    }
    if (placed.has(k)) return;
    placed.add(k);
    out.push(...groups.get(k)!);
  });
  return out;
}

const sumAmount = (rows: Reimbursement[]) =>
  rows.reduce((sum, r) => sum + Number(r.amount), 0);

type StatusFilter = "all" | ReimbursementStatus;
type SortKey = "employee_name" | "expense_date" | "amount";
type DecisionAction = "approved" | "rejected";
type Tab = "requests" | "logs";

const TABS: { key: Tab; label: string; icon: typeof Receipt }[] = [
  { key: "requests", label: "Requests", icon: Receipt },
  { key: "logs", label: "Logs", icon: History },
];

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

const primaryButton =
  "bg-gradient-to-r from-blue-600 to-purple-600 font-semibold text-white hover:from-blue-700 hover:to-purple-700";

function StatusBadge({
  status,
  released,
}: {
  status: ReimbursementStatus;
  released?: boolean;
}) {
  // "Released" is an approved request that already has its proof of release.
  if (status === "approved" && released) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-inset ring-sky-600/20">
        <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
        Released
      </span>
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

function SelectBox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-blue-600"
    />
  );
}

// Small self-made modal so this page needs no Dialog component.
function Modal({
  open,
  onClose,
  title,
  description,
  wide,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  wide?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${
          wide ? "sm:max-w-2xl" : "sm:max-w-md"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && (
              <p className="mt-0.5 text-sm text-slate-500">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-5 py-3 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <div className="mt-0.5 text-sm text-slate-900">{children}</div>
    </div>
  );
}

// Thumbnails of the proof shared by a released group.
function SharedProofThumbs({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null;
  return (
    <div className="flex gap-1">
      {urls.map((url, i) => (
        <a
          key={`${url}-${i}`}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block h-8 w-8 overflow-hidden rounded border border-sky-200 bg-white"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={`Shared proof ${i + 1}`}
            className="h-full w-full object-cover"
          />
        </a>
      ))}
    </div>
  );
}

function RowActions({
  item,
  busy,
  withLabels,
  onView,
  onDecide,
  onRelease,
  onDelete,
}: {
  item: Reimbursement;
  busy: { id: string; action: DecisionAction } | null;
  withLabels?: boolean;
  onView: () => void;
  onDecide: (action: DecisionAction) => void;
  onRelease: () => void;
  onDelete: () => void;
}) {
  const updating = busy?.id === item.id;

  const btn = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    opts?: { disabled?: boolean; className?: string },
  ) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={opts?.disabled}
      className={`${withLabels ? "h-9 flex-1 gap-1.5" : "h-8 w-8 p-0"} ${opts?.className ?? ""}`}
    >
      {icon}
      {withLabels && <span>{label}</span>}
    </Button>
  );

  return (
    <div className={`flex items-center gap-1 ${withLabels ? "flex-wrap" : ""}`}>
      {btn("View", <Eye className="h-4 w-4 text-blue-600" />, onView)}
      {item.status === "pending" && (
        <>
          {btn(
            "Approve",
            updating && busy?.action === "approved" ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            ) : (
              <Check className="h-4 w-4 text-emerald-600" />
            ),
            () => onDecide("approved"),
            { disabled: updating },
          )}
          {btn(
            "Reject",
            updating && busy?.action === "rejected" ? (
              <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
            ) : (
              <X className="h-4 w-4 text-rose-600" />
            ),
            () => onDecide("rejected"),
            { disabled: updating },
          )}
        </>
      )}
      {item.status === "approved" &&
        !item.released_at &&
        btn(
          "Release",
          <HandCoins className="h-4 w-4 text-blue-600" />,
          onRelease,
          { disabled: updating },
        )}
      {btn("Delete", <Trash2 className="h-4 w-4 text-rose-600" />, onDelete, {
        disabled: updating,
      })}
    </div>
  );
}

/* ============================================================================
 * PAGE
 * ========================================================================== */

export default function ReimbursementAdminPage() {
  const [tab, setTab] = useState<Tab>("requests");

  const [all, setAll] = useState<Reimbursement[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sort, setSort] = useState<{
    key: SortKey;
    dir: "asc" | "desc";
  } | null>(null);
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [viewing, setViewing] = useState<Reimbursement | null>(null);
  const [decision, setDecision] = useState<{
    item: Reimbursement;
    action: DecisionAction;
  } | null>(null);
  const [remarks, setRemarks] = useState("");
  const [toDelete, setToDelete] = useState<Reimbursement | null>(null);
  const [busy, setBusy] = useState<{
    id: string;
    action: DecisionAction;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk approve / reject (snapshot of the targets so the modal stays stable
  // while the list updates underneath it)
  const [bulkDecision, setBulkDecision] = useState<{
    action: DecisionAction;
    items: Reimbursement[];
  } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Release (proof of release is required). One or many requests share the
  // same uploaded proof.
  const [releasing, setReleasing] = useState<Reimbursement[] | null>(null);
  const [releaseFiles, setReleaseFiles] = useState<File[]>([]);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const releasePreviews = useMemo(
    () => releaseFiles.map((f) => URL.createObjectURL(f)),
    [releaseFiles],
  );
  useEffect(
    () => () => releasePreviews.forEach((u) => URL.revokeObjectURL(u)),
    [releasePreviews],
  );

  const tableRef = useRef<HTMLDivElement>(null);

  /* ── load ── */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await readJson<{ data: Reimbursement[] }>(
        await adminFetch(API_BASE, { cache: "no-store" }),
      );
      setAll(data.data);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn't load reimbursements.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── filter, sort, cluster, paginate ── */
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = all.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.employee_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        getPurposeDisplay(r).toLowerCase().includes(q)
      );
    });
    if (!sort) return clusterByGroup(rows);
    const sorted = [...rows].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv));
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return clusterByGroup(sorted);
  }, [all, search, statusFilter, sort]);

  // groupId -> every (filtered) member, used for the group header totals.
  const groupMembers = useMemo(() => {
    const map = new Map<string, Reimbursement[]>();
    filtered.forEach((r) => {
      const k = groupKeyOf(r);
      if (k) map.set(k, [...(map.get(k) ?? []), r]);
    });
    return map;
  }, [filtered]);

  // groupId -> index (order of first appearance), so a group keeps its color
  // and letter across pages.
  const groupIndex = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach((r) => {
      const k = groupKeyOf(r);
      if (k && !map.has(k)) map.set(k, map.size);
    });
    return map;
  }, [filtered]);

  const lastPage = showAll
    ? 1
    : Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageSafe = Math.min(page, lastPage);
  const pageItems = showAll
    ? filtered
    : filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);
  const fromRow =
    filtered.length === 0 ? 0 : showAll ? 1 : (pageSafe - 1) * PAGE_SIZE + 1;
  const toRow = showAll
    ? filtered.length
    : Math.min(pageSafe * PAGE_SIZE, filtered.length);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, showAll, sort]);

  // Selection doesn't carry over to a different status filter.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [statusFilter]);

  const toggleSort = (key: SortKey) =>
    setSort((prev) =>
      !prev || prev.key !== key
        ? { key, dir: "asc" }
        : prev.dir === "asc"
          ? { key, dir: "desc" }
          : null,
    );

  /* ── selection ── */
  const selectedItems = useMemo(
    () => all.filter((r) => selectedIds.has(r.id)),
    [all, selectedIds],
  );
  const selectedTotal = sumAmount(selectedItems);
  const pageSelected = pageItems.filter((r) => selectedIds.has(r.id)).length;

  // What the bulk buttons can act on, out of the checked rows.
  const selectedPending = selectedItems.filter((r) => r.status === "pending");
  const selectedReleasable = selectedItems.filter(
    (r) => r.status === "approved" && !r.released_at,
  );

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const togglePage = (checked: boolean) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      pageItems.forEach((r) => (checked ? next.add(r.id) : next.delete(r.id)));
      return next;
    });

  /* ── email notification to the employee ── */
  // Fire-and-forget: the status is already saved, so a failed email only shows
  // a warning and never rolls back the approval/rejection. Only the ID is sent;
  // the server reads the recipient, status and remarks from the saved record.
  const sendDecisionEmail = async (id: string) => {
    try {
      const response = await adminFetch(DECISION_NOTIFY_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      await readJson(response);
      toast.success("Employee notified by email.");
    } catch (error) {
      toast(
        error instanceof Error && error.message
          ? `Status saved, but the email to the employee failed: ${error.message}`
          : "Status saved, but the email to the employee couldn't be sent.",
        { icon: "⚠️" },
      );
    }
  };

  // Same as above but silent (used by bulk actions, which show one summary toast).
  const notifyDecisionQuiet = async (id: string) => {
    try {
      await readJson(
        await adminFetch(DECISION_NOTIFY_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        }),
      );
      return true;
    } catch {
      return false;
    }
  };

  /* ── single approve / reject ── */
  const openDecision = (item: Reimbursement, action: DecisionAction) => {
    setViewing(null);
    setRemarks("");
    setDecision({ item, action });
  };

  const submitDecision = async () => {
    if (!decision) return;
    const { item, action } = decision;
    const note = remarks.trim();
    setDecision(null);
    setBusy({ id: item.id, action });
    try {
      const updated = await readJson<Reimbursement>(
        await adminFetch(`${API_BASE}/${item.id}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: action,
            admin_remarks: note || null,
          }),
        }),
      );
      setAll((prev) => prev.map((r) => (r.id === item.id ? updated : r)));
      toast.success(`${item.id} ${action}.`);
      void sendDecisionEmail(item.id);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't update the status.",
      );
    } finally {
      setBusy(null);
      setRemarks("");
    }
  };

  /* ── bulk approve / reject ── */
  const openBulkDecision = (action: DecisionAction) => {
    if (selectedPending.length === 0) return;
    setRemarks("");
    setBulkDecision({ action, items: selectedPending });
  };

  const closeBulkDecision = () => {
    if (bulkBusy) return;
    setBulkDecision(null);
    setRemarks("");
  };

  const submitBulkDecision = async () => {
    if (!bulkDecision) return;
    const { action, items } = bulkDecision;
    const note = remarks.trim();
    setBulkBusy(true);

    try {
      const results = await Promise.allSettled(
        items.map(async (item) =>
          readJson<Reimbursement>(
            await adminFetch(`${API_BASE}/${item.id}/status`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                status: action,
                admin_remarks: note || null,
              }),
            }),
          ),
        ),
      );

      const updatedList = results.flatMap((r) =>
        r.status === "fulfilled" ? [r.value] : [],
      );
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setAll((prev) => prev.map((r) => byId.get(r.id) ?? r));

      const failed = items.length - updatedList.length;
      if (updatedList.length) {
        toast.success(`${updatedList.length} request(s) ${action}.`);
      }
      if (failed) toast.error(`${failed} request(s) failed to update.`);

      // Emails: one summary toast instead of one per request.
      const mailResults = await Promise.all(
        updatedList.map((u) => notifyDecisionQuiet(u.id)),
      );
      const mailFailed = mailResults.filter((ok) => !ok).length;
      if (mailFailed) {
        toast(`Status saved, but ${mailFailed} email(s) couldn't be sent.`, {
          icon: "⚠️",
        });
      } else if (updatedList.length) {
        toast.success("Employees notified by email.");
      }

      // Keep the failed ones checked so they can be retried.
      const succeeded = new Set(updatedList.map((u) => u.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        succeeded.forEach((id) => next.delete(id));
        return next;
      });
    } finally {
      setBulkBusy(false);
      setBulkDecision(null);
      setRemarks("");
    }
  };

  /* ── release (single or bulk, one shared proof) ── */
  const openRelease = (items: Reimbursement[]) => {
    if (items.length === 0) return;
    setViewing(null);
    setReleaseFiles([]);
    setReleasing(items);
  };

  const closeRelease = () => {
    if (releaseBusy) return;
    setReleasing(null);
    setReleaseFiles([]);
  };

  const submitRelease = async () => {
    if (!releasing || releasing.length === 0) return;
    if (releaseFiles.length === 0) {
      toast.error("Proof of release is required.");
      return;
    }
    const targets = releasing;
    // One group id so the table knows these requests share the same proof.
    const groupId = targets.length > 1 ? newGroupId() : null;
    setReleaseBusy(true);

    try {
      const results = await Promise.allSettled(
        targets.map(async (item) => {
          const form = new FormData();
          releaseFiles.forEach((f) => form.append("release_proof[]", f));
          if (groupId) form.append("release_group_id", groupId);
          // No Content-Type header: the browser sets the multipart boundary.
          return readJson<Reimbursement>(
            await adminFetch(`${API_BASE}/${item.id}/release`, {
              method: "POST",
              body: form,
            }),
          );
        }),
      );

      const updatedList = results.flatMap((r) =>
        r.status === "fulfilled" ? [r.value] : [],
      );
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setAll((prev) => prev.map((r) => byId.get(r.id) ?? r));

      const failed = targets.length - updatedList.length;
      if (updatedList.length) {
        toast.success(
          updatedList.length === 1
            ? `${updatedList[0].id} released.`
            : `${updatedList.length} requests released.`,
        );
      }
      if (failed) toast.error(`${failed} request(s) failed to release.`);

      const succeeded = new Set(updatedList.map((u) => u.id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        succeeded.forEach((id) => next.delete(id));
        return next;
      });
    } finally {
      setReleaseBusy(false);
      setReleasing(null);
      setReleaseFiles([]);
    }
  };

  /* ── liquidation form export (checked rows) ── */
  const handleExportExcel = async () => {
    if (selectedItems.length === 0) return;
    setExporting(true);
    try {
      await exportLiquidationXlsx(selectedItems);
      toast.success("Liquidation form downloaded.");
    } catch (error) {
      console.error("[liquidation-export]", error);
      toast.error("Couldn't create the Excel file.");
    } finally {
      setExporting(false);
    }
  };

  const handlePrintForm = () => {
    if (selectedItems.length === 0) return;
    if (!printLiquidation(selectedItems)) {
      toast.error("Allow pop-ups for this site to print or save as PDF.");
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const item = toDelete;
    setDeleting(true);
    try {
      await readJson(
        await adminFetch(`${API_BASE}/${item.id}`, { method: "DELETE" }),
      );
      setAll((prev) => prev.filter((r) => r.id !== item.id));
      setSelectedIds((prev) => {
        if (!prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      toast.success(`${item.id} deleted.`);
      setToDelete(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't delete the request.",
      );
    } finally {
      setDeleting(false);
    }
  };

  /* ── stats ── */
  const count = (s: ReimbursementStatus) =>
    all.filter((r) => r.status === s).length;
  const approvedAmount = all
    .filter((r) => r.status === "approved")
    .reduce((sum, r) => sum + Number(r.amount), 0);

  const handleStatCardClick = (next: StatusFilter) => {
    setStatusFilter((prev) => (prev === next ? "all" : next));
    requestAnimationFrame(() =>
      tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const statCard = (active: boolean) =>
    `rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
      active ? "border-blue-500 ring-2 ring-blue-500" : "border-slate-200"
    }`;

  const hasFilters = search !== "" || statusFilter !== "all";
  const emptyMessage = search
    ? "No reimbursements match your search."
    : statusFilter !== "all"
      ? `No ${statusFilter} requests.`
      : "No reimbursement requests yet. Submitted requests will show up here.";

  const sortHeader = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className="inline-flex items-center gap-1 font-semibold hover:text-slate-900"
    >
      {label}
      <ArrowUpDown
        className={`h-3.5 w-3.5 ${sort?.key === key ? "text-blue-600" : "text-slate-400"}`}
      />
    </button>
  );

  const personalDetailEntries = viewing
    ? PERSONAL_ORDER.filter((type) => viewing.personal_details?.[type])
    : [];

  // Description of the release modal (single vs. shared proof).
  const releaseDescription = releasing
    ? releasing.length === 1
      ? `${releasing[0].employee_name} · ${formatCurrency(Number(releasing[0].amount))}`
      : `${releasing.length} requests · ${formatCurrency(sumAmount(releasing))}`
    : "";

  return (
    <section className="mx-auto max-w-[1400px] space-y-5 p-1 sm:p-2">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg">
        <div className="flex items-center gap-3 p-5 sm:p-7">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 sm:h-12 sm:w-12">
            <Receipt className="h-6 w-6 text-white sm:h-7 sm:w-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Reimbursements
            </h1>
            <p className="mt-1 text-sm text-blue-100">
              Review and manage employee reimbursement requests.
            </p>
          </div>
        </div>
      </header>

      {/* Navigation tabs */}
      <nav
        role="tablist"
        aria-label="Reimbursement sections"
        className="flex gap-1 border-b border-slate-200"
      >
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                active
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </nav>

      {tab === "requests" ? (
        <>
          {/* Stat cards double as status filters */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <button
              type="button"
              onClick={() => handleStatCardClick("all")}
              className={statCard(statusFilter === "all")}
            >
              <p className="text-xs font-medium text-slate-500">
                Total requests
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {all.length}
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleStatCardClick("pending")}
              className={statCard(statusFilter === "pending")}
            >
              <p className="text-xs font-medium text-slate-500">
                Pending review
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600">
                {count("pending")}
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleStatCardClick("approved")}
              className={statCard(statusFilter === "approved")}
            >
              <p className="text-xs font-medium text-slate-500">Approved</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {count("approved")}
              </p>
            </button>
            <button
              type="button"
              onClick={() => handleStatCardClick("rejected")}
              className={statCard(statusFilter === "rejected")}
            >
              <p className="text-xs font-medium text-slate-500">Rejected</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">
                {count("rejected")}
              </p>
            </button>
            <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-1">
              <p className="text-xs font-medium text-slate-500">
                Total approved amount
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatCurrency(approvedAmount)}
              </p>
            </div>
          </div>

          <div ref={tableRef} className="scroll-mt-4 space-y-3">
            {/* Search + toolbar */}
            <Card className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-md">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by employee, email, ID or purpose"
                    className="pl-9 pr-9"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {selectedItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
                      <span>
                        <span className="font-semibold">
                          {selectedItems.length}
                        </span>{" "}
                        selected
                      </span>
                      <span className="text-blue-300">|</span>
                      <span>
                        Total:{" "}
                        <span className="text-base font-bold">
                          {formatCurrency(selectedTotal)}
                        </span>
                      </span>

                      {selectedPending.length > 0 && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openBulkDecision("approved")}
                            className="h-8 gap-1.5 bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-4 w-4" /> Approve all (
                            {selectedPending.length})
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openBulkDecision("rejected")}
                            className="h-8 gap-1.5 bg-white text-rose-700"
                          >
                            <X className="h-4 w-4" /> Reject all (
                            {selectedPending.length})
                          </Button>
                        </>
                      )}
                      {selectedReleasable.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openRelease(selectedReleasable)}
                          className={`h-8 gap-1.5 ${primaryButton}`}
                        >
                          <HandCoins className="h-4 w-4" /> Release all (
                          {selectedReleasable.length})
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        disabled={exporting}
                        onClick={handleExportExcel}
                        className={`h-8 gap-1.5 ${primaryButton}`}
                      >
                        {exporting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="h-4 w-4" />
                        )}
                        Export Excel
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handlePrintForm}
                        className="h-8 gap-1.5 bg-white"
                      >
                        <Printer className="h-4 w-4" /> Print / PDF
                      </Button>
                      <button
                        type="button"
                        onClick={() => setSelectedIds(new Set())}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-blue-700 hover:bg-blue-100"
                      >
                        <X className="h-3.5 w-3.5" /> Clear
                      </button>
                    </div>
                  )}
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={showAll}
                      onChange={(e) => setShowAll(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                    />
                    Show all
                  </label>
                  {hasFilters && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch("");
                        setStatusFilter("all");
                      }}
                    >
                      <X className="mr-1 h-4 w-4" /> Clear filters
                    </Button>
                  )}
                </div>
              </div>
            </Card>

            {/* Desktop table */}
            <Card className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-600">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <SelectBox
                          label="Select all displayed rows"
                          checked={
                            pageItems.length > 0 &&
                            pageSelected === pageItems.length
                          }
                          indeterminate={
                            pageSelected > 0 && pageSelected < pageItems.length
                          }
                          onChange={togglePage}
                        />
                      </th>
                      <th className="px-4 py-3">
                        {sortHeader("employee_name", "Employee")}
                      </th>
                      <th className="px-4 py-3">
                        {sortHeader("expense_date", "Date")}
                      </th>
                      <th className="px-4 py-3 font-semibold">Purpose</th>
                      <th className="px-4 py-3">
                        {sortHeader("amount", "Amount")}
                      </th>
                      <th className="px-4 py-3 font-semibold">Proof</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageItems.map((r, idx) => {
                      const key = groupKeyOf(r);
                      const prevKey =
                        idx > 0 ? groupKeyOf(pageItems[idx - 1]) : null;
                      const isGroupStart = !!key && key !== prevKey;
                      const members = key ? (groupMembers.get(key) ?? []) : [];
                      const gi = key ? (groupIndex.get(key) ?? 0) : 0;
                      const c = GROUP_COLORS[gi % GROUP_COLORS.length];

                      return (
                        <Fragment key={r.id}>
                          {isGroupStart && (
                            <tr className={c.header}>
                              <td
                                colSpan={8}
                                className={`border-l-4 ${c.border} px-4 py-2`}
                              >
                                <div
                                  className={`flex flex-wrap items-center gap-3 text-xs ${c.text}`}
                                >
                                  <span
                                    className={`rounded px-2 py-0.5 font-bold text-white ${c.pill}`}
                                  >
                                    {groupLabel(gi)}
                                  </span>
                                  <span className="font-semibold">
                                    Released together · {members.length}{" "}
                                    requests ·{" "}
                                    {formatCurrency(sumAmount(members))}
                                  </span>
                                  <span className="opacity-80">
                                    {formatDate(r.released_at!)}
                                  </span>
                                  <SharedProofThumbs
                                    urls={r.release_proof ?? []}
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                          <tr
                            className={
                              selectedIds.has(r.id)
                                ? "bg-blue-100/70"
                                : key
                                  ? `${c.row} hover:brightness-95`
                                  : "hover:bg-slate-50"
                            }
                          >
                            <td
                              className={`px-4 py-3 align-top ${
                                key ? `border-l-4 ${c.border}` : ""
                              }`}
                            >
                              <SelectBox
                                label={`Select ${r.employee_name}`}
                                checked={selectedIds.has(r.id)}
                                onChange={() => toggleSelect(r.id)}
                              />
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="whitespace-nowrap font-medium text-slate-900">
                                {r.employee_name}
                              </div>
                              <div className="whitespace-nowrap text-xs text-slate-500">
                                {r.email}
                              </div>
                              <div className="text-xs text-slate-400">
                                {r.id}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top text-slate-700">
                              {formatDate(r.expense_date)}
                            </td>
                            <td className="max-w-[420px] px-4 py-3 align-top leading-snug text-slate-700">
                              {getPurposeDisplay(r)}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 align-top font-medium text-slate-900">
                              {formatCurrency(Number(r.amount))}
                            </td>
                            <td className="px-4 py-3 align-top">
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                                {r.proof?.length ?? 0}
                              </span>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <div className="flex flex-col items-start gap-1">
                                <StatusBadge
                                  status={r.status}
                                  released={!!r.released_at}
                                />
                                {key && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${c.pill}`}
                                  >
                                    {groupLabel(gi)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-top">
                              <RowActions
                                item={r}
                                busy={busy}
                                onView={() => setViewing(r)}
                                onDecide={(action) => openDecision(r, action)}
                                onRelease={() => openRelease([r])}
                                onDelete={() => setToDelete(r)}
                              />
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pageItems.length === 0 && (
                <p className="px-4 py-12 text-center text-sm text-slate-500">
                  {loading ? "Loading…" : emptyMessage}
                </p>
              )}
            </Card>

            {/* Mobile cards */}
            <div className="space-y-3 lg:hidden">
              {pageItems.map((r, idx) => {
                const key = groupKeyOf(r);
                const prevKey = idx > 0 ? groupKeyOf(pageItems[idx - 1]) : null;
                const isGroupStart = !!key && key !== prevKey;
                const members = key ? (groupMembers.get(key) ?? []) : [];
                const gi = key ? (groupIndex.get(key) ?? 0) : 0;
                const c = GROUP_COLORS[gi % GROUP_COLORS.length];

                return (
                  <Fragment key={r.id}>
                    {isGroupStart && (
                      <div
                        className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-xs ${c.header} ${c.text} ${c.border}`}
                      >
                        <span
                          className={`rounded px-2 py-0.5 font-bold text-white ${c.pill}`}
                        >
                          {groupLabel(gi)}
                        </span>
                        <span className="font-semibold">
                          {members.length} requests ·{" "}
                          {formatCurrency(sumAmount(members))}
                        </span>
                        <SharedProofThumbs urls={r.release_proof ?? []} />
                      </div>
                    )}
                    <Card
                      className={`space-y-3 rounded-2xl border p-4 shadow-sm ${
                        selectedIds.has(r.id)
                          ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500"
                          : key
                            ? `${c.row} border-l-4 ${c.border}`
                            : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {r.employee_name}
                          </p>
                          <p className="truncate text-sm text-slate-500">
                            {r.email}
                          </p>
                          <p className="text-xs text-slate-400">{r.id}</p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <StatusBadge
                            status={r.status}
                            released={!!r.released_at}
                          />
                          {key && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${c.pill}`}
                            >
                              {groupLabel(gi)}
                            </span>
                          )}
                          <SelectBox
                            label={`Select ${r.employee_name}`}
                            checked={selectedIds.has(r.id)}
                            onChange={() => toggleSelect(r.id)}
                          />
                        </div>
                      </div>
                      <p className="text-sm leading-snug text-slate-700">
                        {getPurposeDisplay(r)}
                      </p>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-xs text-slate-500">Amount</p>
                          <p className="text-base font-semibold text-slate-900">
                            {formatCurrency(Number(r.amount))}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Date</p>
                          <p className="font-medium text-slate-900">
                            {formatDate(r.expense_date)}
                          </p>
                        </div>
                      </div>
                      <div className="border-t border-slate-100 pt-3">
                        <RowActions
                          item={r}
                          busy={busy}
                          withLabels
                          onView={() => setViewing(r)}
                          onDecide={(action) => openDecision(r, action)}
                          onRelease={() => openRelease([r])}
                          onDelete={() => setToDelete(r)}
                        />
                      </div>
                    </Card>
                  </Fragment>
                );
              })}
              {pageItems.length === 0 && (
                <Card className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
                  {loading ? "Loading…" : emptyMessage}
                </Card>
              )}
            </div>

            {/* Pagination */}
            {filtered.length > 0 && (
              <Card className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                  <p className="text-sm text-slate-600">
                    {showAll
                      ? `Showing all ${filtered.length} results`
                      : `Showing ${fromRow} to ${toRow} of ${filtered.length} results`}
                  </p>
                  {!showAll && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pageSafe <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="mr-1 h-4 w-4" /> Previous
                      </Button>
                      <span className="px-2 text-sm text-slate-600">
                        Page {pageSafe} of {lastPage}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pageSafe >= lastPage}
                        onClick={() =>
                          setPage((p) => Math.min(lastPage, p + 1))
                        }
                      >
                        Next <ChevronRight className="ml-1 h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>
        </>
      ) : (
        <ReimbursementLogs />
      )}

      {/* View */}
      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        wide
        title={viewing ? `Reimbursement ${viewing.id}` : ""}
        description={viewing ? `Submitted by ${viewing.employee_name}` : ""}
        footer={
          viewing?.status === "pending" ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="text-rose-700"
                onClick={() => openDecision(viewing, "rejected")}
              >
                <X className="mr-1.5 h-4 w-4" /> Reject
              </Button>
              <Button
                type="button"
                className={primaryButton}
                onClick={() => openDecision(viewing, "approved")}
              >
                <Check className="mr-1.5 h-4 w-4" /> Approve
              </Button>
            </>
          ) : viewing?.status === "approved" && !viewing.released_at ? (
            <Button
              type="button"
              className={primaryButton}
              onClick={() => openRelease([viewing])}
            >
              <HandCoins className="mr-1.5 h-4 w-4" /> Release
            </Button>
          ) : undefined
        }
      >
        {viewing && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Detail label="Employee">
                <span className="font-medium">{viewing.employee_name}</span>
              </Detail>
              <Detail label="Email">{viewing.email}</Detail>
              <Detail label="Date of expense">
                {formatDate(viewing.expense_date)}
              </Detail>
              <Detail label="Amount">
                <span className="font-semibold">
                  {formatCurrency(Number(viewing.amount))}
                </span>
              </Detail>
            </div>

            <Detail label="Purpose">{getPurposeDisplay(viewing)}</Detail>

            {isMileageEntry(viewing) && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-600">
                  Mileage details
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Detail label="Departure">{viewing.departure || "—"}</Detail>
                  <Detail label="Destination">
                    {viewing.destination || "—"}
                  </Detail>
                  <Detail label="Trip purpose">
                    {viewing.mileage_purpose || "—"}
                  </Detail>
                  <Detail label="Distance">
                    {viewing.distance_km != null
                      ? `${viewing.distance_km} km`
                      : "—"}
                  </Detail>
                </div>
              </div>
            )}

            {isParkingFeesEntry(viewing) && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-600">
                  Parking details
                </p>
                <Detail label="Purpose">
                  {viewing.parking_purpose || "—"}
                </Detail>
              </div>
            )}

            {personalDetailEntries.length > 0 && (
              <Detail label="Details">
                <div className="space-y-1">
                  {personalDetailEntries.map((type) => (
                    <p key={type}>
                      <span className="font-medium">
                        {PERSONAL_LABELS[type]}:
                      </span>{" "}
                      {viewing.personal_details[type]}
                    </p>
                  ))}
                </div>
              </Detail>
            )}

            {viewing.other_description && (
              <Detail label="Description">{viewing.other_description}</Detail>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Detail label="Status">
                <StatusBadge
                  status={viewing.status}
                  released={!!viewing.released_at}
                />
              </Detail>
              {viewing.admin_remarks && (
                <Detail label="Admin remarks">{viewing.admin_remarks}</Detail>
              )}
            </div>

            {viewing.proof?.length > 0 && (
              <div>
                <p className="mb-2 text-xs text-slate-500">
                  Proof ({viewing.proof.length})
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {viewing.proof.map((url, i) => (
                    <a
                      key={`${url}-${i}`}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={`Proof ${i + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {viewing.released_at && (
              <div>
                <p className="mb-2 text-xs text-slate-500">
                  Proof of release · {formatDate(viewing.released_at)}
                  {groupKeyOf(viewing) &&
                    ` · shared with ${
                      (groupMembers.get(groupKeyOf(viewing)!)?.length ?? 1) - 1
                    } other request(s)`}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {(viewing.release_proof ?? []).map((url, i) => (
                    <a
                      key={`${url}-${i}`}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={`Release proof ${i + 1}`}
                        className="h-full w-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Approve / reject (single) with remarks */}
      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={
          decision
            ? `${decision.action === "approved" ? "Approve" : "Reject"} reimbursement`
            : ""
        }
        description={
          decision
            ? `${decision.item.employee_name} · ${formatCurrency(Number(decision.item.amount))}`
            : ""
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDecision(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={submitDecision}
              className={
                decision?.action === "approved"
                  ? "bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
                  : "bg-rose-600 font-semibold text-white hover:bg-rose-700"
              }
            >
              {decision?.action === "approved" ? "Yes, approve" : "Yes, reject"}
            </Button>
          </>
        }
      >
        <label className="block space-y-1.5 text-sm font-medium text-slate-800">
          <span>Remarks (optional)</span>
          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={3}
            placeholder={
              decision?.action === "approved"
                ? "e.g. Approved, will be released with the next payroll."
                : "e.g. Missing official receipt, please resubmit with proof."
            }
            className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm font-normal outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
          />
        </label>
        <p className="mt-2 text-xs text-slate-500">
          The employee will get an email with this decision
          {remarks.trim() ? " and your remarks" : ""}.
        </p>
      </Modal>

      {/* Approve all / reject all */}
      <Modal
        open={!!bulkDecision}
        onClose={closeBulkDecision}
        title={
          bulkDecision
            ? `${bulkDecision.action === "approved" ? "Approve" : "Reject"} ${bulkDecision.items.length} request(s)`
            : ""
        }
        description={
          bulkDecision
            ? `Total: ${formatCurrency(sumAmount(bulkDecision.items))}`
            : ""
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={bulkBusy}
              onClick={closeBulkDecision}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={bulkBusy}
              onClick={submitBulkDecision}
              className={
                bulkDecision?.action === "approved"
                  ? "bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
                  : "bg-rose-600 font-semibold text-white hover:bg-rose-700"
              }
            >
              {bulkBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {bulkDecision?.action === "approved"
                ? "Yes, approve all"
                : "Yes, reject all"}
            </Button>
          </>
        }
      >
        {bulkDecision && (
          <>
            <ul className="mb-3 max-h-32 space-y-0.5 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
              {bulkDecision.items.map((r) => (
                <li key={r.id}>
                  {r.id} · {r.employee_name} ·{" "}
                  {formatCurrency(Number(r.amount))}
                </li>
              ))}
            </ul>
            <label className="block space-y-1.5 text-sm font-medium text-slate-800">
              <span>Remarks (optional, applies to all)</span>
              <textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={3}
                disabled={bulkBusy}
                placeholder={
                  bulkDecision.action === "approved"
                    ? "e.g. Approved, will be released with the next payroll."
                    : "e.g. Missing official receipt, please resubmit with proof."
                }
                className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm font-normal outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
              />
            </label>
            <p className="mt-2 text-xs text-slate-500">
              Each employee will get an email with this decision
              {remarks.trim() ? " and your remarks" : ""}.
            </p>
          </>
        )}
      </Modal>

      {/* Release: proof of release is required (one proof for all selected) */}
      <Modal
        open={!!releasing}
        onClose={closeRelease}
        title={
          releasing && releasing.length > 1
            ? `Release ${releasing.length} reimbursements`
            : "Release reimbursement"
        }
        description={releaseDescription}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={releaseBusy}
              onClick={closeRelease}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={releaseBusy || releaseFiles.length === 0}
              onClick={submitRelease}
              className={primaryButton}
            >
              {releaseBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {releasing && releasing.length > 1
                ? "Mark all as released"
                : "Mark as released"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {releasing && releasing.length > 1 && (
            <>
              <ul className="max-h-28 space-y-0.5 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                {releasing.map((r) => (
                  <li key={r.id}>
                    {r.id} · {r.employee_name} ·{" "}
                    {formatCurrency(Number(r.amount))}
                  </li>
                ))}
              </ul>
              <p className="rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-900">
                The same proof of release will be used for all{" "}
                {releasing.length} requests, and they will be grouped together
                in the table.
              </p>
            </>
          )}
          <p className="text-sm font-medium text-slate-800">
            Proof of release <span className="text-rose-600">*</span>
          </p>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600 hover:border-blue-400 hover:bg-blue-50/50">
            <ImagePlus className="h-6 w-6 text-slate-400" />
            <span>Click to upload screenshot / photo</span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length) {
                  setReleaseFiles((prev) =>
                    [...prev, ...picked].slice(0, MAX_RELEASE_PROOF),
                  );
                }
                e.target.value = "";
              }}
            />
          </label>
          {releaseFiles.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {releasePreviews.map((src, i) => (
                <div
                  key={src}
                  className="relative aspect-square overflow-hidden rounded-lg border border-slate-200"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`Release proof ${i + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Remove"
                    disabled={releaseBusy}
                    onClick={() =>
                      setReleaseFiles((prev) => prev.filter((_, x) => x !== i))
                    }
                    className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white hover:bg-slate-900"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">
            At least 1 image, up to {MAX_RELEASE_PROOF}. This can&apos;t be
            undone.
          </p>
        </div>
      </Modal>

      {/* Delete confirm */}
      <Modal
        open={!!toDelete}
        onClose={() => !deleting && setToDelete(null)}
        title="Delete reimbursement"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={confirmDelete}
              className="bg-rose-600 font-semibold text-white hover:bg-rose-700"
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Yes, delete
            </Button>
          </>
        }
      >
        {toDelete && (
          <p className="text-sm text-slate-600">
            This permanently removes{" "}
            <span className="font-semibold text-slate-900">{toDelete.id}</span>{" "}
            for {toDelete.employee_name}, including its proof images. This
            can&apos;t be undone.
          </p>
        )}
      </Modal>
    </section>
  );
}
