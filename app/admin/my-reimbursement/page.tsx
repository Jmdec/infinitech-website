"use client";

// app/admin/my-reimbursement/page.tsx
import { Loader2 } from "lucide-react";
import { useSession } from "../my-leave/employee-leave-view";
import EmployeeReimbursementView from "./employee-reimbursement-view";

export default function MyReimbursementPage() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }
  return <EmployeeReimbursementView session={session} />;
}
