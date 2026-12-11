// File: app/api/admin/approval-logs/route.ts
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

export async function GET(request: NextRequest) {
  if (request.headers.get("x-admin-authorized") !== "true") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const authorization = request.headers.get("authorization");
  const adminToken = request.cookies.get("adminToken")?.value;

  if (!authorization) {
    return NextResponse.json(
      { message: "Admin API is not configured." },
      { status: 503 },
    );
  }

  // The Laravel controller identifies the user through X-Admin-Session.
  // IMPORTANT: copy this header handling from your existing
  // app/api/admin/leave-requests/route.ts so it matches exactly.
  const session =
    request.headers.get("x-admin-session") ??
    authorization.replace(/^Bearer\s+/i, "");

  try {
    const response = await fetch(
      `${laravelUrl}/api/admin/approval-logs${request.nextUrl.search}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: authorization,
          "X-Admin-Session": session,
          ...(adminToken ? { "X-Admin-Token": adminToken } : {}),
        },
        cache: "no-store",
      },
    );

    const data = await response.json().catch(() => ({}));

    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      { message: "Approval logs service unavailable." },
      { status: 503 },
    );
  }
}
