import { useState } from "react";
import { ChevronDown, ChevronRight, FileText, Sparkles } from "lucide-react";
import { formatSessionDate, loadInterviewSession } from "../lib/interview";
import type { InterviewSession, InterviewSessionSummary } from "../types";
import { Mono } from "./Typography";

/**
 * The practice filed under one company: the job description it was generated from, and the
 * questions that came back.
 *
 * Nothing here is a second copy. Every run already stores its JD and its bank in
 * `interview_sessions` against this application, so this reads what Interview wrote. The
 * question list comes from the summary the page already loaded. The JD does not, because
 * it is a whole posting per run, so opening a run fetches it. That call is free.
 */
export function PracticeFolder({
  sessions,
  onPrepareInterview,
}: {
  sessions: InterviewSessionSummary[];
  onPrepareInterview: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [full, setFull] = useState<Record<string, InterviewSession>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (full[id]) return;
    setLoadingId(id);
    setError(null);
    try {
      const session = await loadInterviewSession(id);
      setFull((current) => ({ ...current, [id]: session }));
    } catch {
      setError("Could not load the job description for that run.");
    } finally {
      setLoadingId(null);
    }
  }

  const questionTotal = sessions.reduce((sum, s) => sum + s.questionCount, 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <Mono className="label-xs text-muted-foreground tracking-widest">
          PRACTICE FOLDER
          {sessions.length > 0 &&
            ` · ${sessions.length} RUN${sessions.length === 1 ? "" : "S"} · ${questionTotal} QUESTION${
              questionTotal === 1 ? "" : "S"
            }`}
        </Mono>
        <button
          type="button"
          onClick={onPrepareInterview}
          className="flex items-center gap-1.5 label-sm text-primary hover:text-primary/80"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Sparkles size={12} /> OPEN IN INTERVIEW
        </button>
      </div>

      {error && <p className="text-sm text-destructive mb-3">{error}</p>}

      {sessions.length === 0 ? (
        <div className="border border-dashed border-border p-4">
          <p className="text-sm text-muted-foreground">
            Nothing saved yet. Prepare interview generates questions from a job description,
            and both are filed here under this company.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {sessions.map((s) => {
            const open = openId === s.id;
            const jd = full[s.id]?.jdText ?? "";
            return (
              <div key={s.id} className="border border-border bg-muted/15">
                <button
                  type="button"
                  onClick={() => void toggle(s.id)}
                  aria-expanded={open}
                  className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-muted/30 transition-colors min-w-0"
                >
                  {open ? (
                    <ChevronDown size={14} className="text-muted-foreground mt-0.5 shrink-0" />
                  ) : (
                    <ChevronRight size={14} className="text-muted-foreground mt-0.5 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-foreground font-medium break-words">
                      {s.label}
                    </span>
                    <Mono className="label-xs text-muted-foreground block mt-0.5">
                      {[
                        `${s.questionCount} question${s.questionCount === 1 ? "" : "s"}`,
                        `${s.scoredCount} scored`,
                        s.averageScore === null ? "" : `avg ${s.averageScore}`,
                        formatSessionDate(s.updatedAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Mono>
                  </span>
                </button>

                {open && (
                  <div className="border-t border-border px-3 py-3 space-y-4">
                    <div>
                      <div className="flex items-center gap-1.5 mb-1.5">
                        <FileText size={11} className="text-muted-foreground" />
                        <Mono className="label-xs text-muted-foreground tracking-widest">
                          JOB DESCRIPTION
                        </Mono>
                      </div>
                      {loadingId === s.id ? (
                        <p className="text-sm text-muted-foreground">Loading…</p>
                      ) : jd.trim() ? (
                        <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap break-words max-h-44 overflow-y-auto border border-border bg-background p-3">
                          {jd}
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          This run was saved without a job description.
                        </p>
                      )}
                    </div>

                    <div>
                      <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                        QUESTIONS GENERATED
                      </Mono>
                      {(s.previews ?? []).length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          No questions saved on this run yet.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {(s.previews ?? []).map((q) => (
                            <li key={`${s.id}-${q.index}`} className="flex items-start gap-2">
                              <Mono className="label-xs text-muted-foreground shrink-0 mt-1">
                                {String(q.index + 1).padStart(2, "0")}
                              </Mono>
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm text-foreground leading-relaxed break-words">
                                  {q.prompt}
                                </span>
                                {q.topic && (
                                  <Mono className="label-xs text-muted-foreground block mt-0.5">
                                    {q.topic.toUpperCase()}
                                  </Mono>
                                )}
                              </span>
                              <Mono
                                className={`label-xs shrink-0 mt-1 ${
                                  typeof q.score === "number"
                                    ? "text-primary"
                                    : "text-muted-foreground/60"
                                }`}
                              >
                                {typeof q.score === "number" ? q.score : "NOT ANSWERED"}
                              </Mono>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
