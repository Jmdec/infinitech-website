// File: app/api/admin/dues-collections/entries/[id]/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

type Ctx = { params: Promise<{ id: string }> };

const invalidId = () =>
  NextResponse.json({ message: "Invalid id." }, { status: 400 });

export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) return invalidId();

  const body = await request.json().catch(() => null);

  if (!body) {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 },
    );
  }

  return proxyJson({
    method: "PUT",
    path: `/api/admin/dues-collections/entries/${id}`,
    request,
    body,
  });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) return invalidId();

  return proxyJson({
    method: "DELETE",
    path: `/api/admin/dues-collections/entries/${id}`,
    request,
  });
}
