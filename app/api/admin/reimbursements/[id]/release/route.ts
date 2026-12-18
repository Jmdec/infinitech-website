// app/api/admin/reimbursements/[id]/release/route.ts
//
// Proxy to Laravel POST /api/admin/reimbursements/{id}/release
// (multipart: release_proof[] images).

import { type NextRequest } from "next/server";
import { proxyFormData } from "@/lib/laravelProxy";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyFormData({
    path: `/api/admin/reimbursements/${encodeURIComponent(id)}/release`,
    formData: await request.formData(),
    request,
    forwardSession: true,
  });
}
