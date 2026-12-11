// lib/client-payments-store.ts
// Temporary data layer: saves to localStorage so the UI works before Laravel.
// Every function is async with the same shape the API will have, so later
// each body can be swapped for an adminFetch("/api/admin/client-payments/...")
// call without touching the components.

import { CLIENT_SEED } from "@/lib/client-payments-seed";
import {
  type Client,
  type ClientDetail,
  type ClientInput,
  type ClientPayment,
  type ClientSummary,
  type ClientsOverview,
  type PaymentInput,
  dateKey,
  guessService,
} from "@/lib/client-payments";

const STORE_KEY = "client-payments-v1";

type Db = {
  clients: Client[];
  payments: ClientPayment[];
  nextClientId: number;
  nextPaymentId: number;
};

function seedDb(): Db {
  const now = new Date().toISOString();
  const db: Db = {
    clients: [],
    payments: [],
    nextClientId: 1,
    nextPaymentId: 1,
  };

  for (const entry of CLIENT_SEED) {
    const client: Client = {
      id: db.nextClientId++,
      name: entry.name,
      contact_person: null,
      email: null,
      phone: null,
      notes: entry.notes,
      is_active: true,
      created_at: now,
    };
    db.clients.push(client);

    for (const [date, purpose, amount] of entry.payments) {
      db.payments.push({
        id: db.nextPaymentId++,
        client_id: client.id,
        payment_date: date,
        purpose,
        service: guessService(purpose),
        service_other: null,
        amount,
        status: "paid",
        reference_no: null,
        remarks: null,
        created_at: now,
      });
    }
  }
  return db;
}

function save(db: Db) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    /* private mode: changes last until reload */
  }
}

let memoryDb: Db | null = null;

function load(): Db {
  if (memoryDb) return memoryDb;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      memoryDb = JSON.parse(raw) as Db;
      return memoryDb;
    }
  } catch {
    /* fall through to seed */
  }
  memoryDb = seedDb();
  save(memoryDb);
  return memoryDb;
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 120));

const clean = (value: string | null | undefined) => {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
};

const sortPayments = (a: ClientPayment, b: ClientPayment) =>
  b.payment_date.localeCompare(a.payment_date) || b.id - a.id;

function summarize(client: Client, db: Db): ClientSummary {
  const own = db.payments.filter((p) => p.client_id === client.id);
  const paid = own.filter((p) => p.status === "paid");
  return {
    ...client,
    payments_count: own.length,
    total_paid: paid.reduce((sum, p) => sum + p.amount, 0),
    total_for_billing: own
      .filter((p) => p.status === "for_billing")
      .reduce((sum, p) => sum + p.amount, 0),
    last_payment_date:
      paid
        .map((p) => p.payment_date)
        .sort()
        .reverse()[0] ?? null,
  };
}

function detail(client: Client, db: Db): ClientDetail {
  return {
    ...summarize(client, db),
    payments: db.payments
      .filter((p) => p.client_id === client.id)
      .sort(sortPayments),
  };
}

function findClient(db: Db, id: number) {
  const client = db.clients.find((c) => c.id === id);
  if (!client) throw new Error("Client not found.");
  return client;
}

function validateClient(db: Db, input: ClientInput, ignoreId?: number) {
  const name = input.name.trim();
  if (!name) throw new Error("Client name is required.");
  const taken = db.clients.some(
    (c) => c.id !== ignoreId && c.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error("A client with this name already exists.");
  if (input.email.trim() && !/^\S+@\S+\.\S+$/.test(input.email.trim()))
    throw new Error("Enter a valid email address.");
  return name;
}

function validatePayment(input: Partial<PaymentInput>, partial: boolean) {
  if (input.service === "other" && !input.service_other?.trim())
    throw new Error("Please specify the service.");
  if (!partial || input.payment_date !== undefined) {
    if (!input.payment_date) throw new Error("Date is required.");
  }
  if (!partial || input.purpose !== undefined) {
    if (!input.purpose?.trim()) throw new Error("Purpose is required.");
  }
  if (!partial || input.amount !== undefined) {
    if (!Number.isFinite(input.amount) || (input.amount ?? 0) <= 0)
      throw new Error("Amount must be more than zero.");
  }
}

/* ── clients ── */

export async function fetchOverview(): Promise<ClientsOverview> {
  await wait();
  const db = load();
  const now = new Date();
  const monthPrefix = dateKey(now).slice(0, 7);
  const yearPrefix = String(now.getFullYear());
  const paid = db.payments.filter((p) => p.status === "paid");

  return {
    clients: db.clients
      .map((client) => summarize(client, db))
      .sort((a, b) => a.name.localeCompare(b.name)),
    summary: {
      month_label: now.toLocaleDateString("en-US", { month: "long" }),
      year: now.getFullYear(),
      collected_this_month: paid
        .filter((p) => p.payment_date.startsWith(monthPrefix))
        .reduce((sum, p) => sum + p.amount, 0),
      collected_this_year: paid
        .filter((p) => p.payment_date.startsWith(yearPrefix))
        .reduce((sum, p) => sum + p.amount, 0),
      for_billing: db.payments
        .filter((p) => p.status === "for_billing")
        .reduce((sum, p) => sum + p.amount, 0),
      clients: db.clients.length,
    },
  };
}

export async function fetchClient(id: number): Promise<ClientDetail> {
  await wait();
  const db = load();
  return detail(findClient(db, id), db);
}

export async function createClient(input: ClientInput): Promise<ClientDetail> {
  await wait();
  const db = load();
  const name = validateClient(db, input);
  const client: Client = {
    id: db.nextClientId++,
    name,
    contact_person: clean(input.contact_person),
    email: clean(input.email),
    phone: clean(input.phone),
    notes: clean(input.notes),
    is_active: input.is_active,
    created_at: new Date().toISOString(),
  };
  db.clients.push(client);
  save(db);
  return detail(client, db);
}

export async function updateClient(
  id: number,
  input: ClientInput,
): Promise<ClientDetail> {
  await wait();
  const db = load();
  const client = findClient(db, id);
  const name = validateClient(db, input, id);
  Object.assign(client, {
    name,
    contact_person: clean(input.contact_person),
    email: clean(input.email),
    phone: clean(input.phone),
    notes: clean(input.notes),
    is_active: input.is_active,
  });
  save(db);
  return detail(client, db);
}

export async function deleteClient(id: number): Promise<void> {
  await wait();
  const db = load();
  findClient(db, id);
  db.clients = db.clients.filter((c) => c.id !== id);
  db.payments = db.payments.filter((p) => p.client_id !== id);
  save(db);
}

/* ── payments ── */

export async function createPayment(
  clientId: number,
  input: PaymentInput,
): Promise<ClientPayment> {
  await wait();
  const db = load();
  findClient(db, clientId);
  validatePayment(input, false);
  const payment: ClientPayment = {
    id: db.nextPaymentId++,
    client_id: clientId,
    payment_date: input.payment_date,
    purpose: input.purpose.trim(),
    service: input.service,
    service_other:
      input.service === "other" ? clean(input.service_other) : null,
    amount: Math.round(input.amount * 100) / 100,
    status: input.status,
    reference_no: clean(input.reference_no),
    remarks: clean(input.remarks),
    created_at: new Date().toISOString(),
  };
  db.payments.push(payment);
  save(db);
  return payment;
}

export async function updatePayment(
  clientId: number,
  paymentId: number,
  input: Partial<PaymentInput>,
): Promise<ClientPayment> {
  await wait();
  const db = load();
  const payment = db.payments.find(
    (p) => p.id === paymentId && p.client_id === clientId,
  );
  if (!payment) throw new Error("Payment not found.");
  validatePayment(input, true);

  if (input.payment_date !== undefined)
    payment.payment_date = input.payment_date;
  if (input.purpose !== undefined) payment.purpose = input.purpose.trim();
  if (input.service !== undefined) {
    payment.service = input.service;
    payment.service_other =
      input.service === "other" ? clean(input.service_other) : null;
  }
  if (input.amount !== undefined)
    payment.amount = Math.round(input.amount * 100) / 100;
  if (input.status !== undefined) payment.status = input.status;
  if (input.reference_no !== undefined)
    payment.reference_no = clean(input.reference_no);
  if (input.remarks !== undefined) payment.remarks = clean(input.remarks);

  save(db);
  return payment;
}

export async function deletePayment(
  clientId: number,
  paymentId: number,
): Promise<void> {
  await wait();
  const db = load();
  db.payments = db.payments.filter(
    (p) => !(p.id === paymentId && p.client_id === clientId),
  );
  save(db);
}

/* ── demo only ── */

export async function resetDemoData(): Promise<void> {
  memoryDb = seedDb();
  save(memoryDb);
}
