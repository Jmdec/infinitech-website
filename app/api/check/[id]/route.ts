// app/api/check/[id]/route.ts
// GET  -> one voucher (view + edit modal)
// POST -> edit and cancel (multipart, with _method=PUT)
// PUT  -> JSON update ({ status: "cancelled" })
import { type NextRequest } from "next/server";
import { proxyFormData, proxyJson } from "@/lib/laravelProxy";

const LARAVEL_PATH = "/api/cheque-vouchers";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyJson({
    method: "GET",
    path: `${LARAVEL_PATH}/${id}`,
    request,
    forwardSession: true,
  });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyFormData({
    path: `${LARAVEL_PATH}/${id}`,
    formData: await request.formData(),
    request,
    forwardSession: true,
  });
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyJson({
    method: "PUT",
    path: `${LARAVEL_PATH}/${id}`,
    body: await request.json(),
    request,
    forwardSession: true,
  });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return proxyJson({
    method: "DELETE",
    path: `${LARAVEL_PATH}/${id}`,
    request,
    forwardSession: true,
  });
}
