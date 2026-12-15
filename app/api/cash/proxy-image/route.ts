// app/api/cash/proxy-image/route.ts
// GET /api/cash/proxy-image?url=...  -> signature images from Laravel,
// served from our own origin so the PNG export is not blocked by CORS.
import { type NextRequest, NextResponse } from "next/server";

// Only images hosted on our own Laravel are allowed, so this cannot be used
// to fetch arbitrary URLs through the server.
function allowedHosts(): string[] {
  return [process.env.NEXT_PUBLIC_API_URL, process.env.LARAVEL_API_URL]
    .filter((u): u is string => !!u)
    .flatMap((u) => {
      try {
        return [new URL(u).host];
      } catch {
        return [];
      }
    });
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) {
    return NextResponse.json(
      { error: "Image URL is missing" },
      { status: 400 },
    );
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return NextResponse.json({ error: "Invalid image URL" }, { status: 400 });
  }

  if (
    !["http:", "https:"].includes(target.protocol) ||
    !allowedHosts().includes(target.host)
  ) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  try {
    const response = await fetch(target, { redirect: "error" });
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`);
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) {
      return NextResponse.json({ error: "Not an image" }, { status: 415 });
    }

    return new NextResponse(Buffer.from(await response.arrayBuffer()), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (error: any) {
    console.error(`Error proxying image ${raw}:`, error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 },
    );
  }
}
