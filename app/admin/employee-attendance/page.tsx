// app/admin/employee-attendance/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  LogIn,
  LogOut,
  Search,
  Timer,
  Trash2,
  Users,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  fmtDate,
  fmtMins,
  fmtTime,
  type AttendanceRecord,
  type Employee,
} from "@/lib/attendance/types";
import { adminApi } from "./api";
import EmployeesDialog from "./EmployeesDialog";
import SettingsDialog from "./SettingsDialog";

const ITEMS_PER_PAGE = 10;

interface ScanLog {
  id: number;
  reason: string;
  distance: number | null;
  ip_address: string | null;
  created_at: string;
}

const STATUS = {
  completed: {
    label: "Completed",
    className: "bg-green-100 text-green-800 hover:bg-green-100",
  },
  timed_in: {
    label: "Timed In",
    className: "bg-blue-100 text-blue-800 hover:bg-blue-100",
  },
  incomplete: {
    label: "Incomplete",
    className: "bg-yellow-100 text-yellow-800 hover:bg-yellow-100",
  },
};

// en-CA = YYYY-MM-DD
const manilaToday = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export default function AdminEmployeeAttendancePage() {
  const { toast } = useToast();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState(() => `${manilaToday().slice(0, 8)}01`);
  const [to, setTo] = useState(manilaToday);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [deleting, setDeleting] = useState<AttendanceRecord | null>(null);
  const [form, setForm] = useState({
    time_in: "",
    time_out: "",
    edit_note: "",
  });

  const showError = useCallback(
    (error: unknown) =>
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "May error",
        variant: "destructive",
      }),
    [toast],
  );

  const load = useCallback(async () => {
    try {
      const [r, e, l] = await Promise.all([
        adminApi<{ records: AttendanceRecord[] }>(
          `records?from=${from}&to=${to}`,
        ),
        adminApi<{ employees: Employee[] }>("employees"),
        adminApi<{ logs: ScanLog[] }>("logs"),
      ]);
      setRecords(r.records);
      setEmployees(e.employees);
      setLogs(l.logs);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  }, [from, to, showError]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = records.filter(
    (r) =>
      (employeeId === null || r.employee_id === employeeId) &&
      (status === "all" ||
        (status === "late" ? r.late_minutes > 0 : r.status === status)) &&
      `${r.full_name} ${r.employee_code}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pageRecords = filtered.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );
  const sum = (key: "worked_minutes" | "ot_minutes") =>
    filtered.reduce((total, r) => total + r[key], 0);

  const openRecord = (record: AttendanceRecord) => {
    setEditing(record);
    setForm({
      time_in: record.time_in,
      time_out: record.time_out ?? "",
      edit_note: "",
    });
  };

  const saveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await adminApi(`records/${editing.id}`, "PUT", {
        ...form,
        time_out: form.time_out || null,
      });
      setEditing(null);
      load();
    } catch (error) {
      showError(error);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await adminApi(`records/${deleting.id}`, "DELETE");
      setDeleting(null);
      load();
    } catch (error) {
      showError(error);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Loading attendance records...</p>
      </div>
    );
  }

  const stats = [
    {
      label: "Employees",
      value: employees.length,
      icon: Users,
      color: "text-blue-600",
    },
    {
      label: "Late",
      value: filtered.filter((r) => r.late_minutes > 0).length,
      icon: AlertTriangle,
      color: "text-orange-600",
    },
    {
      label: "Total Hours",
      value: fmtMins(sum("worked_minutes")),
      icon: Clock,
      color: "text-purple-600",
    },
    {
      label: "Approved OT",
      value: fmtMins(sum("ot_minutes")),
      icon: Timer,
      color: "text-green-600",
    },
  ];

  return (
    <div className="min-h-full bg-gradient-to-br from-slate-50 via-blue-50/30 to-purple-50/20">
      <div className="bg-gradient-to-r from-blue-600 to-purple-600 shadow-lg">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:py-8">
          <div>
            <h1 className="mb-2 flex items-center gap-3 text-3xl font-bold text-white sm:text-4xl">
              <Clock className="h-8 w-8 sm:h-10 sm:w-10" />
              Employee Attendance
            </h1>
            <p className="text-blue-100">
              Manage and view all employee attendance logs
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="secondary"
                  className="bg-white text-blue-900 hover:bg-gray-100"
                >
                  <AlertTriangle className="mr-2 h-4 w-4" />
                  Failed Scans
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Failed Scans</DialogTitle>
                  <DialogDescription>
                    Last 100 rejected attempts
                  </DialogDescription>
                </DialogHeader>
                {logs.length === 0 && (
                  <p className="py-8 text-center text-muted-foreground">
                    No failed scans
                  </p>
                )}
                {logs.map((log) => (
                  <div key={log.id} className="rounded-lg border p-3 text-sm">
                    <p className="font-medium">{log.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {log.created_at} · {log.distance ?? "?"} m ·{" "}
                      {log.ip_address || "N/A"}
                    </p>
                  </div>
                ))}
              </DialogContent>
            </Dialog>
            <EmployeesDialog employees={employees} onChanged={load} />
            <SettingsDialog />
            <Link href="/admin/dashboard">
              <Button
                variant="secondary"
                className="bg-white text-blue-900 hover:bg-gray-100"
              >
                Back to Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:py-8 lg:flex-row">
        <Card className="h-fit w-full border-2 bg-white shadow-lg lg:w-72 lg:shrink-0">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-blue-600" />
              Filter by Employee
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-72 space-y-2 overflow-y-auto p-3 lg:max-h-[70vh]">
            {[{ id: null, full_name: "All Employees" }, ...employees].map(
              (employee) => (
                <Button
                  key={employee.id ?? "all"}
                  variant={employeeId === employee.id ? "default" : "outline"}
                  className="w-full justify-start"
                  onClick={() => {
                    setEmployeeId(employee.id);
                    setPage(1);
                  }}
                >
                  <span className="truncate">{employee.full_name}</span>
                </Button>
              ),
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 flex-1 space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {stats.map(({ label, value, icon: Icon, color }) => (
              <Card key={label} className="border-2 bg-white">
                <CardContent className="p-4">
                  <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Icon className={`h-4 w-4 ${color}`} />
                    {label}
                  </p>
                  <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="border-2 bg-white shadow-xl">
            <CardHeader className="space-y-3 border-b">
              <div>
                <CardTitle className="text-xl">Records</CardTitle>
                <CardDescription>{filtered.length} record(s)</CardDescription>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search name or ID..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="pl-9"
                  />
                </div>
                <Input
                  type="date"
                  aria-label="From date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
                <Input
                  type="date"
                  aria-label="To date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
                <Select
                  value={status}
                  onValueChange={(value) => {
                    setStatus(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger>
                    <Filter className="mr-2 h-4 w-4" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="z-[100] bg-white">
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="timed_in">Timed In</SelectItem>
                    <SelectItem value="incomplete">Incomplete</SelectItem>
                    <SelectItem value="late">Late</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Time In</TableHead>
                    <TableHead>Time Out</TableHead>
                    <TableHead>Hours</TableHead>
                    <TableHead>Late</TableHead>
                    <TableHead>Undertime</TableHead>
                    <TableHead>OT</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageRecords.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="py-12 text-center text-muted-foreground"
                      >
                        <Calendar className="mx-auto mb-2 h-10 w-10 opacity-50" />
                        No attendance records found
                      </TableCell>
                    </TableRow>
                  )}
                  {pageRecords.map((record) => (
                    <TableRow key={record.id}>
                      <TableCell>
                        <p className="font-medium">{record.full_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {record.employee_code}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {fmtDate(record.work_date)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <LogIn className="mr-1 inline h-4 w-4 text-green-600" />
                        {fmtTime(record.time_in)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <LogOut className="mr-1 inline h-4 w-4 text-blue-600" />
                        {fmtTime(record.time_out)}
                      </TableCell>
                      <TableCell>{fmtMins(record.worked_minutes)}</TableCell>
                      <TableCell className="text-orange-600">
                        {fmtMins(record.late_minutes)}
                      </TableCell>
                      <TableCell>{fmtMins(record.undertime_minutes)}</TableCell>
                      <TableCell className="text-green-600">
                        {fmtMins(record.ot_minutes)}
                      </TableCell>
                      <TableCell>
                        <Badge className={STATUS[record.status].className}>
                          {STATUS[record.status].label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openRecord(record)}
                            aria-label="View or edit"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDeleting(record)}
                            aria-label="Delete"
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.full_name}</DialogTitle>
            <DialogDescription>
              {editing && fmtDate(editing.work_date)}
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <form onSubmit={saveRecord} className="space-y-3">
              <p className="text-xs text-muted-foreground">
                IP: {editing.ip_address || "N/A"} · Distance in:{" "}
                {editing.distance_in ?? "?"} m · out:{" "}
                {editing.distance_out ?? "?"} m
              </p>
              {editing.edit_note && (
                <Alert>
                  <AlertDescription>
                    Edited: {editing.edit_note}
                  </AlertDescription>
                </Alert>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="time_in">Time In</Label>
                  <Input
                    id="time_in"
                    type="time"
                    required
                    value={form.time_in}
                    onChange={(e) =>
                      setForm({ ...form, time_in: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="time_out">Time Out</Label>
                  <Input
                    id="time_out"
                    type="time"
                    value={form.time_out}
                    onChange={(e) =>
                      setForm({ ...form, time_out: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit_note">Reason for edit</Label>
                <Input
                  id="edit_note"
                  required
                  value={form.edit_note}
                  onChange={(e) =>
                    setForm({ ...form, edit_note: e.target.value })
                  }
                />
              </div>
              <Button type="submit">Save changes</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-md p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Delete attendance record?</DialogTitle>
            <DialogDescription>
              {deleting &&
                `${deleting.full_name}'s record on ${fmtDate(deleting.work_date)} will be permanently deleted.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="w-full sm:w-auto"
              onClick={confirmDelete}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
