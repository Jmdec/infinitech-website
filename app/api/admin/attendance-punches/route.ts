// FILE: app/api/admin/attendance-punches/route.ts
import { NextRequest } from "next/server";
import { proxyToLaravel } from "@/lib/timekeeping-proxy";

export const dynamic = "force-dynamic";

// GET ?start_date=&end_date= -> punches galing sa offline Attendance app
export async function GET(req: NextRequest) {
  return proxyToLaravel(req, "/api/admin/attendance-punches");
}
