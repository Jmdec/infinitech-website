import { NextRequest } from "next/server";
import { proxyJson } from "@/lib/laravelProxy";

async function handler(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const { path } = await ctx.params;
  const safePath = path.map(encodeURIComponent).join("/");
  const hasBody = !["GET", "HEAD", "DELETE"].includes(req.method);
  return proxyJson({
    method: req.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: `/api/admin/employee-attendance/${safePath}`,
    request: req,
    query: req.nextUrl.searchParams,
    body: hasBody ? await req.json().catch(() => undefined) : undefined,
  });
}

export { handler as GET, handler as POST, handler as PUT, handler as DELETE };
