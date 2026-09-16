import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { ApiError } from "../lib/api";
import { sendFeedback } from "../lib/feedback";
import { Mono } from "./Typography";

type Props = {
  pageLabel: string;
  replyEmail?: string;
  /** Carried over when the assistant hands a question to a person, so it is not retyped. */
  initialMessage?: string;
  onDone: () => void;
};

export function CommentForm({ pageLabel, replyEmail = "", initialMessage = "", onDone }: Props) {
  const [message, setMessage] = useState(initialMessage);
  const [email, setEmail] = useState(replyEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => textareaRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, []);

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

  if (sent) {
    return (
      <div className="min-w-0">
        <p className="text-sm text-foreground leading-relaxed">Thanks. Your note is on its way.</p>
        <button
          type="button"
          onClick={onDone}
          className="mt-4 w-full py-2.5 rounded-lg text-sm font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          Close
        </button>
      </div>
    );
  }

  return (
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
  );
}
