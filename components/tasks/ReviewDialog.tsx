"use client";
// components/tasks/ReviewDialog.tsx

import { useState } from "react";
import { Check, Loader, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Decision = "accept" | "revise";

export type ReviewScore = 1 | 2 | 3 | 4;

// The score is for evaluation only. It is never shown to the employee,
// who only ever sees the label.
export const REVIEW_OPTIONS: { score: ReviewScore; label: string }[] = [
  { score: 4, label: "Exceeded expectations" },
  { score: 3, label: "Met requirements" },
  { score: 2, label: "Accepted with minor differences" },
  { score: 1, label: "Accepted with gaps" },
];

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
  note: string;
  onNoteChange: (note: string) => void;
  score: ReviewScore | null;
  onScoreChange: (score: ReviewScore | null) => void;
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

// Fixed quick-picks for revision requests. Not AI-generated.
const REVISE_OPTIONS = [
  "Please correct the title and resubmit.",
  "Some parts are missing or incomplete.",
  "Please follow the instructions in the task details.",
  "Please double-check for errors and typos.",
  "Needs more detail.",
];

const NOTE_MAX = 450;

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
  note,
  onNoteChange,
  score,
  onScoreChange,
  reviewing,
  error,
  onSubmit,
  onClose,
}: Props & { task: ReviewTask }) {
  // Nothing is preselected: the reviewer has to choose on purpose.
  const [decision, setDecision] = useState<Decision | null>(null);

  const busy = reviewing !== null;
  const hasNote = note.trim() !== "";
  const missingNote = decision === "revise" && !hasNote;
  const missingScore = decision === "accept" && score === null;

  // Switching Accept <-> Needs revision clears the note and the score, so
  // nothing from one decision leaks into the other.
  function chooseDecision(value: Decision) {
    if (value === decision) return;
    setDecision(value);
    onNoteChange("");
    onScoreChange(null);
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

      {/* ACCEPT: pick one feedback option (required). Score stays hidden. */}
      {decision === "accept" && (
        <fieldset disabled={busy}>
          <legend className="mb-2 text-sm font-semibold text-slate-900">
            2. Feedback (required)
          </legend>
          <div className="space-y-2">
            {REVIEW_OPTIONS.map((option) => {
              const on = score === option.score;
              return (
                <label
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition focus-within:ring-2 focus-within:ring-blue-500 ${
                    on
                      ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900"
                      : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"
                  }`}
                  key={option.score}
                >
                  <input
                    checked={on}
                    className="h-4 w-4 accent-emerald-600"
                    name="review-feedback"
                    onChange={() => onScoreChange(option.score)}
                    type="radio"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {decision && (
        <div>
          <label
            className="mb-1.5 block text-sm font-semibold text-slate-900"
            htmlFor="review-note"
          >
            {decision === "revise"
              ? "2. What needs to be fixed? (required)"
              : "3. Additional note (optional)"}
          </label>

          {/* Quick picks only for revisions */}
          {decision === "revise" && (
            <div
              aria-label="Quick feedback"
              className="mb-2 flex flex-wrap gap-1.5"
              role="group"
            >
              {REVISE_OPTIONS.map((option) => {
                const on = note.includes(option);
                return (
                  <button
                    aria-pressed={on}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 ${
                      on
                        ? "border-orange-500 bg-orange-50 text-orange-800"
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
                : "Add a comment for the employee (optional)."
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
          disabled={busy || !decision || missingNote || missingScore}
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
