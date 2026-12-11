// app/api/admin/client-payments/[id]/payments/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyJson({
    method: "POST",
    path: `/api/admin/client-payments/${encodeURIComponent(id)}/payments`,
    request,
    body,
    forwardSession: true,
  });
}
