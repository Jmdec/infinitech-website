import { NextRequest, NextResponse } from "next/server";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ message: "Missing url" }, { status: 400 });
  }

  // Only allow images from the Laravel backend (prevents SSRF).
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return NextResponse.json({ message: "Invalid url" }, { status: 400 });
  }
  const allowed = new URL(laravelUrl);
  if (target.origin !== allowed.origin) {
    return NextResponse.json({ message: "Host not allowed" }, { status: 403 });
  }

  try {
    const res = await fetch(target.toString(), { cache: "no-store" });
    if (!res.ok) {
      return NextResponse.json(
        { message: "Image not found" },
        { status: res.status },
      );
    }
    const buffer = await res.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": res.headers.get("content-type") || "image/png",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ message: "Fetch failed" }, { status: 502 });
  }
}
