// app/api/admin/client-payments/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

const BASE = "/api/admin/client-payments";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: BASE,
    request,
    forwardSession: true,
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  return proxyJson({
    method: "POST",
    path: BASE,
    request,
    body,
    forwardSession: true,
  });
}
