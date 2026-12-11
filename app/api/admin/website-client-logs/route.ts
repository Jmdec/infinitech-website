// File: app/api/admin/website-client-logs/route.ts
import { NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: "/api/admin/website-client-logs",
    request,
    query: request.nextUrl.searchParams,
    forwardSession: true,
  });
}
