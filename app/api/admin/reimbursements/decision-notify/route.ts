// app/api/admin/reimbursements/decision-notify/route.ts
//
// Emails the EMPLOYEE when their reimbursement request is approved or rejected
// (called by the admin Reimbursements page right after the status is saved).
// Needs:  npm i nodemailer && npm i -D @types/nodemailer
// Env:    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SMTP_RECEIVER
//         (optional) LARAVEL_SERVICE_TOKEN, used as a fallback to read the record
//
// To: the employee who filed the request
// CC: Management (SMTP_RECEIVER + general list + supervisors/Management from
//     Admin > Settings), so there's a record
// Reply-To: the person who made the decision (from the session)
//
// SECURITY: the browser only sends the request ID. Recipient, status, amount and
// remarks are all read from the saved record in Laravel, so nobody can use this
// route to email arbitrary addresses or announce a decision that was never made.

import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { getNotificationRecipients } from "@/lib/notification-recipients";
import { getEmailSignature } from "@/lib/email-signature";
import { getPurposeDisplay } from "@/lib/reimbursement-types";

export const runtime = "nodejs";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

// Set to false if you only want the employee to receive the email.
const CC_MANAGEMENT = true;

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
  /^\d{4}-\d{2}-\d{2}/.test(value)
    ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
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

/**
 * Finds the saved reimbursement record.
 * For each available token it tries GET /reimbursements/{id} first, then falls
 * back to the list endpoint (the one the admin page already uses) and finds the
 * record by ID. Every failure is logged with its status so it shows in the logs.
 */
async function loadRecord(id: string, tokens: string[]) {
  for (const token of tokens) {
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    };

    try {
      const one = await fetch(
        `${laravelUrl}/api/admin/reimbursements/${encodeURIComponent(id)}`,
        { headers, cache: "no-store" },
      );
      if (one.ok) {
        const json = await one.json();
        const record = json?.data ?? json;
        if (record && typeof record === "object") return record;
      } else {
        console.error(
          "[reimbursement-decision-notify] single fetch failed:",
          one.status,
        );
      }
    } catch (error) {
      console.error(
        "[reimbursement-decision-notify] single fetch error:",
        error,
      );
    }

    try {
      const list = await fetch(`${laravelUrl}/api/admin/reimbursements`, {
        headers,
        cache: "no-store",
      });
      if (list.ok) {
        const json = await list.json();
        const rows: any[] = Array.isArray(json) ? json : (json?.data ?? []);
        const found = rows.find((r) => String(r?.id) === id);
        if (found) return found;
      } else {
        console.error(
          "[reimbursement-decision-notify] list fetch failed:",
          list.status,
        );
      }
    } catch (error) {
      console.error("[reimbursement-decision-notify] list fetch error:", error);
    }
  }
  return null;
}

export async function POST(request: NextRequest) {
  // Cookie first (same as the notify route), Bearer header as a fallback.
  const bearer = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "");
  const token = request.cookies.get("adminToken")?.value || bearer;
  if (!token) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  // Who is making the decision? Taken from the session, not the body.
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
  const requestId = clean(String(payload?.id ?? ""), 50);
  if (!requestId) {
    return NextResponse.json({ message: "Invalid request." }, { status: 422 });
  }

  // Load the saved record. The reimbursements routes in Laravel sit behind the
  // service.token middleware, so the SERVICE token goes first (the admin cookie
  // is only good for /api/admin/session). Same env var as the logs proxy.
  const tokens: string[] = [];
  if (process.env.LARAVEL_SERVICE_TOKEN) {
    tokens.push(process.env.LARAVEL_SERVICE_TOKEN);
  }
  tokens.push(token);
  const record: any = await loadRecord(requestId, tokens);

  if (!record) {
    return NextResponse.json(
      { message: "Reimbursement request not found." },
      { status: 404 },
    );
  }

  const status = String(record?.status ?? "");
  if (status !== "approved" && status !== "rejected") {
    return NextResponse.json(
      { message: "This request has no decision yet." },
      { status: 422 },
    );
  }
  const approved = status === "approved";

  const employeeEmail = clean(record?.email, 255).toLowerCase();
  if (!EMAIL_RE.test(employeeEmail)) {
    return NextResponse.json(
      { message: "The request has no valid employee email." },
      { status: 422 },
    );
  }

  const employeeName = clean(record?.employee_name, 150) || "there";
  const department = clean(record?.department, 150);
  const expenseDate = clean(record?.expense_date, 30);
  const amount = Number(record?.amount) || 0;
  const remarks = clean(record?.admin_remarks, 1000);

  let purpose = "";
  try {
    purpose = getPurposeDisplay(record);
  } catch {
    purpose = clean(record?.purpose_category, 100);
  }

  // The person who made the decision (for Reply-To and the signature).
  const approverName =
    String(pick(session, "employee.name", "name", "user.name") ?? "") ||
    "Management";
  const approverEmail = String(
    pick(session, "employee.email_address", "email", "user.email") ?? "",
  ).trim();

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

  // To: the employee. CC: HR list (optional), never duplicating the To address.
  const to = [employeeEmail];
  let cc: string[] = [];
  if (CC_MANAGEMENT) {
    try {
      // general list (to) + supervisors / Management (cc) from Settings
      const { to: savedTo, cc: savedCc } =
        await getNotificationRecipients(department);
      cc = Array.from(
        new Set(normalizeEmails([SMTP_RECEIVER, ...savedTo, ...savedCc])),
      );
    } catch {
      cc = normalizeEmails([SMTP_RECEIVER]);
    }
    cc = cc.filter((email) => !to.includes(email));
  }

  // Signature of the person who decided. Never block the email if it fails.
  let signature: {
    html: string;
    text: string;
    attachments?: any[];
  } = { html: "", text: "", attachments: [] };
  try {
    signature = await getEmailSignature({
      laravelUrl,
      token,
      name: approverName,
    });
  } catch {
    signature = { html: "", text: approverName, attachments: [] };
  }

  // Change this if your "My reimbursement" page lives elsewhere.
  const myUrl = `${request.nextUrl.origin}/admin/my-reimbursement`;
  const expenseDateLabel = fmtDate(expenseDate);
  const amountLabel = peso(amount);
  const decisionWord = approved ? "approved" : "rejected";

  const lines = [
    `Hi ${employeeName},`,
    "",
    `Your reimbursement request${requestId ? ` (${requestId})` : ""} has been ${decisionWord}.`,
    "",
    `Date of expense: ${expenseDateLabel}`,
    ...(purpose ? [`Purpose: ${purpose}`] : []),
    `Amount: ${amountLabel}`,
    `Status: ${approved ? "Approved" : "Rejected"}`,
    ...(remarks ? ["", `Remarks: ${remarks}`] : []),
    ...(!approved
      ? [
          "",
          "If you think this was a mistake, or you'd like to resubmit with the missing details, you can reply to this email.",
        ]
      : []),
    "",
    `You can also check the status here: ${myUrl}`,
    "",
    "Thank you.",
  ];

  const text = [...lines, "", signature.text].join("\n");

  // Plain paragraphs only, same style as the request email.
  const html = `
    <div style="font-family:Arial,sans-serif;font-size:14px;color:#000">
      ${lines
        .map((line) =>
          line === ""
            ? "<br>"
            : `<div style="white-space:pre-wrap">${escapeHtml(line).replace(
                escapeHtml(myUrl),
                `<a href="${escapeHtml(myUrl)}">${escapeHtml(myUrl)}</a>`,
              )}</div>`,
        )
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
      from: { name: `${approverName} (via HR Portal)`, address: fromAddress },
      to,
      ...(cc.length ? { cc } : {}),
      ...(EMAIL_RE.test(approverEmail)
        ? { replyTo: { name: approverName, address: approverEmail } }
        : {}),
      subject: `Reimbursement ${decisionWord}: ${amountLabel} (${expenseDateLabel})`,
      text,
      html,
      attachments: signature.attachments,
    });
  } catch (error) {
    console.error("[reimbursement-decision-notify] sendMail failed:", error);
    return NextResponse.json(
      { message: "The email could not be sent." },
      { status: 502 },
    );
  }

  return NextResponse.json({ sent: true });
}
