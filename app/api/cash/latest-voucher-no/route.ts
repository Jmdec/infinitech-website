// app/api/cash/latest-voucher-no/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return proxyJson({
    method: "GET",
    path: "/api/cash-vouchers/latest-voucher-no",
    request,
    forwardSession: true,
  });
}
