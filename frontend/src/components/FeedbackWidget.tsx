import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { ApiError } from "../lib/api";
import { sendFeedback } from "../lib/feedback";
import { Display, Mono } from "./Typography";

type Props = {
  pageLabel: string;
  replyEmail?: string;
};

export function FeedbackWidget({ pageLabel, replyEmail = "" }: Props) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState(replyEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setEmail((current) => current || replyEmail);
    const t = window.setTimeout(() => textareaRef.current?.focus(), 50);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, replyEmail]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendFeedback({
        message: text,
        replyEmail: email.trim() || undefined,
        page: pageLabel,
      });
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setOpen(false);
    setError(null);
    setSent(false);
  }

  return (
    <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] z-[60]">
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="mb-3 w-[min(100vw-2.5rem,22rem)] rounded-xl border border-border bg-card p-4 sm:p-5"
          style={{ boxShadow: "0 16px 40px rgba(26,31,54,0.16)" }}
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                FEEDBACK
              </Mono>
              <Display id={titleId} className="text-lg font-bold block text-foreground">
                Leave a comment
              </Display>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="shrink-0 w-8 h-8 -mr-1 -mt-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors inline-flex items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>

          {sent ? (
            <div className="min-w-0">
              <p className="text-sm text-foreground leading-relaxed">
                Thanks. Your note is on its way.
              </p>
              <button
                type="button"
                onClick={close}
                className="mt-4 w-full py-2.5 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="min-w-0 space-y-3">
              <p className="text-sm text-muted-foreground leading-relaxed">
                Bugs, ideas, or anything unclear. We read every note.
              </p>
              <textarea
                ref={textareaRef}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                maxLength={4000}
                required
                placeholder="Write your comment"
                className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/25 resize-y"
              />
              <div className="min-w-0">
                <label className="block mb-1.5">
                  <Mono className="label-xs text-muted-foreground tracking-widest">
                    YOUR EMAIL (OPTIONAL)
                  </Mono>
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="So we can reply"
                  className="w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
              </div>
              {error && <p className="text-sm text-destructive leading-snug">{error}</p>}
              <button
                type="submit"
                disabled={busy || !message.trim()}
                className="w-full py-2.5 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-60 active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2"
              >
                {busy ? "Sending…" : "Send comment"}
                {!busy && <Send size={14} />}
              </button>
            </form>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-label={open ? "Close comments" : "Leave a comment"}
        className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.96] transition-all"
        style={{ boxShadow: "0 8px 24px rgba(79,110,158,0.35)" }}
      >
        {open ? <X size={20} /> : <MessageCircle size={20} />}
      </button>
    </div>
  );
}
