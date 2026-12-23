// Run from your project root:  node apply-tabs.mjs
import fs from "node:fs";

const file = process.argv[2] ?? "components/dashboard/EmployeeDashboard.tsx";
const original = fs.readFileSync(file, "utf8");
let s = original.replace(/\r\n/g, "\n");

const at = (text, from = 0) => {
  const i = s.indexOf(text, from);
  if (i < 0) throw new Error(`Not found: ${text}. Nothing was changed.`);
  return i;
};
if (s.includes("setTab(")) throw new Error("Tabs are already applied.");

// 1. Merge "Deadlines" and "Up next" into one queue
const qStart = at("{deadlineList.length > 0 && (");
const qEnd = s.lastIndexOf("</div>", at("{/* Targets + pet + kudos */}"));
const queue = `{todo.length > 0 && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900">My queue</h2>
                    <Link className="text-sm font-medium text-blue-700 hover:underline" href={MY_TASKS_HREF}>
                      See all {todo.length}
                    </Link>
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {[
                      ...deadlineList.filter((t) => t.status !== "in_progress"),
                      ...todo.filter((t) => !deadlineList.includes(t)),
                    ].slice(0, 6).map((task) => {
                      const due = dueOf(task);
                      const late = daysLate(task);
                      return (
                        <li className="flex items-center justify-between gap-3 py-2.5" key={task.id}>
                          <p className="min-w-0 truncate text-sm text-slate-800">
                            <span className="text-slate-400">#{task.id}</span> {task.particulars}
                          </p>
                          <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                            {due && late > 0 && (
                              <span className="font-semibold text-rose-700">{plural(late, "day", "days")} late</span>
                            )}
                            {due === todayKey && <span className="font-semibold text-amber-700">Due today</span>}
                            {task.priority === "urgent" && (
                              <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">Urgent</span>
                            )}
                            {task.progress}%{startButton(task)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            `;
s = s.slice(0, qStart) + queue + s.slice(qEnd);

// 2. Sort the sections into tabs
const marks = [
  "{/* Stat tiles */}",
  '<div className="grid gap-5 lg:grid-cols-3">',
  "{/* This week */}",
  "{/* Heatmap + insights */}",
  "{/* Focus chart + badges */}",
  "{/* Level titles + weekly leaderboard */}",
  "{/* Recent wins */}",
  "{/* OT filing",
];
const pos = marks.map((m) => at(m));
const end = s.lastIndexOf("</>", at("<Confetti burst"));
const [stats, today, week, heat, focusBadges, titles, recent, account] =
  pos.map((p, i) => s.slice(p, pos[i + 1] ?? end));

const badgeStart = focusBadges.lastIndexOf(
  "<section",
  focusBadges.indexOf(">Badges</h2>"),
);
const chart = focusBadges
  .slice(focusBadges.indexOf("<section"), badgeStart)
  .replace(" lg:col-span-3", "");
const badges = focusBadges
  .slice(badgeStart, focusBadges.lastIndexOf("</section>") + 10)
  .replace(" lg:col-span-2", "");

const panel = (name, parts) =>
  `{tab === "${name}" && (
            <>
              ${parts.join("\n")}
            </>
          )}
          `;
s =
  s.slice(0, pos[0]) +
  panel("today", [today]) +
  panel("progress", [stats, week, heat, chart, recent]) +
  panel("me", [badges, titles, account]) +
  s.slice(end);

// 3. Tab state and tab buttons
const stateLine = "const [kudosIndex, setKudosIndex] = useState(0);";
at(stateLine);
s = s.replace(
  stateLine,
  () => `${stateLine}
  const [tab, setTab] = useState<"today" | "progress" | "me">("today");`,
);

const announce = "<AnnouncementPanel />";
at(announce);
s = s.replace(
  announce,
  () => `${announce}

      <nav aria-label="Dashboard sections" className="flex gap-2">
        {(["today", "progress", "me"] as const).map((key) => (
          <button
            aria-pressed={tab === key}
            className={\`rounded-lg border px-5 py-2.5 text-sm font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 \${
              tab === key ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }\`}
            key={key}
            onClick={() => setTab(key)}
            type="button"
          >
            {key}
          </button>
        ))}
      </nav>`,
);

// 4. Day track (new component) replaces the old "Working on" card
const rStart = at("{running ? (");
const rEnd = at("{todo.length === 0 && !running && <BreakGame />}");
s = s.slice(0, rStart) + s.slice(rEnd);
const tStart = at('{tab === "today" && (');
const grid = at('<div className="grid gap-5 lg:grid-cols-3">', tStart);
s =
  s.slice(0, grid) +
  `<DayTrack
                segments={daySegments.find((d) => d.key === todayKey)?.segments ?? []}
                nowMs={nowMs}
                goalMinutes={focusGoalMinutes}
                title={running ? \`#\${running.id} \${running.particulars}\` : "No timer running"}
                clock={running ? fmtClock(liveSeconds(running)) : "00:00:00"}
              />
              ` +
  s.slice(grid);
const imp = 'import { adminFetch } from "@/lib/admin-fetch";';
at(imp);
s = s.replace(
  imp,
  () => `${imp}\nimport DayTrack from "@/components/dashboard/DayTrack";`,
);

// 5. Weekends no longer break the streak
const miss = /(count \+= 1;\n\s*)\} else \{/;
if (!miss.test(s))
  throw new Error("Streak code not found. Nothing was changed.");
s = s.replace(
  miss,
  "$1} else if (cursor.getDay() !== 0 && cursor.getDay() !== 6) {",
);
const older = "older.setDate(older.getDate() - 1);";
at(older);
s = s.replace(
  older,
  () => `${older}
        while ((older.getDay() === 0 || older.getDay() === 6) && !active.has(dateKey(older)))
          older.setDate(older.getDate() - 1);`,
);

fs.writeFileSync(
  file.replace(/[^/\\]+$/, "DayTrack.tsx"),
  `"use client";
import Link from "next/link";

type Props = {
  segments: { id: number; start: string; end: string | null }[];
  nowMs: number;
  goalMinutes: number;
  title: string;
  clock: string;
};

export default function DayTrack({ segments, nowMs, goalMinutes, title, clock }: Props) {
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0);
  const hour = (ms: number) => (ms - midnight) / 3_600_000;
  const spans = segments.map((x) => ({
    id: x.id,
    from: Math.max(0, hour(Date.parse(x.start))),
    to: Math.min(24, hour(x.end ? Date.parse(x.end) : nowMs)),
  }));
  const first = Math.floor(Math.min(8, hour(nowMs), ...spans.map((x) => x.from)));
  const last = Math.ceil(Math.max(18, hour(nowMs), ...spans.map((x) => x.to)));
  const pct = (h: number) => ((h - first) / (last - first)) * 100;
  const label = (h: number) => \`\${h % 12 || 12} \${h % 24 < 12 ? "AM" : "PM"}\`;

  return (
    <section className="rounded-3xl bg-gradient-to-r from-sky-700 to-indigo-700 p-6 text-white shadow-lg">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-medium">{title}</h2>
          <p className="text-5xl font-bold tabular-nums sm:text-7xl">{clock}</p>
        </div>
        <Link href="/admin/my-tasks" className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-indigo-700">
          Open My Tasks
        </Link>
      </div>
      <div className="relative mt-6 h-28 border-b-4 border-white" role="img" aria-label="Today’s focus time on a timeline">
        {spans.map((x) => (
          <span key={x.id} className="absolute bottom-0 h-10 rounded-t-lg bg-cyan-200"
            style={{ left: \`\${pct(x.from)}%\`, width: \`\${Math.max(0.6, pct(x.to) - pct(x.from))}%\` }} />
        ))}
        <span className="absolute bottom-10 -translate-x-1/2 text-5xl" style={{ left: \`\${pct(hour(nowMs))}%\` }}>🐥</span>
        <span className="absolute right-0 top-0 text-xs">Goal: {Math.round(goalMinutes / 6) / 10}h focus</span>
      </div>
      <div className="mt-2 flex justify-between text-xs">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i}>{label(Math.round(first + ((last - first) * i) / 5))}</span>
        ))}
      </div>
    </section>
  );
}
`,
);

fs.writeFileSync(`${file}.bak`, original);
fs.writeFileSync(file, s);
console.log(`Updated ${file} (backup: ${file}.bak)`);
