// File: app/api/admin/website-clients/route.ts
import { NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: "/api/admin/website-clients",
    request,
    query: request.nextUrl.searchParams,
    forwardSession: true,
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 },
    );
  }

  return proxyJson({
    method: "POST",
    path: "/api/admin/website-clients",
    request,
    body,
    forwardSession: true,
  });
}
