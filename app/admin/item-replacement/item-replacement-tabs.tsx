// File: app/admin/item-replacement/item-replacement-tabs.tsx
"use client";

import { useState } from "react";

import ReplacementRequestsPanel from "./replacement-requests-panel";
import ReplacementRequestsLogs from "./replacement-requests-logs";

type Tab = "requests" | "logs";

const TABS: [Tab, string][] = [
  ["requests", "Requests"],
  ["logs", "Logs"],
];

export default function ItemReplacementTabs() {
  const [tab, setTab] = useState<Tab>("requests");

  return (
    <div>
      <div className="flex gap-1 border-b border-slate-200 px-4">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              tab === key
                ? "border-cyan-700 text-cyan-800"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "requests" ? (
        <ReplacementRequestsPanel />
      ) : (
        <div className="p-4">
          <ReplacementRequestsLogs />
        </div>
      )}
    </div>
  );
}
