// File: app/admin/my-ob/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
});

export default function MyObPage() {
  const [records, setRecords] = useState<ObRecord[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const me = useMe();
  const [formOpen, setFormOpen] = useState(false);
  const [target, setTarget] = useState<ObRecord | null>(null);

  const load = useCallback(() => {
    api("/api/admin/my-ob")
      .then((d) => setRecords(d?.data ?? []))
      .catch((e) => toast.error(e.message));
  }, []);

  useEffect(load, [load]);

  const fileOb = async () => {
    if (!form.destination.trim() || !form.purpose.trim()) {
      toast.error("Add a destination and purpose.");
      return;
    }
    setSaving(true);
    try {
      await api("/api/admin/my-ob", {
        method: "POST",
        body: (() => {
          const body = new FormData();
          Object.entries(form).forEach(([k, v]) => body.append(k, v));
          return body;
        })(),
      });
      toast.success("OB filed.");
      setFormOpen(false);
      setForm(emptyForm());
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ObBoard
        base="/api/admin/my-ob"
        records={records}
        subtitle="File before you leave, mark done when you return"
        title="My OB"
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
            <Input
              aria-label="Employee"
              readOnly
              value={me?.name ?? "Loading..."}
            />
            {(["ob_date", "destination", "purpose"] as const).map((key) => (
              <Input
                key={key}
                aria-label={key}
                placeholder={key === "purpose" ? "Purpose" : "Destination"}
                type={key === "ob_date" ? "date" : "text"}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            ))}
            <Button className="w-full" disabled={saving} onClick={fileOb}>
              {saving ? "Filing..." : "File OB"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <MarkDoneDialog
        base="/api/admin/my-ob"
        record={target}
        onClose={() => setTarget(null)}
        onDone={() => {
          setTarget(null);
          load();
        }}
      />
    </>
  );
}
