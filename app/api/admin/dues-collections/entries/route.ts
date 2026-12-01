// File: app/api/admin/dues-collections/entries/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

const PATH = "/api/admin/dues-collections/entries";

export async function GET(request: NextRequest) {
  return proxyJson({ method: "GET", path: PATH, request });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);

  if (!body) {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 },
    );
  }

  return proxyJson({ method: "POST", path: PATH, request, body });
}
