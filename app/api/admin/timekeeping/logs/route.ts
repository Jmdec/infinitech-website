import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

export async function GET(request: NextRequest) {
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

  try {
    const response = await fetch(
      `${laravelUrl}/api/admin/timekeeping/logs${request.nextUrl.search}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: authorization,
          ...(adminToken ? { "X-Admin-Token": adminToken } : {}),
        },
        cache: "no-store",
      },
    );

    const data = await response.json().catch(() => ({}));

    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      { message: "Timekeeping service unavailable." },
      { status: 503 },
    );
  }
}
