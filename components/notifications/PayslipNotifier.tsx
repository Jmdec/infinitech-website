"use client";
// components/notifications/PayslipNotifier.tsx
// In-app notification for new or updated payslips. Renders nothing itself.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { adminFetch } from "@/lib/admin-fetch";

// Change this if your profile page uses a different route.
const PROFILE_PATH = "/admin/my-profile";
const POLL_MS = 60_000;
const RECENT_MS = 7 * 24 * 60 * 60 * 1000;
const TOAST_ID = "payslip-notif";

type Slip = {
  year: number;
  month: number;
  cutoff: "1-15" | string;
  saved_at: string | null;
};

type Seen = Record<string, string>; // period -> saved_at

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const keyOf = (s: Slip) => `${s.year}-${s.month}-${s.cutoff}`;

const labelOf = (s: Slip) => {
  const period =
    s.cutoff === "1-15"
      ? "1-15"
      : `16-${new Date(s.year, s.month, 0).getDate()}`;
  return `${MONTHS[s.month - 1]} ${period}, ${s.year}`;
};

const readSeen = (key: string): Seen | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
};

const writeSeen = (key: string, seen: Seen) => {
  try {
    localStorage.setItem(key, JSON.stringify(seen));
  } catch {
    /* storage blocked: the notice may show again */
  }
};

export default function PayslipNotifier() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    let storageKey: string | null = null;

    const getStorageKey = async () => {
      if (storageKey) return storageKey;
      const res = await adminFetch("/api/admin/session", { cache: "no-store" });
      if (!res.ok) return null;
      const session = await res.json();
      const uid = session.user?.id ?? session.id;
      if (uid == null) return null;
      storageKey = `payslips-seen:${uid}`;
      return storageKey;
    };

    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const key = await getStorageKey();
        if (!key) return;

        const res = await adminFetch("/api/admin/my-payslips", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const slips: Slip[] = (await res.json()).data ?? [];
        if (!active) return;

        let seen = readSeen(key);

        // First run on this browser: only recent payslips count as new.
        if (!seen) {
          seen = {};
          for (const s of slips) {
            const savedAt = s.saved_at ? new Date(s.saved_at).getTime() : 0;
            if (Date.now() - savedAt > RECENT_MS) {
              seen[keyOf(s)] = s.saved_at ?? "";
            }
          }
          writeSeen(key, seen);
        }

        const known = seen;
        const fresh = slips
          .filter((s) => known[keyOf(s)] !== (s.saved_at ?? ""))
          .sort(
            (a, b) =>
              b.year - a.year ||
              b.month - a.month ||
              (b.cutoff === "1-15" ? 0 : 1) - (a.cutoff === "1-15" ? 0 : 1),
          );
        if (fresh.length === 0) return;

        const markSeen = () => {
          const next = { ...(readSeen(key) ?? {}) };
          for (const s of fresh) next[keyOf(s)] = s.saved_at ?? "";
          writeSeen(key, next);
          toast.dismiss(TOAST_ID);
        };

        const updated = fresh.length === 1 && keyOf(fresh[0]) in known;
        const message =
          fresh.length > 1
            ? `${fresh.length} new payslips are available.`
            : `${updated ? "Updated" : "New"} payslip: ${labelOf(fresh[0])}`;

        toast(
          () => (
            <div className="flex items-center gap-3 text-sm">
              <span className="font-medium text-slate-900">{message}</span>
              <button
                className="font-semibold text-blue-600 underline"
                type="button"
                onClick={() => {
                  markSeen();
                  router.push(PROFILE_PATH);
                }}
              >
                View
              </button>
              <button
                aria-label="Dismiss"
                className="text-slate-400 hover:text-slate-700"
                type="button"
                onClick={markSeen}
              >
                ✕
              </button>
            </div>
          ),
          { id: TOAST_ID, icon: "🔔", duration: Infinity },
        );
      } catch {
        /* try again on the next poll */
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      toast.dismiss(TOAST_ID);
    };
  }, [router]);

  return null;
}
