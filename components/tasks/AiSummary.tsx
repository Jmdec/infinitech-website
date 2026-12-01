"use client";
// components/tasks/AiSummary.tsx
import { useEffect, useState } from "react";
import { Loader, Sparkles } from "lucide-react";
import { adminFetch } from "@/lib/admin-fetch";

type Result = {
  summary: string;
  driver: string;
  risks?: { task_id: number; task: string; reasons: string[] }[];
};

// Splits the summary text into short facts and the employee's own report.
function readSummary(summary: string) {
  const [main, ...rest] = summary
    // The task title is already shown above the summary.
    .replace(/^\s*[“"][^”"]*[”"]\s*:\s*/, "")
    .split(/What the employee reported:\s*/i);
  const facts = main
    .split(/(?<=\.)\s+/)
    .map((fact) => fact.trim().replace(/\.$/, ""))
    .filter(Boolean);
  return { facts, report: rest.join(" ").trim() };
}

export default function AiSummary({ url }: { url: string }) {
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    const unavailable =
      "Summary unavailable. You can still continue without it.";
    // Never leave the spinner running, even if the request does not finish.
    const timer = setTimeout(() => active && setError(unavailable), 20_000);
    adminFetch(url, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        // An error reply has no summary, so show a message instead of loading forever.
        if (!response.ok || !body?.data?.summary)
          throw new Error(`Summary request failed (${response.status})`);
        if (!active) return;
        setError("");
        setData(body.data);
      })
      .catch((failure) => {
        console.warn(url, failure);
        if (active) setError(unavailable);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [url]);

  if (error) return <p className="text-xs text-slate-500">{error}</p>;

  if (!data)
    return (
      <p
        className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-3 text-xs text-slate-600"
        role="status"
      >
        <Loader aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
        Loading summary…
      </p>
    );

  const { facts, report } = readSummary(data.summary);

  return (
    <div className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-700">
        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
        Quick summary
      </p>

      {facts.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {facts.map((fact, index) => (
            <li
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700 [overflow-wrap:anywhere]"
              key={index}
            >
              {fact}
            </li>
          ))}
        </ul>
      )}

      {report && (
        <div className="border-l-2 border-violet-300 pl-3">
          <p className="text-xs text-slate-500">Employee’s report</p>
          <p className="whitespace-pre-line text-sm text-slate-800 [overflow-wrap:anywhere]">
            {report}
          </p>
        </div>
      )}

      {data.risks?.map((r) => (
        <p
          className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800"
          key={r.task_id}
        >
          <span className="font-semibold">May need help:</span> {r.task}:{" "}
          {r.reasons.join("; ")}
        </p>
      ))}
    </div>
  );
}
