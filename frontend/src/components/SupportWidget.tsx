import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { ApiError } from "../lib/api";
import { askSupport } from "../lib/support";
import { CommentForm } from "./CommentForm";
import { Display, Mono } from "./Typography";

type Props = {
  pageLabel: string;
  signedIn: boolean;
  replyEmail?: string;
};

type Turn = {
  role: "user" | "bot";
  text: string;
  escalate?: boolean;
};

const GREETING =
  "Ask me about plans, privacy, uploads, or how a score is worked out. I answer from DaResume's own documentation, and I hand anything I am unsure of to a person.";

export function SupportWidget({ pageLabel, signedIn, replyEmail = "" }: Props) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"chat" | "comment">("chat");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const chatting = view === "chat" && signedIn;

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns, busy]);

  async function submit() {
    const question = draft.trim();
    if (!question || busy) return;

    // Read before the append, so the history sent up is the conversation the assistant
    // has already seen and does not carry the question twice.
    const history = turns.map((turn) => ({ role: turn.role, text: turn.text }));
    setTurns([...turns, { role: "user", text: question }]);
    setDraft("");
    setBusy(true);
    setError(null);
    try {
      const reply = await askSupport({ question, history, page: pageLabel });
      setTurns((prev) => [...prev, { role: "bot", text: reply.answer, escalate: reply.escalate }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the assistant.");
    } finally {
      setBusy(false);
    }
  }

  function handOver() {
    setView("comment");
    setError(null);
  }

  function close() {
    setOpen(false);
    setError(null);
    setView("chat");
  }

  /** The question to carry into the comment form, so a handover does not retype it. */
  const lastQuestion = [...turns].reverse().find((turn) => turn.role === "user")?.text ?? "";
  const lastTurn = turns[turns.length - 1];
  const offerHandover = chatting && !busy && lastTurn?.role === "bot" && !lastTurn.escalate;

  return (
    <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-[max(1.25rem,env(safe-area-inset-right))] z-[60]">
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="mb-3 flex max-h-[min(80vh,34rem)] w-[min(100vw-2.5rem,23rem)] flex-col rounded-xl border border-border bg-card p-4 sm:p-5"
          style={{ boxShadow: "0 16px 40px rgba(26,31,54,0.16)" }}
        >
          <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                {chatting ? "ASK DAR BOT" : "FEEDBACK"}
              </Mono>
              <Display id={titleId} className="text-lg font-bold block text-foreground">
                {chatting ? "Dar Bot" : "Leave a comment"}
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

          {chatting ? (
            <>
              <div
                ref={listRef}
                aria-live="polite"
                className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
              >
                <p className="text-sm text-muted-foreground leading-relaxed">{GREETING}</p>

                {turns.map((turn, index) =>
                  turn.role === "user" ? (
                    <div key={index} className="flex justify-end">
                      <p className="max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm leading-relaxed text-primary-foreground">
                        {turn.text}
                      </p>
                    </div>
                  ) : (
                    <div key={index} className="min-w-0">
                      <p className="whitespace-pre-line rounded-lg bg-muted px-3 py-2 text-sm leading-relaxed text-foreground">
                        {turn.text}
                      </p>
                      {turn.escalate && (
                        <button
                          type="button"
                          onClick={handOver}
                          className="mt-2 w-full rounded-lg bg-brand-accent py-2 text-sm font-semibold text-white transition-all hover:bg-brand-accent/90 active:scale-[0.98]"
                        >
                          Leave a message for support
                        </button>
                      )}
                    </div>
                  ),
                )}

                {busy && (
                  <p className="text-sm text-muted-foreground leading-relaxed">Looking it up…</p>
                )}
                {error && <p className="text-sm text-destructive leading-snug">{error}</p>}
              </div>

              <form
                onSubmit={(event: FormEvent) => {
                  event.preventDefault();
                  void submit();
                }}
                className="mt-3 shrink-0 space-y-2"
              >
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter sends, Shift+Enter breaks the line. The box is two rows, so
                    // most questions never need the second line.
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void submit();
                    }
                  }}
                  rows={2}
                  maxLength={1000}
                  placeholder="Ask a question"
                  className="w-full min-w-0 resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
                <button
                  type="submit"
                  disabled={busy || !draft.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90 active:scale-[0.98] disabled:opacity-60"
                >
                  {busy ? "Asking…" : "Ask"}
                  {!busy && <Send size={14} />}
                </button>
                {offerHandover && (
                  <button
                    type="button"
                    onClick={handOver}
                    className="w-full text-sm text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                  >
                    Not what you needed? Leave a message.
                  </button>
                )}
              </form>
            </>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {signedIn ? (
                <button
                  type="button"
                  onClick={() => setView("chat")}
                  className="mb-3 text-sm text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  Back to Dar Bot
                </button>
              ) : (
                <p className="mb-3 text-sm text-muted-foreground leading-relaxed">
                  Sign in to ask Dar Bot about plans, privacy, or how a score works. Otherwise
                  leave a note and we will read it.
                </p>
              )}
              <CommentForm
                pageLabel={pageLabel}
                replyEmail={replyEmail}
                initialMessage={signedIn ? lastQuestion : ""}
                onDone={close}
              />
            </div>
          )}
        </div>
      )}

      {!open && (
        <div aria-hidden className="mb-2 flex justify-end">
          <Mono
            className="label-xs tracking-widest rounded-full border border-border bg-card px-2.5 py-1 text-muted-foreground"
            style={{ boxShadow: "0 4px 12px rgba(26,31,54,0.10)" }}
          >
            ASK DAR BOT
          </Mono>
        </div>
      )}

      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-label={open ? "Close Dar Bot" : "Ask Dar Bot"}
        className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.96] transition-all"
        style={{ boxShadow: "0 8px 24px rgba(79,110,158,0.35)" }}
      >
        {open ? <X size={20} /> : <MessageCircle size={20} />}
      </button>
    </div>
  );
}
