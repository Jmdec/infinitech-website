// File: app/api/employee-masterfile/[[...path]]/route.ts
//
// Proxies /api/employee-masterfile/** (and /api/admin/employee-masterfile/**)
// to Laravel for GET, POST, PUT, PATCH, DELETE.
// middleware.ts has already checked the masterfile permission and set
// x-admin-authorized: true. The service token goes in Authorization, and the
// admin's own session goes in X-Admin-Session so Laravel knows WHO is calling.

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

// Laravel paths: everything lives under /api/employee-masterfile,
// except the logs endpoint, which is registered under /api/admin/.
const BASE = "/api/employee-masterfile";
const ADMIN_BASE = "/api/admin/employee-masterfile";

async function proxy(request: NextRequest) {
  if (request.headers.get("x-admin-authorized") !== "true") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const serviceToken = process.env.LARAVEL_SERVICE_TOKEN;
  if (!serviceToken) {
    return NextResponse.json(
      { message: "Admin API is not configured." },
      { status: 503 },
    );
  }

  const session = request.cookies.get("adminToken")?.value;

  // Strip the prefix whether or not the incoming path has "admin/".
  const subPath = request.nextUrl.pathname.replace(
    /^\/api\/(?:admin\/)?employee-masterfile/,
    "",
  );

  // "/logs" is registered in Laravel under admin/employee-masterfile/logs
  const isLogs = subPath === "/logs" || subPath.startsWith("/logs/");
  const upstreamBase = isLogs ? ADMIN_BASE : BASE;

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${serviceToken}`,
    ...(session ? { "X-Admin-Session": session } : {}),
  };

  // Keep the original content type (JSON or multipart with its boundary).
  const contentType = request.headers.get("content-type");
  if (contentType) headers["Content-Type"] = contentType;

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const body = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const response = await fetch(
      `${laravelUrl}${upstreamBase}${subPath}${request.nextUrl.search}`,
      { method: request.method, headers, body, cache: "no-store" },
    );

    const upstreamType = response.headers.get("content-type") ?? "";

    // Files (profile image, signature) and anything non-JSON: relay as-is.
    if (!upstreamType.includes("application/json")) {
      const out = new Headers();
      for (const name of [
        "content-type",
        "content-disposition",
        "content-length",
      ]) {
        const value = response.headers.get(name);
        if (value) out.set(name, value);
      }
      return new NextResponse(response.body, {
        status: response.status,
        headers: out,
      });
    }

    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      { message: "Employee service unavailable." },
      { status: 503 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
