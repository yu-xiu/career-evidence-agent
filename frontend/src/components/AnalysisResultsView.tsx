import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, XCircle } from "lucide-react";
import { answerFollowup } from "../lib/analysis";
import type { AnalysisResult, AnalysisTab, FollowupAnswerKind, Page } from "../types";
import { Display, Mono } from "./Typography";

const TABS: { id: AnalysisTab; label: string }[] = [
  { id: "match", label: "Job Match" },
  { id: "evidence", label: "Evidence Map" },
  { id: "gaps", label: "Skill Gaps" },
  { id: "followups", label: "Evidence Follow-ups" },
];

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";
const CARD_SHADOW_SOFT = "0 2px 8px rgba(26,31,54,0.04)";
const SCORE_SHADOW = "0 2px 12px rgba(67,97,238,0.14)";

type AnalysisResultsViewProps = {
  data: AnalysisResult;
  onChange?: (next: AnalysisResult) => void;
  setPage?: (p: Page) => void;
  /** Compact showcase mode for the landing page */
  showcase?: boolean;
};

export function AnalysisResultsView({
  data,
  onChange,
  setPage,
  showcase = false,
}: AnalysisResultsViewProps) {
  const [tab, setTab] = useState<AnalysisTab>("match");
  const [mounted, setMounted] = useState(false);
  const [result, setResult] = useState(data);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setResult(data);
  }, [data]);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 120);
    return () => clearTimeout(t);
  }, []);

  async function submitFollowup(id: string, kind: FollowupAnswerKind) {
    const details = drafts[id] ?? "";

    // The landing page renders sample data that has no rows behind it.
    if (showcase) {
      setResult(resolveLocally(result, id, kind, details));
      return;
    }

    setPendingId(id);
    setError(null);
    try {
      const next = await answerFollowup(id, kind, details);
      setResult(next);
      onChange?.(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that answer.");
    } finally {
      setPendingId(null);
    }
  }

  const openFollowups = result.followups.filter((f) => !f.answer).length;

  return (
    <div className="w-full min-w-0">
      <div className="mb-8 sm:mb-10 min-w-0">
        {showcase && (
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">SAMPLE ANALYSIS</Mono>
        )}
        {!showcase && (
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">ANALYSIS RESULTS</Mono>
        )}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <Display className="text-[clamp(1.75rem,5vw,3rem)] font-bold block leading-tight text-foreground break-words">
              {result.role}
            </Display>
            <p className="text-muted-foreground mt-2 text-sm">
              {result.company} · Analyzed {result.analyzedAt}
            </p>
          </div>
          <div
            className="sm:text-center shrink-0 bg-card rounded-xl border border-border px-5 sm:px-6 py-3.5 sm:py-4 self-start"
            style={{ boxShadow: SCORE_SHADOW }}
          >
            <Display
              className="text-[clamp(2.5rem,8vw,3.75rem)] font-bold leading-none block"
              style={{ color: "#4361ee" }}
            >
              {result.overall}%
            </Display>
            <Mono className="text-[10px] text-muted-foreground block mt-1.5">OVERALL MATCH</Mono>
          </div>
        </div>
      </div>

      <div className="flex gap-1 mb-8 bg-muted p-1 rounded-lg w-fit max-w-full overflow-x-auto">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 sm:px-4 py-2 text-sm rounded-md whitespace-nowrap transition-all ${
              tab === t.id
                ? "bg-card text-foreground font-medium shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "match" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <div
            className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
            style={{ boxShadow: CARD_SHADOW }}
          >
            <Display className="text-xl font-bold block mb-6 text-foreground">Category breakdown</Display>
            <div className="space-y-5">
              {result.categories.map((c) => (
                <div key={c.label}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-foreground">{c.label}</span>
                    <Mono className="text-sm font-medium text-foreground">{c.score}%</Mono>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full ${c.color} rounded-full transition-all duration-1000 ease-out`}
                      style={{ width: mounted ? `${c.score}%` : "0%" }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-4 min-w-0">
            <div
              className="bg-card rounded-xl border border-border p-5 sm:p-6"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">SUMMARY</Mono>
              <p className="text-sm leading-relaxed text-foreground">{result.summary}</p>
            </div>
            <div className="bg-primary/5 rounded-xl border border-primary/20 p-5 sm:p-6">
              <Mono className="text-[10px] text-primary tracking-widest block mb-3">RECOMMENDATION</Mono>
              <p className="text-sm leading-relaxed text-foreground">{result.recommendation}</p>
              {setPage && (
                <button
                  type="button"
                  onClick={() => setPage("interview")}
                  className="mt-4 flex items-center gap-2 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  PRACTICE THE INTERVIEW <ChevronRight size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "evidence" && (
        <div>
          <Display className="text-2xl font-bold block mb-2 text-foreground">
            Resume + Memory → JD evidence map
          </Display>
          <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
            Each requirement is checked against your resume and Career Memory. When Memory is stronger, we recommend
            which project or experience to lead with.
          </p>
          <div
            className="bg-card rounded-xl border border-border overflow-hidden min-w-0"
            style={{ boxShadow: CARD_SHADOW }}
          >
            {result.evidence.map((e) => (
              <div
                key={e.requirement}
                className="flex items-stretch border-b border-border last:border-0 hover:bg-muted/20 transition-colors min-w-0"
              >
                <div
                  style={{
                    width: 4,
                    flexShrink: 0,
                    backgroundColor:
                      e.status === "match" ? "#059669" : e.status === "partial" ? "#b45309" : "transparent",
                  }}
                />
                <div className="flex-1 min-w-0 p-4 sm:px-5 sm:py-4 space-y-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5 shrink-0">
                      {e.status === "match" && <CheckCircle2 size={15} style={{ color: "#059669" }} />}
                      {e.status === "partial" && <AlertTriangle size={15} style={{ color: "#b45309" }} />}
                      {e.status === "gap" && <XCircle size={15} className="text-destructive" />}
                    </div>
                    <div className="min-w-0">
                      <Mono className="text-[10px] text-muted-foreground tracking-wide block mb-1">
                        JD REQUIREMENT
                      </Mono>
                      <p className="text-sm text-foreground font-medium">{e.requirement}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0 pl-0 sm:pl-8">
                    <div className="min-w-0">
                      <Mono className="text-[10px] text-muted-foreground tracking-wide block mb-1">
                        RESUME EVIDENCE
                      </Mono>
                      <p className="text-sm text-foreground/80 italic leading-relaxed">{e.resumeEvidence}</p>
                    </div>
                    <div className="min-w-0">
                      <Mono className="text-[10px] text-muted-foreground tracking-wide block mb-1">
                        CAREER MEMORY
                      </Mono>
                      <p className="text-sm text-foreground/80 leading-relaxed">{e.memoryEvidence}</p>
                    </div>
                  </div>

                  {e.bestPick && (
                    <div className="border-t border-border pt-4 pl-0 sm:pl-8">
                      <Mono className="text-[10px] text-primary tracking-wide block mb-1.5">
                        BEST FIT · {e.bestPick.kind.toUpperCase()}
                      </Mono>
                      <p className="text-sm font-medium text-foreground mb-1">{e.bestPick.name}</p>
                      <p className="text-sm text-muted-foreground leading-relaxed mb-2">{e.bestPick.why}</p>
                      <p className="text-sm text-foreground leading-relaxed">
                        <span className="text-muted-foreground">How to use: </span>
                        {e.bestPick.howToUse}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCircle2 size={12} style={{ color: "#059669" }} /> Strong match
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle size={12} style={{ color: "#b45309" }} /> Partial
            </span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <XCircle size={12} className="text-destructive" /> Not evidenced
            </span>
          </div>
        </div>
      )}

      {tab === "gaps" && (
        <div>
          <Display className="text-2xl font-bold block mb-2 text-foreground">Skill gaps by priority</Display>
          <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
            Gaps reflect overall capability from resume + Career Memory, not resume keywords alone. Each gap includes
            an action and suggested showcase projects.
          </p>
          <div className="space-y-3">
            {result.gaps.map((g) => (
              <div
                key={g.skill}
                className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
                style={{ boxShadow: CARD_SHADOW_SOFT }}
              >
                <div className="flex items-start justify-between gap-4 mb-3">
                  <Display className="text-xl font-bold text-foreground">{g.skill}</Display>
                  <span
                    className={`text-[10px] px-2 py-1 rounded-full font-medium shrink-0 ${
                      g.priority === "critical"
                        ? "bg-destructive/10 text-destructive"
                        : g.priority === "important"
                          ? "bg-amber-500/10 text-amber-600"
                          : "bg-muted text-muted-foreground"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {g.priority.toUpperCase()}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mb-4 leading-relaxed">{g.impact}</p>
                <div className="bg-muted/50 rounded-lg px-4 py-3 space-y-4">
                  <div>
                    <Mono className="text-[10px] text-primary tracking-wide block mb-1">→ ACTION</Mono>
                    <p className="text-sm text-foreground leading-relaxed">{g.action}</p>
                  </div>
                  {g.suggestedProjects.length > 0 && (
                    <div>
                      <Mono className="text-[10px] tracking-wide block mb-2" style={{ color: "#059669" }}>
                        SUGGESTED PROJECTS / SHOWCASE
                      </Mono>
                      <ul className="space-y-2">
                        {g.suggestedProjects.map((p) => (
                          <li key={p} className="flex items-start gap-2 text-sm text-foreground">
                            <span className="text-primary mt-0.5 shrink-0 leading-none">•</span>
                            <span className="leading-relaxed">{p}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "followups" && (
        <div>
          <Display className="text-2xl font-bold block mb-2 text-foreground">Evidence follow-ups</Display>
          <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
            For every partial or missing requirement, I checked your resume and Career Memory (projects + experience).
            If both are thin, I ask whether you actually did the work. I will not invent it. Your answer updates the
            evidence map.
          </p>
          <Mono className="text-[11px] text-muted-foreground block mb-6">
            {openFollowups} open · {result.followups.length - openFollowups} answered
          </Mono>

          {result.followups.length === 0 ? (
            <div className="bg-card rounded-xl border border-dashed border-border p-8 text-center">
              <p className="text-sm text-muted-foreground">
                No follow-ups. Resume and Career Memory already cover the extracted requirements.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {result.followups.map((f, i) => {
                const live = result.evidence.find((e) => e.requirement === f.requirement);
                const status = live?.status ?? f.initialStatus;
                return (
                  <div
                    key={f.id}
                    className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
                    style={{ boxShadow: CARD_SHADOW_SOFT }}
                  >
                    <div className="flex flex-wrap items-center gap-3 mb-4">
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                        <Mono className="text-[10px] text-primary font-bold">F{i + 1}</Mono>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                          status === "match"
                            ? "bg-emerald-500/10 text-emerald-700"
                            : status === "partial"
                              ? "bg-amber-500/10 text-amber-600"
                              : "bg-destructive/10 text-destructive"
                        }`}
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {status === "match" ? "STRONG" : status === "partial" ? "PARTIAL" : "NO EVIDENCE"}
                      </span>
                      <span className="text-sm font-medium text-foreground">{f.requirement}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                      <div>
                        <Mono className="text-[10px] text-muted-foreground tracking-wide block mb-1">
                          RESUME
                        </Mono>
                        <p className="text-sm text-foreground/80 italic leading-relaxed">{f.resumeSummary}</p>
                      </div>
                      <div>
                        <Mono className="text-[10px] text-muted-foreground tracking-wide block mb-1">
                          CAREER MEMORY
                        </Mono>
                        <p className="text-sm text-foreground/80 leading-relaxed">{f.memorySummary}</p>
                      </div>
                    </div>

                    <p className="text-sm text-muted-foreground leading-relaxed mb-3">{f.context}</p>
                    <p className="text-base text-foreground leading-relaxed mb-4">{f.question}</p>

                    {f.answer && f.resolution ? (
                      <div className="bg-muted/50 rounded-lg px-4 py-3 space-y-2">
                        <Mono className="text-[10px] text-primary tracking-wide block">
                          YOU ANSWERED · {f.answer.kind.toUpperCase()}
                          {f.resolution.previousStatus !== f.resolution.newStatus
                            ? ` · ${f.resolution.previousStatus} → ${f.resolution.newStatus}`
                            : ""}
                        </Mono>
                        {f.answer.details && (
                          <p className="text-sm text-foreground leading-relaxed">{f.answer.details}</p>
                        )}
                        <p className="text-sm text-muted-foreground leading-relaxed">{f.resolution.note}</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <textarea
                          value={drafts[f.id] ?? ""}
                          onChange={(e) => setDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                          placeholder="Add details if yes: project, what you did, tool, outcome. Leave blank only if a simple yes/no is enough."
                          className="w-full h-24 bg-muted/40 border border-border rounded-lg p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={pendingId === f.id}
                            onClick={() => void submitFollowup(f.id, "yes")}
                            className="px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium disabled:opacity-60"
                          >
                            {pendingId === f.id ? "Re-scoring…" : "Yes"}
                          </button>
                          <button
                            type="button"
                            disabled={pendingId === f.id}
                            onClick={() => void submitFollowup(f.id, "no")}
                            className="px-4 py-2 text-sm rounded-lg border border-border bg-card text-foreground hover:border-foreground/20 transition-colors disabled:opacity-60"
                          >
                            No
                          </button>
                          <button
                            type="button"
                            disabled={(drafts[f.id] ?? "").trim().length < 8 || pendingId === f.id}
                            onClick={() => void submitFollowup(f.id, "details")}
                            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
                              (drafts[f.id] ?? "").trim().length >= 8
                                ? "border border-primary/30 text-primary hover:bg-primary/5 font-medium"
                                : "bg-muted text-muted-foreground cursor-not-allowed"
                            }`}
                          >
                            Add details
                          </button>
                        </div>
                        {error && pendingId === null && (
                          <p className="text-sm text-destructive">{error}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {setPage && (
            <button
              type="button"
              onClick={() => setPage("interview")}
              className="mt-6 flex items-center gap-2 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              PRACTICE INTERVIEW QUESTIONS <ChevronRight size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Showcase-only: mimic the backend's re-scoring so the landing page demo responds. */
function resolveLocally(
  result: AnalysisResult,
  followupId: string,
  kind: FollowupAnswerKind,
  details: string,
): AnalysisResult {
  const followup = result.followups.find((f) => f.id === followupId);
  if (!followup) return result;

  const previousStatus =
    result.evidence.find((e) => e.requirement === followup.requirement)?.status ??
    followup.initialStatus;
  const newStatus =
    kind === "no" ? "gap" : details.trim().length >= 24 || previousStatus === "partial" ? "match" : "partial";
  const note =
    kind === "no"
      ? "Confirmed missing. This stays a real gap. Build it with a showcase project rather than claiming it."
      : previousStatus !== newStatus
        ? `Match upgraded: ${previousStatus} → ${newStatus}.`
        : "Evidence recorded.";

  return {
    ...result,
    evidence: result.evidence.map((e) =>
      e.requirement === followup.requirement ? { ...e, status: newStatus } : e,
    ),
    followups: result.followups.map((f) =>
      f.id === followupId
        ? {
            ...f,
            answer: { kind, details: details.trim(), at: new Date().toISOString() },
            resolution: { previousStatus, newStatus, note },
          }
        : f,
    ),
  };
}
