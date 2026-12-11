// lib/client-payments-store.ts
// Real data layer: Next.js API routes -> Laravel. No localStorage, no seed.

import type {
  ClientDetail,
  ClientInput,
  ClientPayment,
  ClientsOverview,
  PaymentInput,
} from "@/lib/client-payments";

const BASE = "/api/admin/client-payments";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    credentials: "same-origin",
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // Laravel validation: { message, errors: { field: [msg] } }
    const firstError = data?.errors
      ? (Object.values(data.errors)[0] as string[] | undefined)?.[0]
      : undefined;
    throw new Error(
      firstError || data?.message || `Request failed (${res.status})`,
    );
  }

  return data as T;
}

const json = (body: unknown) => JSON.stringify(body);

/* ── clients ── */

export const fetchOverview = () => request<ClientsOverview>(BASE);

export const fetchClient = (id: number) =>
  request<ClientDetail>(`${BASE}/${id}`);

export const createClient = (input: ClientInput) =>
  request<ClientDetail>(BASE, { method: "POST", body: json(input) });

export const updateClient = (id: number, input: ClientInput) =>
  request<ClientDetail>(`${BASE}/${id}`, { method: "PUT", body: json(input) });

export const deleteClient = async (id: number): Promise<void> => {
  await request<{ success: boolean }>(`${BASE}/${id}`, { method: "DELETE" });
};

/* ── payments ── */

export const createPayment = (clientId: number, input: PaymentInput) =>
  request<ClientPayment>(`${BASE}/${clientId}/payments`, {
    method: "POST",
    body: json(input),
  });

export const updatePayment = (
  clientId: number,
  paymentId: number,
  input: Partial<PaymentInput>,
) =>
  request<ClientPayment>(`${BASE}/${clientId}/payments/${paymentId}`, {
    method: "PUT",
    body: json(input),
  });

export const deletePayment = async (
  clientId: number,
  paymentId: number,
): Promise<void> => {
  await request<{ success: boolean }>(
    `${BASE}/${clientId}/payments/${paymentId}`,
    { method: "DELETE" },
  );
};
