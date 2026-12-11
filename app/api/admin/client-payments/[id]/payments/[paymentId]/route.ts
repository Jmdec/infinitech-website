// app/api/admin/client-payments/[id]/payments/[paymentId]/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

type Ctx = { params: Promise<{ id: string; paymentId: string }> };

const path = (id: string, paymentId: string) =>
  `/api/admin/client-payments/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}`;

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id, paymentId } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyJson({
    method: "PUT",
    path: path(id, paymentId),
    request,
    body,
    forwardSession: true,
  });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id, paymentId } = await params;
  return proxyJson({
    method: "DELETE",
    path: path(id, paymentId),
    request,
    forwardSession: true,
  });
}
