// app/api/check/route.ts
// GET  /api/check?page&per_page&search  -> list
// POST /api/check                       -> create (multipart)
import { type NextRequest } from "next/server";
import { proxyFormData, proxyJson } from "@/lib/laravelProxy";

const LARAVEL_PATH = "/api/cheque-vouchers";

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
