// File: lib/dues-collections-api.ts
export type DcSection = "dues" | "collections" | "custom";

export type DcRepeat = "none" | "weekly" | "monthly" | "yearly";

export type DcLabel = {
  id: number;
  section: DcSection;
  parent_id: number | null;
  name: string;
  is_system: boolean; // true for the built-in Dues and Collections groups
};

export type DcEntry = {
  id: number;
  label_id: number;
  particulars: string;
  amount: number;
  due_date: string; // yyyy-MM-dd
  is_settled: boolean; // Paid (dues) / Collected (collections)
  settled_at: string | null;
  proof_url: string | null;
  proof_name: string | null;
  repeat: DcRepeat;
  series_id: string | null; // shared by every date of a repeating entry
  created_at: string;
  updated_at: string;
};

export type DcEntryPayload = {
  label_id: number;
  particulars: string;
  amount: number;
  due_date: string;
  repeat?: DcRepeat; // used when creating, or when turning a one-off entry into a series
  repeat_until?: string; // yyyy-MM-dd, optional end date of the repeats
};

const BASE = "/api/admin/dues-collections";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };

  if (init?.body && !(init.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const firstError = data?.errors
      ? (Object.values(data.errors) as string[][]).flat()[0]
      : null;

    throw new Error(String(data?.message ?? firstError ?? "Request failed."));
  }

  return data as T;
}

const json = (body: unknown) => JSON.stringify(body);

// ── labels ──
export const fetchDcLabels = () => request<DcLabel[]>("/labels");

export const createDcLabel = (payload: {
  section: DcSection;
  parent_id: number | null;
  name: string;
}) => request<DcLabel>("/labels", { method: "POST", body: json(payload) });

export const updateDcLabel = (id: number, name: string) =>
  request<DcLabel>(`/labels/${id}`, {
    method: "PUT",
    body: json({ name }),
  });

export const deleteDcLabel = (id: number) =>
  request<{ ok: true }>(`/labels/${id}`, { method: "DELETE" });

// ── entries ──
export const fetchDcEntries = () => request<DcEntry[]>("/entries");

// Returns every entry created (more than one when the entry repeats).
export const createDcEntry = (payload: DcEntryPayload) =>
  request<DcEntry[]>("/entries", { method: "POST", body: json(payload) });

export const updateDcEntry = (id: number, payload: DcEntryPayload) =>
  request<DcEntry>(`/entries/${id}`, { method: "PUT", body: json(payload) });

export const deleteDcEntry = (id: number, scope?: "following") =>
  request<{ ok: true }>(`/entries/${id}${scope ? `?scope=${scope}` : ""}`, {
    method: "DELETE",
  });

export const setDcEntrySettled = (id: number, isSettled: boolean) =>
  request<DcEntry>(`/entries/${id}/settle`, {
    method: "POST",
    body: json({ is_settled: isSettled }),
  });

export const uploadDcProof = (id: number, file: File) => {
  const body = new FormData();

  body.append("proof", file);

  return request<DcEntry>(`/entries/${id}/proof`, { method: "POST", body });
};

export const removeDcProof = (id: number) =>
  request<DcEntry>(`/entries/${id}/proof`, { method: "DELETE" });
