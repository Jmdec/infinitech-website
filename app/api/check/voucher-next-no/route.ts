// app/api/check/voucher-next-no/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: "/api/cheque-vouchers/next-voucher-number",
    query: undefined,
    request,
    forwardSession: true,
  });
}
