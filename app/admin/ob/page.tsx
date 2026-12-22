// File: app/admin/ob/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type Employee, getFullName } from "@/components/admin/employee-types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  api,
  ObBoard,
  useMe,
  MarkDoneDialog,
  type ObRecord,
} from "@/components/admin/ob-shared";

const emptyForm = () => ({
  ob_date: new Date().toLocaleDateString("en-CA"),
  destination: "",
  purpose: "",
  manualName: null as string | null, // null = the logged-in user
});

export default function ObPage() {
  const [records, setRecords] = useState<ObRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const me = useMe();
  const [formOpen, setFormOpen] = useState(false);
  const name = form.manualName ?? me?.name ?? "";

  const [useMasterfile, setUseMasterfile] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState("");

  const [target, setTarget] = useState<ObRecord | null>(null);

  const loadRecords = useCallback(async () => {
    try {
      const data = await api("/api/admin/ob");
      setRecords(data?.data ?? []);
    } catch (e: any) {
      toast.error(e.message);
    }
  }, []);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  // Fetch the masterfile only when the checkbox is ticked.
  useEffect(() => {
    if (!useMasterfile || employees.length) return;
    const token = localStorage.getItem("adminSessionActive");
    api("/api/employee-masterfile", {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((d) =>
        setEmployees(
          (d?.data ?? []).filter((e: Employee) => e.status === "Active"),
        ),
      )
      .catch((e) => toast.error(e.message));
  }, [useMasterfile, employees.length]);

  const shown = employees.filter((e) =>
    `${getFullName(e)} ${e.department ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const allShownSelected =
    shown.length > 0 && shown.every((e) => selected.includes(e.id));

  const toggle = (id: number) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );

  const toggleAll = () => {
    const ids = shown.map((e) => e.id);
    setSelected((s) =>
      allShownSelected
        ? s.filter((id) => !ids.includes(id))
        : Array.from(new Set([...s, ...ids])),
    );
  };

  const createOb = async () => {
    const people = useMasterfile
      ? employees
          .filter((e) => selected.includes(e.id))
          .map((e) => ({ employee_id: e.id, employee_name: getFullName(e) }))
      : name.trim()
        ? [
            {
              employee_id: name === me?.name ? me.id : null,
              employee_name: name.trim(),
            },
          ]
        : [];

    if (!people.length || !form.destination.trim() || !form.purpose.trim()) {
      toast.error("Add an employee, destination, and purpose.");
      return;
    }

    setSaving(true);
    try {
      // The backend creates one record per employee.
      const body = new FormData();
      people.forEach((p, n) => {
        if (p.employee_id)
          body.append(`employees[${n}][employee_id]`, String(p.employee_id));
        body.append(`employees[${n}][employee_name]`, p.employee_name);
      });
      body.append("ob_date", form.ob_date);
      body.append("destination", form.destination.trim());
      body.append("purpose", form.purpose.trim());
      await api("/api/admin/ob", { method: "POST", body });
      toast.success("OB filed.");
      setFormOpen(false);
      setForm(emptyForm());
      setSelected([]);
      loadRecords();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const set = (key: keyof ReturnType<typeof emptyForm>, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  return (
    <>
      <ObBoard
        base="/api/admin/ob"
        records={records}
        subtitle="All employee OB activity"
        title="Official Business"
        onMarkDone={setTarget}
        onNew={() => setFormOpen(true)}
      />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto bg-white">
          <DialogHeader>
            <DialogTitle>New OB</DialogTitle>
            <DialogDescription>
              File this before leaving the office.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                checked={useMasterfile}
                type="checkbox"
                onChange={(e) => setUseMasterfile(e.target.checked)}
              />
              Pick employees from the masterfile
            </label>

            {useMasterfile ? (
              <div className="space-y-2">
                <Input
                  aria-label="Search employees"
                  placeholder="Search name or department"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    checked={allShownSelected}
                    type="checkbox"
                    onChange={toggleAll}
                  />
                  Select all ({selected.length} selected)
                </label>
                <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border p-2">
                  {shown.map((e) => (
                    <label
                      key={e.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        checked={selected.includes(e.id)}
                        type="checkbox"
                        onChange={() => toggle(e.id)}
                      />
                      {getFullName(e)}
                    </label>
                  ))}
                  {!shown.length && (
                    <p className="text-sm text-slate-500">
                      No employees found.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <Input
                aria-label="Employee name"
                placeholder="Employee name"
                value={name}
                onChange={(e) => set("manualName", e.target.value)}
              />
            )}

            <Input
              aria-label="OB date"
              type="date"
              value={form.ob_date}
              onChange={(e) => set("ob_date", e.target.value)}
            />
            <Input
              aria-label="Destination"
              placeholder="Destination (street, city)"
              value={form.destination}
              onChange={(e) => set("destination", e.target.value)}
            />
            <Input
              aria-label="Purpose"
              placeholder="Purpose"
              value={form.purpose}
              onChange={(e) => set("purpose", e.target.value)}
            />
            <Button className="w-full" disabled={saving} onClick={createOb}>
              {saving ? (
                <Loader className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Plus className="mr-2 h-4 w-4" />
              )}
              File OB
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <MarkDoneDialog
        base="/api/admin/ob"
        record={target}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          loadRecords();
        }}
      />
    </>
  );
}
