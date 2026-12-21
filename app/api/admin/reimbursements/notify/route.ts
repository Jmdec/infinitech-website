// app/api/admin/reimbursements/notify/route.ts
//
// Emails HR when an employee files a reimbursement request.
// Needs:  npm i nodemailer && npm i -D @types/nodemailer
// Env:    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_RECEIVER
//         LARAVEL_SERVICE_TOKEN (used to read the saved proof image links)
//
// To: SMTP_RECEIVER + general list (Admin > Settings > Notification Emails)
// CC: supervisors of the employee's department + Management (Admin > Settings)
// Reply-To: the employee, so HR's reply goes straight to them.

import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { getNotificationRecipients } from "@/lib/notification-recipients";
import { getEmployeeInfo } from "@/lib/employee-department";
import { getEmailSignature } from "@/lib/email-signature";

export const runtime = "nodejs";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char] as string,
  );

const clean = (value: unknown, max = 300) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const normalizeEmails = (list: (string | undefined)[]) =>
  list.map((email) => (email || "").trim().toLowerCase()).filter(Boolean);

const pick = (obj: any, ...paths: string[]) => {
  for (const path of paths) {
    const value = path.split(".").reduce<any>((cur, key) => cur?.[key], obj);
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
};

const fmtDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : value;

const peso = (value: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(value);

// Reads the saved record so the image links come from Laravel, not the browser.
async function loadRecord(id: string, token: string): Promise<any> {
  try {
    const res = await fetch(`${laravelUrl}/api/admin/reimbursements`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[reimbursement-notify] record fetch failed:", res.status);
      return null;
    }
    const json = await res.json();
    const rows: any[] = Array.isArray(json) ? json : (json?.data ?? []);
    return rows.find((r) => String(r?.id) === id) ?? null;
  } catch (error) {
    console.error("[reimbursement-notify] record fetch error:", error);
    return null;
  }
}

export async function POST(request: NextRequest) {
  // Cookie first (same as the leave route), Bearer header as a fallback.
  const bearer = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "");
  const token = request.cookies.get("adminToken")?.value || bearer;
  if (!token) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  // Who is really sending this? Take the name from the session, not the body.
  let session: any;
  try {
    const response = await fetch(`${laravelUrl}/api/admin/session`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    session = await response.json();
  } catch {
    return NextResponse.json(
      { message: "Authentication service unavailable." },
      { status: 503 },
    );
  }

  const payload = await request.json().catch(() => null);
  if (!payload) {
    return NextResponse.json({ message: "Invalid request." }, { status: 422 });
  }

  const requestId = clean(String(payload.id ?? ""), 50);
  const expenseDate = clean(payload.expense_date, 10);
  const purpose = clean(payload.purpose, 500);
  const amount = Number(payload.amount);
  const proofCount = Math.max(0, Math.floor(Number(payload.proof_count) || 0));

  if (!expenseDate || !purpose || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ message: "Invalid request." }, { status: 422 });
  }

  const employeeName =
    String(pick(session, "employee.name", "name", "user.name") ?? "") ||
    clean(payload.employee_name, 150) ||
    "An employee";
  const employeeNumber =
    String(pick(session, "employee.id_number", "employee_number") ?? "") ||
    clean(payload.employee_number, 50);

  const employeeRecord = await getEmployeeInfo(payload.employee_id);

  // Make sure the employee_id that was sent really belongs to this person.
  const sameEmployee =
    !employeeNumber ||
    !employeeRecord.number ||
    employeeRecord.number === employeeNumber;

  const fromSession = String(
    pick(
      session,
      "employee.department",
      "department",
      "employee.department_name",
    ) ?? "",
  );
  const department = (
    fromSession || (sameEmployee ? employeeRecord.department : "")
  ).trim();

  // The form's email is only a last resort. Session and record come first.
  const formEmail = clean(payload.email, 255).toLowerCase();
  const employeeEmail =
    String(
      pick(session, "employee.email_address", "email", "user.email") ?? "",
    ).trim() ||
    (sameEmployee ? employeeRecord.email : "") ||
    (EMAIL_RE.test(formEmail) ? formEmail : "");

  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASS,
    SMTP_FROM,
    SMTP_RECEIVER,
  } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return NextResponse.json(
      { message: "Email is not configured." },
      { status: 503 },
    );
  }

  // To: SMTP_RECEIVER + general list. CC: department supervisors (+ Management).
  const { to: savedTo, cc: savedCc } =
    await getNotificationRecipients(department);
  const to = Array.from(new Set(normalizeEmails([SMTP_RECEIVER, ...savedTo])));
  const cc = Array.from(
    new Set(normalizeEmails([...savedCc, employeeEmail])),
  ).filter((email) => !to.includes(email));

  // Debug: remove once CC works for every department.
  console.log(
    "[reimbursement-notify] department:",
    JSON.stringify(department),
    "to:",
    to,
    "cc:",
    cc,
  );

  if (to.length === 0) {
    return NextResponse.json(
      { message: "No email recipients are set. Add some in Settings." },
      { status: 503 },
    );
  }

  // Signature (html, text, attachments). Never block the notification if it fails.
  let signature: {
    html: string;
    text: string;
    attachments?: any[];
  } = { html: "", text: "", attachments: [] };
  try {
    signature = await getEmailSignature({
      laravelUrl,
      token,
      name: employeeName,
    });
  } catch {
    signature = { html: "", text: employeeName, attachments: [] };
  }

  // Direct links to the proof images saved in Laravel.
  const record = requestId
    ? await loadRecord(requestId, process.env.LARAVEL_SERVICE_TOKEN || token)
    : null;

  // Only include links if the record belongs to the person sending this.
  const isOwner =
    !!record &&
    ((!!employeeEmail &&
      clean(record.email, 255).toLowerCase() === employeeEmail.toLowerCase()) ||
      clean(record.employee_name, 150) === employeeName);

  const proofUrls: string[] =
    isOwner && Array.isArray(record.proof)
      ? record.proof.map(
          (url: string) => new URL(url, request.nextUrl.origin).href,
        )
      : [];

  const expenseDateLabel = fmtDate(expenseDate);
  const amountLabel = peso(amount);

  // Name only, no ID number.
  const who = employeeName;

  const lines = [
    "Good day,",
    "",
    `${who}${department ? ` from ${department}` : ""} is requesting a reimbursement.`,
    "",
    ...(requestId ? [`Request ID: ${requestId}`] : []),
    `Date of expense: ${expenseDateLabel}`,
    `Purpose: ${purpose}`,
    `Amount: ${amountLabel}`,
    ...(proofUrls.length
      ? ["", "Proof:", ...proofUrls]
      : proofCount > 0
        ? ["Proof attached, you can open it in Reimbursements."]
        : []),
    "",
    "Thank you.",
  ];

  const text = [...lines, "", signature.text].join("\n");

  // Plain paragraphs only: no table, no button, no colors.
  const html = `
    <div style="font-family:Arial,sans-serif;font-size:14px;color:#000">
      ${lines
        .map((line) => {
          if (line === "") return "<br>";
          const safe = escapeHtml(line);
          return /^https?:\/\//.test(line)
            ? `<div><a href="${safe}">${safe}</a></div>`
            : `<div style="white-space:pre-wrap">${safe}</div>`;
        })
        .join("")}
      <br>
      ${signature.html}
    </div>`;

  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 587),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });

    const fromAddress = (SMTP_FROM || SMTP_USER) as string;

    await transporter.sendMail({
      from: { name: `${employeeName} (via HR Portal)`, address: fromAddress },
      to,
      ...(cc.length ? { cc } : {}),
      ...(employeeEmail
        ? { replyTo: { name: employeeName, address: employeeEmail } }
        : {}),
      subject: `Reimbursement request: ${employeeName}, ${amountLabel} (${expenseDateLabel})`,
      text,
      html,
      attachments: signature.attachments,
    });
  } catch (error) {
    console.error("[reimbursement-notify] sendMail failed:", error);
    return NextResponse.json(
      { message: "The email could not be sent." },
      { status: 502 },
    );
  }

  return NextResponse.json({ sent: true });
}
