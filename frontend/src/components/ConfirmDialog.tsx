import { useEffect, useId, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { Display, Mono } from "./Typography";

/**
 * A blocking yes or no, for actions that cannot be undone.
 *
 * Cancel takes the initial focus rather than the confirm button, so someone who hits Enter
 * out of habit backs out instead of destroying something.
 */
export function ConfirmDialog({
  eyebrow,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  eyebrow: string;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
        aria-label="Cancel"
        onClick={onCancel}
      />

      <div className="relative w-full max-w-[420px] min-w-0 figma-card shadow-[0_16px_48px_rgba(26,31,54,0.14)]">
        <div className="px-6 pt-6">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={13} className="text-destructive shrink-0" />
            <Mono className="text-[10px] text-muted-foreground tracking-widest">{eyebrow}</Mono>
          </div>
          <Display id={titleId} className="text-xl font-bold block text-foreground break-words">
            {title}
          </Display>
          <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{body}</p>
        </div>

        <div className="flex justify-end gap-2 px-6 py-5">
          <button
            type="button"
            ref={cancelRef}
            onClick={onCancel}
            className="text-sm px-4 py-2 rounded-lg border border-border text-foreground hover:bg-muted/50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="text-sm px-4 py-2 rounded-lg bg-destructive text-white font-medium hover:opacity-90 active:scale-[0.98] transition-all"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
