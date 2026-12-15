// app/api/cash/route.ts
// GET  /api/cash?page&per_page&search  -> list
// POST /api/cash                       -> create (multipart)
// (GET /api/cash/latest-voucher-no stays in its own folder.)
import { type NextRequest } from "next/server";
import { proxyFormData, proxyJson } from "@/lib/laravelProxy";

const LARAVEL_PATH = "/api/cash-vouchers";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: LARAVEL_PATH,
    query: request.nextUrl.searchParams,
    request,
    forwardSession: true,
  });
}

export async function POST(request: NextRequest) {
  return proxyFormData({
    path: LARAVEL_PATH,
    formData: await request.formData(),
    request,
    forwardSession: true,
  });
}
