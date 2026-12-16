// lib/attendance/types.ts
export interface AttendanceRecord {
  id: number;
  employee_id: number;
  employee_code: string;
  full_name: string;
  work_date: string;
  time_in: string;
  time_out: string | null;
  late_minutes: number;
  undertime_minutes: number;
  worked_minutes: number;
  ot_minutes: number;
  status: "completed" | "timed_in" | "incomplete";
  distance_in: number | null;
  distance_out: number | null;
  ip_address: string | null;
  user_agent: string | null;
  edit_note: string | null;
}

export interface Employee {
  id: number;
  employee_code: string;
  full_name: string;
  position: string | null;
  faces_count: number;
  registered_at: string | null;
}

export interface FaceSample {
  descriptor: number[];
  real: number;
  live: number;
}

/** "17:05" -> "5:05 PM" */
export const fmtTime = (time: string | null) => {
  if (!time) return "—";
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export const fmtMins = (minutes: number) => {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
};

export const fmtDate = (date: string) =>
  new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
