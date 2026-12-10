// File: app/api/admin/payroll/[[...path]]/route.ts
//
// Proxies /api/admin/payroll and /api/admin/payroll/employees to Laravel.
// middleware.ts has already checked the admin's "payroll" permission and put
// the service token in the Authorization header + x-admin-authorized: true.

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";
const BASE = "/api/admin/payroll";

async function proxy(request: NextRequest) {
  // Only requests that went through middleware's permission check.
  if (request.headers.get("x-admin-authorized") !== "true") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const authorization = request.headers.get("authorization");
  // The admin's own session token (cookie), so Laravel can tell WHO did it.
  const adminToken = request.cookies.get("adminToken")?.value;

  if (!authorization) {
    return NextResponse.json(
      { message: "Admin API is not configured." },
      { status: 503 },
    );
  }

  // "", "/employees", ...
  const subPath = request.nextUrl.pathname.slice(BASE.length);
  const hasBody = !["GET", "HEAD"].includes(request.method);

  try {
    const response = await fetch(
      `${laravelUrl}${BASE}${subPath}${request.nextUrl.search}`,
      {
        method: request.method,
        headers: {
          Accept: "application/json",
          Authorization: authorization,
          ...(adminToken ? { "X-Admin-Token": adminToken } : {}),
          ...(hasBody ? { "Content-Type": "application/json" } : {}),
        },
        body: hasBody ? await request.text() : undefined,
        cache: "no-store",
      },
    );

    const data = await response.json().catch(() => ({}));

    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      { message: "Payroll service unavailable." },
      { status: 503 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
