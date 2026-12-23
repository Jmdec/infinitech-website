"use client";
// components/tasks/CompletedCalendar.tsx
//
// Completed tasks for any month/year.
//  - Per year: one request for the per-day counts (small).
//  - Per day: one request for the task list, only when a day is clicked.
// Everything fetched is remembered. `version` goes up when a task is
// completed, which clears the memory so the new task appears.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminFetch } from "@/lib/admin-fetch";
import { parseServerDate } from "@/lib/time";

type DoneTask = {
  id: number;
  project?: string | null;
  particulars: string;
  details?: string | null;
  priority?: "normal" | "urgent";
  estimated_minutes?: number | null;
  due_date?: string | null;
  last_remark: string | null;
  worked_seconds: number;
  started_at?: string | null;
  completed_at: string;
  updates?: {
    progress: number;
    remarks: string | null;
    created_at: string;
    updated_by_name: string | null;
  }[];
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MANILA_TZ = "Asia/Manila";
const dayKey = (date: Date) => format(date, "yyyy-MM-dd");
const FIRST_YEAR = 2020;

const fmtShort = (seconds: number) => {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
};

const fmtStamp = (value?: string | null) =>
  value
    ? parseServerDate(value).toLocaleString("en-US", {
        timeZone: MANILA_TZ,
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

const fmtTime = (value: string) =>
  parseServerDate(value).toLocaleTimeString("en-US", {
    timeZone: MANILA_TZ,
    hour: "numeric",
    minute: "2-digit",
  });

const fmtDay = (key: string) =>
  format(new Date(`${key}T00:00:00`), "EEEE, MMM d, yyyy");

async function getJson(url: string) {
  const response = await adminFetch(url, { cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(result.message || "Unable to load completed tasks.");
  return result;
}

export default function CompletedCalendar({
  hideTimer = false,
  version = 0,
}: {
  hideTimer?: boolean;
  version?: number;
}) {
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selected, setSelected] = useState<string | null>(dayKey(new Date()));

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [dayTasks, setDayTasks] = useState<DoneTask[]>([]);
  const [loadingYear, setLoadingYear] = useState(false);
  const [loadingDay, setLoadingDay] = useState(false);
  const [error, setError] = useState("");
  const [showDay, setShowDay] = useState(false);

  const yearCache = useRef(new Map<string, Record<string, number>>());
  const dayCache = useRef(new Map<string, DoneTask[]>());
  const today = new Date();
  const year = month.getFullYear();
  const thisYear = today.getFullYear();

  // New completion -> forget everything loaded so far.
  useEffect(() => {
    yearCache.current.clear();
    dayCache.current.clear();
  }, [version]);

  // Per-day counts for the year being viewed.
  useEffect(() => {
    const key = `${version}:${year}`;
    const hit = yearCache.current.get(key);
    if (hit) {
      setCounts(hit);
      setLoadingYear(false);
      return;
    }

    let active = true;
    setLoadingYear(true);
    setError("");
    (async () => {
      try {
        const result = await getJson(
          `/api/admin/my-tasks/completed/summary?year=${year}`,
        );
        if (!active) return;
        yearCache.current.set(key, result.data ?? {});
        setCounts(result.data ?? {});
      } catch (failure) {
        if (active)
          setError(
            failure instanceof Error ? failure.message : "Unable to load.",
          );
      } finally {
        if (active) setLoadingYear(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [year, version]);

  // The tasks of the selected day.
  useEffect(() => {
    if (!selected) {
      setDayTasks([]);
      setLoadingDay(false);
      return;
    }
    const key = `${version}:${selected}`;
    const hit = dayCache.current.get(key);
    if (hit) {
      setDayTasks(hit);
      setLoadingDay(false);
      return;
    }

    let active = true;
    setLoadingDay(true);
    setError("");
    setDayTasks([]);
    (async () => {
      try {
        const result = await getJson(
          `/api/admin/my-tasks/completed?date=${selected}`,
        );
        if (!active) return;
        dayCache.current.set(key, result.data ?? []);
        setDayTasks(result.data ?? []);
      } catch (failure) {
        if (active)
          setError(
            failure instanceof Error ? failure.message : "Unable to load.",
          );
      } finally {
        if (active) setLoadingDay(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selected, version]);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const end = addDays(startOfWeek(endOfMonth(month), { weekStartsOn: 0 }), 6);
    const list: Date[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) list.push(d);
    return list;
  }, [month]);

  const monthTotal = useMemo(
    () =>
      Object.entries(counts).reduce(
        (sum, [key, n]) =>
          key.startsWith(format(month, "yyyy-MM")) ? sum + n : sum,
        0,
      ),
    [counts, month],
  );

  const dayTotalSeconds = dayTasks.reduce(
    (sum, task) => sum + task.worked_seconds,
    0,
  );

  const atCurrentMonth = isSameMonth(month, today);
  const years: number[] = [];
  for (let y = thisYear; y >= FIRST_YEAR; y--) years.push(y);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Completed tasks
          </h2>
          <p className="text-sm text-slate-500">
            Pick a day to see what you finished ·{" "}
            <span className="tabular-nums">{monthTotal}</span> this month
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Year"
            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm"
            onChange={(event) => {
              const next = new Date(month);
              next.setFullYear(Number(event.target.value));
              setMonth(startOfMonth(next));
              setSelected(null);
            }}
            value={year}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <span className="mx-1 min-w-24 text-center text-sm font-semibold text-slate-900">
            {format(month, "MMMM")}
          </span>
          <Button
            onClick={() => {
              setMonth(startOfMonth(new Date()));
              setSelected(dayKey(new Date()));
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            Today
          </Button>
          <Button
            aria-label="Previous month"
            disabled={year === FIRST_YEAR && month.getMonth() === 0}
            onClick={() => {
              setMonth((value) => subMonths(value, 1));
              setSelected(null);
            }}
            size="icon"
            type="button"
            variant="outline"
          >
            <ChevronLeft />
          </Button>
          <Button
            aria-label="Next month"
            disabled={atCurrentMonth}
            onClick={() => {
              setMonth((value) => addMonths(value, 1));
              setSelected(null);
            }}
            size="icon"
            type="button"
            variant="outline"
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Calendar */}
        <div className="relative border-b border-slate-200 lg:border-b-0 lg:border-r">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
            {WEEKDAYS.map((day) => (
              <div
                className="py-2 text-center text-xs font-medium text-slate-500"
                key={day}
              >
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((day) => {
              const key = dayKey(day);
              const inMonth = isSameMonth(day, month);
              const count = inMonth ? (counts[key] ?? 0) : 0;
              const isToday = isSameDay(day, today);
              const isSelected = selected === key;
              return (
                <button
                  aria-pressed={isSelected}
                  className={`flex h-16 flex-col items-center gap-1 border-b border-r border-slate-100 p-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                    isSelected
                      ? "bg-blue-50 ring-1 ring-inset ring-blue-500"
                      : inMonth
                        ? "hover:bg-slate-50"
                        : "bg-slate-50/70"
                  }`}
                  disabled={!inMonth || day > today}
                  key={key}
                  onClick={() => setSelected(isSelected ? null : key)}
                  type="button"
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-sm tabular-nums ${
                      isToday
                        ? "bg-blue-600 font-semibold text-white"
                        : inMonth
                          ? "text-slate-800"
                          : "text-slate-300"
                    }`}
                  >
                    {format(day, "d")}
                  </span>
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                        count >= 7
                          ? "bg-emerald-700 text-white"
                          : count >= 5
                            ? "bg-emerald-500 text-white"
                            : count >= 3
                              ? "bg-emerald-200 text-emerald-900"
                              : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {count} done
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {loadingYear && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/60">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            </div>
          )}
        </div>

        {/* Selected day */}
        <div className="max-h-[420px] overflow-y-auto p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span>{selected ? fmtDay(selected) : "Pick a day"}</span>
            {selected && !loadingDay && (
              <span className="font-normal text-slate-500">
                · {dayTasks.length}
              </span>
            )}
            {loadingDay && (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            )}
            {!loadingDay && dayTasks.length > 0 && (
              <button
                className="ml-auto shrink-0 text-xs font-medium text-blue-700 hover:underline"
                onClick={() => setShowDay(true)}
                type="button"
              >
                View all
              </button>
            )}
          </div>

          {error && (
            <p
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800"
              role="alert"
            >
              {error}
            </p>
          )}

          {!error && !selected && (
            <p className="py-8 text-center text-sm text-slate-500">
              Click a day with a green “done” badge.
            </p>
          )}

          {!error && selected && !loadingDay && dayTasks.length === 0 && (
            <p className="py-8 text-center text-sm text-slate-500">
              No completed tasks on this day.
            </p>
          )}

          <ul className="space-y-2">
            {dayTasks.map((task) => (
              <li
                className="rounded-xl border border-slate-200 px-3 py-2.5"
                key={task.id}
              >
                {task.project && (
                  <p className="break-words text-xs font-semibold uppercase tracking-wide text-blue-700 [overflow-wrap:anywhere]">
                    {task.project}
                  </p>
                )}
                <p className="break-words text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
                  {task.particulars}
                </p>
                {task.last_remark && (
                  <p className="mt-0.5 whitespace-pre-line break-words text-xs italic text-slate-500 [overflow-wrap:anywhere]">
                    “{task.last_remark}”
                  </p>
                )}
                <p className="mt-1 text-xs tabular-nums text-slate-500">
                  {hideTimer
                    ? `Started ${fmtStamp(task.started_at)} · Ended ${fmtStamp(task.completed_at)}`
                    : `${fmtShort(task.worked_seconds)} · done ${fmtTime(task.completed_at)}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* One modal with every completed task of the selected day */}
      <Dialog onOpenChange={setShowDay} open={showDay}>
        <DialogContent className="flex max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-2xl flex-col rounded-2xl border-slate-200 bg-white">
          <DialogHeader className="text-left">
            <DialogTitle>
              {selected ? fmtDay(selected) : "Completed tasks"}
            </DialogTitle>
            <DialogDescription>
              {dayTasks.length} completed{" "}
              {dayTasks.length === 1 ? "task" : "tasks"}
              {!hideTimer && ` · ${fmtShort(dayTotalSeconds)} total`}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden">
            {dayTasks.map((task) => (
              <div
                className="min-w-0 space-y-2 rounded-xl border border-slate-200 px-4 py-3"
                key={task.id}
              >
                {task.project && (
                  <p className="break-words text-xs font-semibold uppercase tracking-wide text-blue-700 [overflow-wrap:anywhere]">
                    {task.project}
                  </p>
                )}
                <p className="whitespace-pre-line break-words text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
                  {task.particulars}
                  {task.priority === "urgent" && (
                    <span className="ml-2 text-xs font-semibold text-rose-600">
                      Urgent
                    </span>
                  )}
                </p>
                {task.details && (
                  <p className="whitespace-pre-line break-words text-sm text-slate-600 [overflow-wrap:anywhere]">
                    {task.details}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>Started {fmtStamp(task.started_at)}</span>
                  <span>Ended {fmtStamp(task.completed_at)}</span>
                  {!hideTimer && (
                    <span className="tabular-nums">
                      Time {fmtShort(task.worked_seconds)}
                      {task.estimated_minutes
                        ? ` of ${fmtShort(task.estimated_minutes * 60)}`
                        : ""}
                    </span>
                  )}
                  {task.due_date && (
                    <span>
                      Due{" "}
                      {format(
                        new Date(`${task.due_date.slice(0, 10)}T00:00:00`),
                        "MMM d",
                      )}
                    </span>
                  )}
                </div>

                <p className="pt-1 text-xs font-semibold text-slate-900">
                  Comments, notes & progress updates
                </p>

                {/* Latest remark, kung wala ito sa listahan ng updates */}
                {task.last_remark &&
                  !(task.updates ?? []).some(
                    (update) => update.remarks === task.last_remark,
                  ) && (
                    <div className="rounded-lg bg-blue-50 px-3 py-2">
                      <p className="text-xs font-semibold text-blue-800">
                        Latest note
                      </p>
                      <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-700 [overflow-wrap:anywhere]">
                        {task.last_remark}
                      </p>
                    </div>
                  )}

                {!task.last_remark && (task.updates ?? []).length === 0 && (
                  <p className="text-sm text-slate-400">No notes saved.</p>
                )}

                {(task.updates ?? []).map((update, index) => (
                  <div
                    className="min-w-0 rounded-lg bg-slate-50 px-3 py-2"
                    key={`${update.created_at}-${index}`}
                  >
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-semibold tabular-nums text-slate-900">
                        {update.progress}%
                      </span>
                      <span className="text-slate-500">
                        {fmtStamp(update.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-700 [overflow-wrap:anywhere]">
                      {update.remarks || (
                        <span className="text-slate-400">No remarks</span>
                      )}
                    </p>
                    {update.updated_by_name && (
                      <p className="mt-1 text-xs text-slate-500">
                        by {update.updated_by_name}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button
              onClick={() => setShowDay(false)}
              type="button"
              variant="outline"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
