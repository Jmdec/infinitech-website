// File: app/api/admin/timekeeping/ob/[[...path]]/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

export async function GET(request: NextRequest) {
  const authError = requireAdminAuth(request);
  if (authError) return authError;

  const serviceToken = process.env.LARAVEL_SERVICE_TOKEN;
  if (!serviceToken) {
    return NextResponse.json(
      { success: false, message: "OB service is not configured." },
      { status: 500 },
    );
  }

  try {
    const response = await fetch(
      `${laravelUrl}${request.nextUrl.pathname}${request.nextUrl.search}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${serviceToken}`,
        },
        cache: "no-store",
      },
    );

    return new NextResponse(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Failed to reach the OB service." },
      { status: 502 },
    );
  }
}
