// File: app/api/admin/dues-collections/entries/[id]/settle/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;

  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ message: "Invalid id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);

  if (!body) {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 },
    );
  }

  return proxyJson({
    method: "POST",
    path: `/api/admin/dues-collections/entries/${id}/settle`,
    request,
    body,
  });
}
