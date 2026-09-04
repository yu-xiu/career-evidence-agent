import { useEffect, useId, useRef } from "react";
import { Plus } from "lucide-react";
import { parseCustomQuestions } from "../lib/interview";
import { Display, Mono } from "./Typography";

/**
 * Type your own interview questions into the bank.
 *
 * Behind a button rather than on the page, because a tall text box sitting next to the
 * simulator reads as the place to write an answer.
 *
 * The draft lives on the page, so closing this and reopening it keeps what was typed.
 */
export function CustomQuestionsDialog({
  value,
  busy,
  onChange,
  onAdd,
  onClose,
}: {
  value: string;
  /** Adding is a model call now, since it sorts what was typed into a topic. */
  busy: boolean;
  onChange: (next: string) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const boxRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const ready = parseCustomQuestions(value).length;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[560px] min-w-0 figma-card shadow-[0_16px_48px_rgba(26,31,54,0.14)]">
        <div className="px-6 pt-6">
          <Mono className="label-xs text-primary tracking-widest block mb-2">
            CUSTOMIZE QUESTIONS
          </Mono>
          <Display id={titleId} className="text-xl font-bold block text-foreground">
            Add your own
          </Display>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
            One question per line. They join the bank with the generated ones, sorted into the
            same topics. You answer them later in the simulator.
          </p>

          <textarea
            ref={boxRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={"Tell me about a time you disagreed with leadership\nHow would you design a caching layer"}
            className="mt-4 w-full h-40 bg-muted/40 border border-border rounded-lg p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
          />
          <Mono className="label-xs text-muted-foreground block mt-2">
            {busy
              ? "Sorting into topics…"
              : ready === 0
                ? "Nothing to add yet"
                : `${ready} question${ready === 1 ? "" : "s"} ready`}
          </Mono>
        </div>

        <div className="flex justify-end gap-2 px-6 py-5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-sm px-4 py-2 rounded-lg border border-border text-foreground hover:bg-muted/50 transition-colors disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={ready === 0 || busy}
            onClick={onAdd}
            className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg font-medium transition-all ${
              ready === 0 || busy
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
            }`}
          >
            <Plus size={13} />
            {busy ? "Adding…" : "Add to bank"}
          </button>
        </div>
      </div>
    </div>
  );
}
