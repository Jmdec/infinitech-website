// app/api/attendance/punch/route.ts
import { NextRequest } from "next/server";
import { forward } from "@/lib/attendance/proxy";

export const POST = (req: NextRequest) => forward(req, "attendance/punch");
