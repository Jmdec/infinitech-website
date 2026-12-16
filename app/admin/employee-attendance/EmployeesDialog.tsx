// app/admin/employee-attendance/EmployeesDialog.tsx
"use client";

import { useState } from "react";
import { Loader, ScanFace, Search, Trash2, Users } from "lucide-react";
import FaceCamera from "@/components/attendance/FaceCamera";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  fmtDate,
  type Employee,
  type FaceSample,
} from "@/lib/attendance/types";
import { adminApi } from "./api";

type View =
  | { name: "list" }
  | { name: "consent"; employee: Employee }
  | { name: "camera"; employee: Employee }
  | { name: "remove"; employee: Employee }
  | { name: "saving" };

export default function EmployeesDialog({
  employees,
  onChanged,
}: {
  employees: Employee[];
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ name: "list" });
  const [search, setSearch] = useState("");

  const showError = (error: unknown) =>
    toast({
      title: "Error",
      description: error instanceof Error ? error.message : "Something went wrong",
      variant: "destructive",
    });

  const save = async (employee: Employee, samples: FaceSample[]) => {
    setView({ name: "saving" });
    try {
      await adminApi(`employees/${employee.id}/faces`, "POST", {
        consent: true,
        descriptors: samples.map((s) => s.descriptor),
      });
      toast({
        title: "Success",
        description: `${employee.full_name} has been registered`,
      });
      onChanged();
    } catch (error) {
      showError(error);
    }
    setView({ name: "list" });
  };

  const removeFace = async (employee: Employee) => {
    try {
      await adminApi(`employees/${employee.id}/faces`, "DELETE");
      onChanged();
    } catch (error) {
      showError(error);
    }
    setView({ name: "list" });
  };

  const shown = employees.filter((e) =>
    `${e.full_name} ${e.employee_code}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setView({ name: "list" });
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          className="bg-white text-blue-900 hover:bg-gray-100"
        >
          <Users className="mr-2 h-4 w-4" />
          Face Registration
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>Face Registration</DialogTitle>
          <DialogDescription>Employees from the masterfile</DialogDescription>
        </DialogHeader>

        {view.name === "list" && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search name or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {shown.length === 0 && (
              <p className="py-8 text-center text-muted-foreground">
                No employees found
              </p>
            )}
            {shown.map((employee) => (
              <div
                key={employee.id}
                className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{employee.full_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {employee.employee_code}
                    {employee.position ? ` · ${employee.position}` : ""}
                  </p>
                  {employee.registered_at && (
                    <Badge variant="outline" className="mt-1">
                      Registered {fmtDate(employee.registered_at)}
                    </Badge>
                  )}
                </div>
                <div className="flex w-full shrink-0 gap-2 sm:w-auto">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 sm:flex-none"
                    onClick={() => setView({ name: "consent", employee })}
                  >
                    <ScanFace className="mr-1 h-4 w-4" />
                    {employee.faces_count ? "Re-scan" : "Register"}
                  </Button>
                  {employee.faces_count > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setView({ name: "remove", employee })}
                      aria-label="Remove face data"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {view.name === "consent" && (
          <div className="space-y-4">
            <p className="text-sm">
              Does <strong>{view.employee.full_name}</strong> consent to
              having their face data saved for attendance?
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setView({ name: "list" })}
              >
                Cancel
              </Button>
              <Button
                className="w-full sm:w-auto"
                onClick={() =>
                  setView({ name: "camera", employee: view.employee })
                }
              >
                I consent, start scan
              </Button>
            </div>
          </div>
        )}

        {view.name === "remove" && (
          <div className="space-y-4">
            <p className="text-sm">
              Delete the face data of <strong>{view.employee.full_name}</strong>?
              They will need to register again to use face attendance.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setView({ name: "list" })}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="w-full sm:w-auto"
                onClick={() => removeFace(view.employee)}
              >
                Delete
              </Button>
            </div>
          </div>
        )}

        {view.name === "camera" && (
          <div className="space-y-3">
            <FaceCamera
              samples={3}
              onComplete={(samples) => save(view.employee, samples)}
            />
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setView({ name: "list" })}
            >
              Cancel
            </Button>
          </div>
        )}

        {view.name === "saving" && (
          <div className="py-10 text-center">
            <Loader className="mx-auto mb-2 h-8 w-8 animate-spin text-blue-600" />
            <p className="text-sm">Saving...</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
