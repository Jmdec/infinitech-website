"use client";
// components/tasks/ReviewDialog.tsx

import { useEffect, useState } from "react";
import { Check, Loader, RotateCcw } from "lucide-react";
import AiSummary from "@/components/tasks/AiSummary";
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

type Decision = "accept" | "revise";

type ReviewTask = {
  id: number;
  employee_name: string;
  particulars: string;
  details: string | null;
};

type Props = {
  task: ReviewTask | null;
  remark: string | null;
  /** e.g. "Submitted Dec 1, 1:10 PM · 2h 5m worked" */
  meta: string;
  hideTimer: boolean;
  note: string;
  onNoteChange: (note: string) => void;
  reviewing: Decision | null;
  error: string;
  onSubmit: (decision: Decision) => void;
  onClose: () => void;
};

const CHOICES = [
  {
    value: "revise",
    label: "Needs revision",
    hint: "Send it back to be fixed",
    Icon: RotateCcw,
    selected: "border-orange-500 bg-orange-50 text-orange-800",
  },
  {
    value: "accept",
    label: "Accept",
    hint: "The work is approved",
    Icon: Check,
    selected: "border-emerald-600 bg-emerald-50 text-emerald-800",
  },
] as const;

// Fallback quick-pick feedback. Used while the server is slow, when the
// request fails, or when suggestions are disabled (hideTimer).
const FEEDBACK_OPTIONS: Record<Decision, string[]> = {
  revise: [
    "Please correct the title and resubmit.",
    "Some parts are missing or incomplete.",
    "Please follow the instructions in the task details.",
    "Please double-check for errors and typos.",
    "Needs more detail.",
  ],
  accept: [
    "Good job!",
    "Great work, thank you!",
    "Complete and well done.",
    "Approved. Keep it up!",
  ],
};

const NOTE_MAX = 450;
const SUGGEST_TIMEOUT_MS = 8000;

type Suggestions = { items: string[]; ai: boolean };

// Context-aware chips from the server (rules, or Ollama when enabled),
// fetched once per decision while the dialog stays open on this task.
// Any failure or timeout falls back to FEEDBACK_OPTIONS.
function useSuggestions(
  taskId: number,
  decision: Decision | null,
  enabled: boolean,
) {
  const [results, setResults] = useState<
    Partial<Record<Decision, Suggestions>>
  >({});

  useEffect(() => {
    if (!decision || results[decision]) return;

    if (!enabled) {
      setResults((r) => ({
        ...r,
        [decision]: { items: FEEDBACK_OPTIONS[decision], ai: false },
      }));
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(),
      SUGGEST_TIMEOUT_MS,
    );

    (async () => {
      let value: Suggestions = { items: FEEDBACK_OPTIONS[decision], ai: false };
      try {
        const response = await adminFetch(
          "/api/admin/task-management/ai/review/suggestions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ task_id: taskId, decision }),
            signal: controller.signal,
          },
        );
        const json = await response.json().catch(() => ({}));
        if (
          response.ok &&
          Array.isArray(json.suggestions) &&
          json.suggestions.length > 0
        ) {
          value = {
            items: json.suggestions as string[],
            // "AI-suggested" label only when a real model wrote them.
            ai: json.driver === "ollama",
          };
        }
      } catch {
        /* timeout or network error: keep the fallback */
      } finally {
        window.clearTimeout(timer);
      }
      if (!cancelled) setResults((r) => ({ ...r, [decision]: value }));
    })();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decision, enabled, taskId]);

  const current = decision ? results[decision] : undefined;
  return { current, loading: Boolean(decision) && !current };
}

export default function ReviewDialog({ task, onClose, ...props }: Props) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && !props.reviewing) onClose();
      }}
      open={Boolean(task)}
    >
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-2xl border-slate-200 bg-white">
        <DialogHeader className="text-left">
          <DialogTitle>Review submitted task</DialogTitle>
          <DialogDescription>{task?.employee_name}</DialogDescription>
        </DialogHeader>

        {/* Mounted only while open, so the choice resets every time. */}
        {task && (
          <ReviewBody key={task.id} onClose={onClose} task={task} {...props} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReviewBody({
  task,
  remark,
  meta,
  hideTimer,
  note,
  onNoteChange,
  reviewing,
  error,
  onSubmit,
  onClose,
}: Props & { task: ReviewTask }) {
  // Nothing is preselected: the reviewer has to choose on purpose.
  const [decision, setDecision] = useState<Decision | null>(null);

  // Same rule as AiSummary: Multimedia (hideTimer) gets the plain presets,
  // because some suggestions are based on time vs. estimate.
  const { current: suggestions, loading: suggesting } = useSuggestions(
    task.id,
    decision,
    !hideTimer,
  );

  const busy = reviewing !== null;
  const hasNote = note.trim() !== "";
  const missingNote = decision === "revise" && !hasNote;

  // Switching Accept <-> Needs revision clears the note, so a leftover
  // "Good job!" never ends up in a revision request (and vice versa).
  function chooseDecision(value: Decision) {
    if (value === decision) return;
    setDecision(value);
    onNoteChange("");
  }

  // Click a preset to add it to the note. Click again to remove it.
  function toggleOption(text: string) {
    if (note.includes(text)) {
      onNoteChange(
        note
          .replace(text, "")
          .replace(/\n{2,}/g, "\n")
          .trim(),
      );
      return;
    }
    const next = note.trim() ? `${note.trim()}\n${text}` : text;
    if (next.length > NOTE_MAX) return;
    onNoteChange(next);
  }

  return (
    <>
      <div className="min-w-0 space-y-1 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
        <p className="whitespace-pre-line break-words text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">
          {task.particulars}
        </p>
        {task.details && (
          <p className="whitespace-pre-line break-words text-sm text-slate-600 [overflow-wrap:anywhere]">
            {task.details}
          </p>
        )}
        {remark && (
          <p className="whitespace-pre-line break-words text-xs italic text-slate-600 [overflow-wrap:anywhere]">
            Latest: “{remark}”
          </p>
        )}
        <p className="text-xs text-slate-500">{meta}</p>
      </div>

      {!hideTimer && (
        <AiSummary url={`/api/admin/task-management/ai/review/${task.id}`} />
      )}

      <fieldset disabled={busy}>
        <legend className="mb-2 text-sm font-semibold text-slate-900">
          1. Choose your decision
        </legend>
        <div className="grid grid-cols-2 gap-3">
          {CHOICES.map(({ value, label, hint, Icon, selected }) => (
            <label className="cursor-pointer" key={value}>
              <input
                checked={decision === value}
                className="peer sr-only"
                name="review-decision"
                onChange={() => chooseDecision(value)}
                type="radio"
                value={value}
              />
              <span
                className={`flex h-full flex-col items-center gap-1 rounded-xl border-2 px-3 py-3 text-center transition peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 ${
                  decision === value
                    ? selected
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                }`}
              >
                <Icon aria-hidden="true" className="h-5 w-5" />
                <span className="text-sm font-semibold">{label}</span>
                <span className="text-xs">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {decision && (
        <div>
          <label
            className="mb-1.5 block text-sm font-semibold text-slate-900"
            htmlFor="review-note"
          >
            {decision === "revise"
              ? "2. What needs to be fixed? (required)"
              : "2. Feedback (optional)"}
          </label>

          {/* Quick feedback options */}
          <div
            aria-busy={suggesting}
            aria-label="Quick feedback"
            className="mb-2 flex flex-wrap gap-1.5"
            role="group"
          >
            {suggesting
              ? [144, 112, 128, 96].map((w) => (
                  <span
                    aria-hidden="true"
                    className="h-6 animate-pulse rounded-full bg-slate-100"
                    key={w}
                    style={{ width: `${w}px` }}
                  />
                ))
              : suggestions?.items.map((option) => {
                  const on = note.includes(option);
                  return (
                    <button
                      aria-pressed={on}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 ${
                        on
                          ? decision === "accept"
                            ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                            : "border-orange-500 bg-orange-50 text-orange-800"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      }`}
                      disabled={busy}
                      key={option}
                      onClick={() => toggleOption(option)}
                      type="button"
                    >
                      {option}
                    </button>
                  );
                })}
          </div>
          {suggestions?.ai && (
            <p className="-mt-1 mb-2 text-[11px] text-slate-400">
              AI-suggested. Edit as needed.
            </p>
          )}

          <textarea
            className="min-h-[96px] w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            disabled={busy}
            id="review-note"
            maxLength={NOTE_MAX}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder={
              decision === "revise"
                ? "Pick an option above or type your own note."
                : "Pick an option above or type your own feedback."
            }
            value={note}
          />
          <p className="mt-1 text-right text-xs tabular-nums text-slate-400">
            {note.length}/{NOTE_MAX}
          </p>

          {decision === "accept" && hasNote && (
            <p className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              You are about to <strong>accept</strong> this task. If your note
              asks for changes, choose <strong>Needs revision</strong> instead.
            </p>
          )}
        </div>
      )}

      {error && (
        <p
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          role="alert"
        >
          {error}
        </p>
      )}

      <DialogFooter className="gap-2">
        <Button
          disabled={busy}
          onClick={onClose}
          type="button"
          variant="outline"
        >
          Cancel
        </Button>
        <Button
          className={
            decision === "accept"
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : decision === "revise"
                ? "bg-orange-600 text-white hover:bg-orange-700"
                : "bg-slate-300 text-slate-700"
          }
          disabled={busy || !decision || missingNote}
          onClick={() => {
            if (decision) onSubmit(decision);
          }}
          type="button"
        >
          {busy && <Loader className="mr-2 h-4 w-4 animate-spin" />}
          {decision === "accept"
            ? "Confirm accept"
            : decision === "revise"
              ? "Send for revision"
              : "Choose a decision first"}
        </Button>
      </DialogFooter>
    </>
  );
}
