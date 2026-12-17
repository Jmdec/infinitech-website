"use client";
// components/notifications/PayslipNotifierGate.tsx

import { usePathname } from "next/navigation";
import PayslipNotifier from "@/components/notifications/PayslipNotifier";

export default function PayslipNotifierGate() {
  const pathname = usePathname();
  if (pathname === "/admin/login") return null;
  return <PayslipNotifier />;
}
