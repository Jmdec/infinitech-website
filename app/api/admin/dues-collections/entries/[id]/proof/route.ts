// File: app/api/admin/dues-collections/entries/[id]/proof/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { proxyFormData, proxyJson } from "@/lib/laravelProxy";

type Ctx = { params: Promise<{ id: string }> };

const invalidId = () =>
  NextResponse.json({ message: "Invalid id." }, { status: 400 });

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) return invalidId();

  const formData = await request.formData().catch(() => null);

  if (!formData || !(formData.get("proof") instanceof File)) {
    return NextResponse.json(
      { message: "Choose a file to upload." },
      { status: 400 },
    );
  }

  return proxyFormData({
    path: `/api/admin/dues-collections/entries/${id}/proof`,
    formData,
    request,
  });
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) return invalidId();

  return proxyJson({
    method: "DELETE",
    path: `/api/admin/dues-collections/entries/${id}/proof`,
    request,
  });
}
