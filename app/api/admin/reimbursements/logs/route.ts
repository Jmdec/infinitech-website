// app/api/admin/reimbursements/logs/route.ts
//
// Proxy to Laravel GET /api/admin/reimbursements/logs.
// I haven't seen your other logs proxies, so COPY the one for
// thirteenth-month logs and only change the Laravel path if it differs.
// The env var names below are guesses: use the same ones as your other routes.

import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const base = process.env.LARAVEL_API_URL; // <- match your other proxies
  const serviceToken = process.env.LARAVEL_SERVICE_TOKEN; // <- match your other proxies

  try {
    const res = await fetch(
      `${base}/api/admin/reimbursements/logs${request.nextUrl.search}`,
      {
        cache: "no-store",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${serviceToken}`,
        },
      },
    );

    const data = await res.json().catch(() => ({}));

    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      { message: "Couldn't reach the server." },
      { status: 502 },
    );
  }
}
