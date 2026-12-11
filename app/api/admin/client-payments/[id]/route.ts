// app/api/admin/client-payments/[id]/route.ts
import { type NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

type Ctx = { params: Promise<{ id: string }> };
const path = (id: string) =>
  `/api/admin/client-payments/${encodeURIComponent(id)}`;

export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyJson({
    method: "GET",
    path: path(id),
    request,
    forwardSession: true,
  });
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyJson({
    method: "PUT",
    path: path(id),
    request,
    body,
    forwardSession: true,
  });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyJson({
    method: "DELETE",
    path: path(id),
    request,
    forwardSession: true,
  });
}
