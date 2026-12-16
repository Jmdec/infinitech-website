// lib/attendance/proxy.ts
import { NextRequest, NextResponse } from "next/server";

const API_URL =
  process.env.LARAVEL_API_URL ?? process.env.API_URL ?? "http://localhost:8000";

export async function forward(req: NextRequest, path: string, auth = false) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Client-IP":
      req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "",
    "X-Client-Agent": req.headers.get("user-agent") ?? "",
  };

  if (auth) {
    const raw = req.cookies.get("adminToken")?.value;
    if (!raw)
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const token = decodeURIComponent(raw);
    headers.Authorization = `Bearer ${token}`;
    const serviceToken = process.env.LARAVEL_SERVICE_TOKEN;
    if (serviceToken) headers["X-Service-Token"] = serviceToken;
  }

  const hasBody = !["GET", "HEAD"].includes(req.method);
  if (hasBody) headers["Content-Type"] = "application/json";

  try {
    const res = await fetch(`${API_URL}/api/${path}${req.nextUrl.search}`, {
      method: req.method,
      headers,
      body: hasBody ? await req.text() : undefined,
      cache: "no-store",
    });
    const data = await res
      .json()
      .catch(() => ({ message: "Invalid server response" }));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      { message: "Could not reach the server." },
      { status: 502 },
    );
  }
}
