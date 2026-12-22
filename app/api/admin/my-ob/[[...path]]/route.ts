// File: app/api/admin/my-ob/[[...path]]/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

// Proxies /api/admin/my-ob/* (list, create, done, proof) to Laravel.
async function proxy(request: NextRequest) {
  const authError = requireAdminAuth(request);
  if (authError) return authError;

  const serviceToken = process.env.LARAVEL_SERVICE_TOKEN;
  if (!serviceToken) {
    return NextResponse.json(
      { success: false, message: "OB service is not configured." },
      { status: 500 },
    );
  }

  const session = request.cookies.get("adminToken")?.value;
  const contentType = request.headers.get("content-type");

  try {
    const response = await fetch(
      `${laravelUrl}${request.nextUrl.pathname}${request.nextUrl.search}`,
      {
        method: request.method,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${serviceToken}`,
          ...(session ? { "X-Admin-Session": session } : {}),
          ...(contentType ? { "Content-Type": contentType } : {}),
        },
        body:
          request.method === "GET" ? undefined : await request.arrayBuffer(),
        cache: "no-store",
      },
    );
    // Pass through as is: JSON for records, image bytes for the proof photo.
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

export { proxy as GET, proxy as POST };
