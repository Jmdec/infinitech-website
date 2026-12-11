// File: app/api/admin/website-clients/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 },
    );
  }

  return proxyJson({
    method: "PATCH",
    path: `/api/admin/website-clients/${encodeURIComponent(id)}`,
    request,
    body,
    forwardSession: true,
  });
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { id } = await params;

  return proxyJson({
    method: "DELETE",
    path: `/api/admin/website-clients/${encodeURIComponent(id)}`,
    request,
    forwardSession: true,
  });
}
