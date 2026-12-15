// app/api/admin/reimbursements/route.ts
import { type NextRequest } from "next/server";
import { proxyFormData, proxyJson } from "@/lib/laravelProxy";

const LARAVEL_PATH = "/api/admin/reimbursements";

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
  const isMultipart = (request.headers.get("content-type") || "").includes(
    "multipart/form-data",
  );

  if (isMultipart) {
    return proxyFormData({
      path: LARAVEL_PATH,
      formData: await request.formData(),
      request,
      forwardSession: true,
    });
  }

  return proxyJson({
    method: "POST",
    path: LARAVEL_PATH,
    body: await request.json(),
    request,
    forwardSession: true,
  });
}
