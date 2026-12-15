import { type NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { forwardAsUser } from "@/lib/forward-as-user";

export const dynamic = "force-dynamic";

const laravelUrl = process.env.LARAVEL_API_URL || "http://localhost:8000";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  const authError = requireAdminAuth(request);
  if (authError) return authError;

  const { type } = await params;
  if (type !== "profile-image" && type !== "signature") {
    return NextResponse.json({ message: "Not found" }, { status: 404 });
  }

  // Who is logged in? Same call the profile page already makes.
  const me = await forwardAsUser(request, "/api/admin/my-profile");
  if (!me.ok) return me;

  const json = await me.json().catch(() => null);
  const emp = json?.data ?? json;
  const path =
    type === "profile-image" ? emp?.profile_image_path : emp?.signature_path;

  if (!emp?.id || !path) {
    return NextResponse.json({ message: "No file" }, { status: 404 });
  }

  const serviceToken = process.env.LARAVEL_SERVICE_TOKEN;
  if (!serviceToken) {
    return NextResponse.json({ message: "Not configured." }, { status: 503 });
  }

  const session = request.cookies.get("adminToken")?.value;

  try {
    const res = await fetch(
      `${laravelUrl}/api/employee-masterfile/${emp.id}/files/${type}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${serviceToken}`,
          ...(session ? { "X-Admin-Session": session } : {}),
        },
        cache: "no-store",
      },
    );

    const out = new Headers();
    for (const name of ["content-type", "content-length"]) {
      const v = res.headers.get(name);
      if (v) out.set(name, v);
    }
    out.set("Cache-Control", "private, max-age=300");

    return new NextResponse(res.body, { status: res.status, headers: out });
  } catch {
    return NextResponse.json({ message: "Unavailable." }, { status: 503 });
  }
}
