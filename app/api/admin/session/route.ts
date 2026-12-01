// app/api/admin/session/route.ts
import { NextRequest, NextResponse } from "next/server";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";
const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const token = request.cookies.get("adminToken")?.value;
  if (!token) {
    return NextResponse.json(
      { message: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${laravelUrl}/api/admin/session`, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        signal: controller.signal,
      });

      // Laravel says the token is invalid: the ONLY real logout.
      if (response.status === 401) {
        return NextResponse.json(
          { message: "Unauthorized" },
          { status: 401, headers: NO_STORE },
        );
      }

      if (response.ok) {
        const body = await response.json().catch(() => null);
        if (body) {
          return NextResponse.json(body, { status: 200, headers: NO_STORE });
        }
      }
      // 429 / 5xx / HTML error page / bad JSON: fall through and retry.
    } catch {
      // timeout or network error: retry.
    } finally {
      clearTimeout(timer);
    }

    if (attempt < 2) await new Promise((r) => setTimeout(r, 300));
  }

  // Laravel is down or rate limiting: NOT a logout.
  return NextResponse.json(
    { message: "Session service unavailable." },
    { status: 503, headers: { ...NO_STORE, "Retry-After": "2" } },
  );
}

export async function DELETE(request: NextRequest) {
  const token = request.cookies.get("adminToken")?.value;
  const response = token
    ? await fetch(`${laravelUrl}/api/admin/logout`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      }).catch(() => null)
    : null;

  const failed = response !== null && !response.ok && response.status !== 401;
  const result = NextResponse.json(
    failed
      ? { message: "Unable to revoke the session." }
      : { message: "Logged out." },
    { status: failed ? response!.status : 200, headers: NO_STORE },
  );
  // Always clear the cookie on an explicit logout.
  result.cookies.delete("adminToken");
  return result;
}
