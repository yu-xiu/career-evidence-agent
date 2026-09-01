import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Brain, Briefcase, CheckCircle2, FileText, RotateCcw, Shield, Upload } from "lucide-react";
import { AgentWorkflowView } from "../components/AgentWorkflowView";
import { AnalysisHistory } from "../components/AnalysisHistory";
import { AnalysisResultsView } from "../components/AnalysisResultsView";
import { PageShell } from "../components/PageShell";
import { QuotaWall } from "../components/QuotaWall";
import { Display, Mono } from "../components/Typography";
import { AGENT_STAGES, SAMPLE_JD, SAMPLE_JOB_TITLE, STAGE_DELAYS } from "../data/sample";
import {
  extractResumeText,
  getAnalysis,
  matchAnalysis,
  runAnalysis,
  type AnalysisSummary,
} from "../lib/analysis";
import { getAccount, type AccountSnapshot } from "../lib/account";
import { quotaBlockFrom, type QuotaBlock } from "../lib/billing";
import { titleCaseRole } from "../lib/text";
import type { AnalysisResult, Page } from "../types";

type Phase = "input" | "running" | "opening" | "results";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

/** The quota check answers long before the agent does. Holding the stepper back that long
 *  keeps a refused run from flashing the running screen on its way to the upgrade card. */
const STEPPER_DELAY_MS = 400;

const DRAFT_KEY = "daresume.analysisDraft";

type Draft = {
  resumeText: string;
  jobTitle: string;
  jdText: string;
  fileName: string | null;
  privacyMode: boolean;
};

/**
 * Checkout leaves the app, so the form has to survive the round trip on its own.
 *
 * Without this, subscribing from the wall means pasting the resume and the job description
 * again, which is the opposite of what someone who just paid to run this job wants.
 */
function saveDraft(draft: Draft): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // A blocked or full sessionStorage is not worth failing checkout over.
  }
}

function takeDraft(): Draft | null {
  const raw = sessionStorage.getItem(DRAFT_KEY);
  sessionStorage.removeItem(DRAFT_KEY);
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<Draft>;
    if (typeof saved.jdText !== "string") return null;
    return {
      resumeText: typeof saved.resumeText === "string" ? saved.resumeText : "",
      jobTitle: typeof saved.jobTitle === "string" ? saved.jobTitle : "",
      jdText: saved.jdText,
      fileName: typeof saved.fileName === "string" ? saved.fileName : null,
      privacyMode: saved.privacyMode !== false,
    };
  } catch {
    return null;
  }
}

type AnalysisPageProps = {
  setPage: (p: Page) => void;
  analysisId?: string;
  onOpenResult: (id: string) => void;
  onCloseResult: (mode?: "back" | "replace") => void;
};

export function AnalysisPage({
  setPage,
  analysisId,
  onOpenResult,
  onCloseResult,
}: AnalysisPageProps) {
  const [phase, setPhase] = useState<Phase>(analysisId ? "opening" : "input");
  const [resumeText, setResumeText] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jdText, setJdText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [agentStage, setAgentStage] = useState(-1);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<AnalysisSummary | null>(null);
  const [blocked, setBlocked] = useState<QuotaBlock | null>(null);
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [checking, setChecking] = useState(false);
  // Default on. Analysis does not need a phone number or street address, and leaving them
  // in the prompt is the one privacy leak a toggle can actually prevent.
  const [privacyMode, setPrivacyMode] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultIdRef = useRef<string | undefined>(undefined);
  const onCloseResultRef = useRef(onCloseResult);
  resultIdRef.current = result?.id;
  onCloseResultRef.current = onCloseResult;

  // The stepper walks forward on its own; the run finishes when the API answers,
  // so the last stage holds until the real result lands.
  useEffect(() => {
    if (phase !== "running") return;

    let stageIndex = 0;
    let timeoutId: ReturnType<typeof setTimeout>;

    const advance = () => {
      setAgentStage(stageIndex);
      const delay = STAGE_DELAYS[stageIndex] ?? 700;
      stageIndex++;
      if (stageIndex < AGENT_STAGES.length - 1) {
        timeoutId = setTimeout(advance, delay);
      }
    };

    timeoutId = setTimeout(advance, 280);
    return () => clearTimeout(timeoutId);
  }, [phase]);

  // URL owns which result is open. Back clears analysisId and this returns to the form.
  useEffect(() => {
    if (!analysisId) {
      setPhase((current) => (current === "results" || current === "opening" ? "input" : current));
      return;
    }
    if (resultIdRef.current === analysisId) {
      setPhase("results");
      return;
    }
    let cancelled = false;
    setError(null);
    setDuplicate(null);
    setBlocked(null);
    setPhase("opening");
    void getAnalysis(analysisId)
      .then((next) => {
        if (cancelled) return;
        setResult(next);
        setPhase("results");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not open that analysis.");
        setPhase("input");
        onCloseResultRef.current("replace");
      });
    return () => {
      cancelled = true;
    };
  }, [analysisId]);

  /** The count next to the button. A failed read hides the line rather than guessing: the
   *  route is what actually refuses a run, so a missing count costs nothing. */
  const loadAccount = useCallback(() => {
    void getAccount()
      .then(setAccount)
      .catch(() => setAccount(null));
  }, []);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  // Coming back from Stripe reloads the app, so the form is restored here rather than kept.
  useEffect(() => {
    const draft = takeDraft();
    if (!draft) return;
    setResumeText(draft.resumeText);
    setJobTitle(draft.jobTitle);
    setJdText(draft.jdText);
    setFileName(draft.fileName);
    setPrivacyMode(draft.privacyMode);
  }, []);

  const input = () => ({
    resumeText,
    // Capitalised before it leaves the form, so the stored title is the one shown. It also
    // steadies the cache: "senior pm" and "Senior PM" normalise to one fingerprint.
    jobTitle: titleCaseRole(jobTitle),
    jdText,
    resumeLabel: fileName || "pasted resume",
    privacyMode,
  });

  /** Re-running identical inputs costs money and, because the models sample, returns a
   *  slightly different score. So offer the saved result first and let the user pick. */
  const requestAnalysis = async () => {
    setError(null);
    setBlocked(null);
    setChecking(true);
    try {
      const existing = await matchAnalysis(input());
      if (existing) {
        setDuplicate(existing);
        return;
      }
    } catch {
      // A failed lookup should never block a real analysis.
    } finally {
      setChecking(false);
    }
    await startAnalysis();
  };

  const startAnalysis = async () => {
    setError(null);
    setBlocked(null);
    setDuplicate(null);
    setAgentStage(-1);
    setChecking(true);
    const stepper = setTimeout(() => {
      setChecking(false);
      setPhase("running");
    }, STEPPER_DELAY_MS);
    try {
      const next = await runAnalysis(input());
      setAgentStage(AGENT_STAGES.length - 1);
      setResult(next);
      setPhase("results");
      onOpenResult(next.id);
    } catch (err) {
      // A refused run is not a failure to report. The plan ran out, so the page stays put
      // with the inputs intact and offers the upgrade instead of a red line.
      const refused = quotaBlockFrom(err);
      if (refused) setBlocked(refused);
      else setError(err instanceof Error ? err.message : "Analysis failed.");
      setPhase("input");
    } finally {
      clearTimeout(stepper);
      setChecking(false);
      loadAccount();
    }
  };

  const openPast = (id: string) => {
    setError(null);
    setDuplicate(null);
    setBlocked(null);
    onOpenResult(id);
  };

  const acceptFile = async (file: File) => {
    setFileName(file.name);
    setError(null);
    try {
      const parsed = await extractResumeText(file);
      setResumeText(parsed.text);
    } catch (err) {
      setFileName(null);
      setError(err instanceof Error ? err.message : "Could not read that file.");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void acceptFile(file);
  };

  const missing = [
    resumeText.trim().length > 40 ? null : "your resume",
    jobTitle.trim().length > 1 ? null : "the job title",
    jdText.trim().length > 40 ? null : "the job description",
  ].filter(Boolean);
  const canAnalyze = missing.length === 0;

  const usage = account?.usage;
  const paidPeriod = account?.planId === "beta_monthly" || account?.planId === "beta_quarterly";
  const period = paidPeriod ? "this billing period" : "this month";

  // Show the wall before the click when the count already says there is nothing left, so a
  // refused run is not the way someone finds out. `blocked` is the same wall after a 402,
  // which still guards the race where the count was read a moment too early.
  const outOfRuns: QuotaBlock | null =
    account && account.planId !== "staff" && usage?.analysesLimit != null && usage.analysesLeft === 0
      ? { planId: account.planId, used: usage.analysesUsed, limit: usage.analysesLimit }
      : null;
  const wall = blocked ?? outOfRuns;

  const reset = () => {
    onCloseResult();
  };

  if (phase === "opening") {
    return (
      <PageShell>
        <Mono className="text-[11px] text-muted-foreground">Loading analysis…</Mono>
      </PageShell>
    );
  }

  if (phase === "running") {
    return (
      <PageShell>
        <div className="mb-10 min-w-0">
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">ANALYSIS</Mono>
          <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
            Running analysis
          </Display>
        </div>
        <div
          className="bg-card rounded-xl border border-border p-4 sm:p-8 min-w-0"
          style={{ boxShadow: "0 2px 12px rgba(26,31,54,0.06)" }}
        >
          <AgentWorkflowView stage={agentStage} subtitle={titleCaseRole(jobTitle) || undefined} />
        </div>
      </PageShell>
    );
  }

  if (phase === "results" && result) {
    return (
      <PageShell>
        <div className="flex items-center justify-between gap-3 mb-6 min-w-0">
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors min-w-0"
          >
            <ArrowLeft size={16} className="shrink-0" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-2 text-[11px] bg-primary text-primary-foreground px-4 py-2 rounded-lg font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all shrink-0"
            style={{ fontFamily: "var(--font-mono)", boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }}
          >
            <RotateCcw size={12} /> NEW ANALYSIS
          </button>
        </div>
        <AnalysisResultsView data={result} setPage={setPage} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">ANALYSIS</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          Start an analysis
        </Display>
        <p className="text-sm text-muted-foreground mt-2">
          Map your resume against a job description in under 10 seconds.
        </p>
      </div>

      <AnalysisHistory onOpen={openPast} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
        <div className="bg-card rounded-xl border border-border p-5 sm:p-7 min-w-0" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center">
              <FileText size={14} className="text-primary" />
            </div>
            <div>
              <Display className="text-base font-bold text-foreground block">Resume</Display>
              <Mono className="text-[10px] text-muted-foreground">PDF, DOCX, or plain text</Mono>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.txt,.md"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void acceptFile(file);
            }}
          />

          {!fileName ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-10 text-center transition-all cursor-pointer ${
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-3 transition-colors ${
                  isDragging ? "bg-primary/10" : "bg-muted"
                }`}
              >
                <Upload size={18} className={isDragging ? "text-primary" : "text-muted-foreground"} />
              </div>
              <p className="text-sm text-foreground font-medium mb-1">Drop your resume here</p>
              <Mono className="text-[11px] text-muted-foreground">or click to browse files</Mono>
            </div>
          ) : (
            <div
              className="rounded-lg border p-3.5 flex items-center justify-between gap-3 min-w-0"
              style={{ borderColor: "rgba(5,150,105,0.30)", backgroundColor: "rgba(5,150,105,0.05)" }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 size={15} style={{ color: "#059669", flexShrink: 0 }} />
                <Mono className="text-sm text-foreground truncate">{fileName}</Mono>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFileName(null);
                  setResumeText("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-[11px] text-muted-foreground hover:text-destructive transition-colors ml-3 shrink-0"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                REMOVE
              </button>
            </div>
          )}

          <div className="mt-4">
            <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">
              {fileName ? "EXTRACTED TEXT" : "OR PASTE TEXT"}
            </Mono>
            <textarea
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Paste resume content here..."
              className="w-full h-28 bg-muted/40 border border-border rounded-lg p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card disabled:opacity-25 leading-relaxed transition-colors"
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem" }}
            />
          </div>

          <div className="mt-4 pt-4 border-t border-border/60 space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your resume is private. We do not sell your data or use it to train shared models.
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Personal identifiers (phone, email, address) are removed before analysis.
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={privacyMode}
              onClick={() => setPrivacyMode((v) => !v)}
              className={`w-full flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                privacyMode
                  ? "border-primary/30 bg-primary/5"
                  : "border-border bg-muted/30 hover:bg-muted/50"
              }`}
            >
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  privacyMode ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                }`}
              >
                <Shield size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-foreground font-medium">Privacy mode</span>
                {privacyMode && (
                  <span className="block text-xs text-muted-foreground mt-0.5 leading-snug">
                    Personal identifiers are removed before AI analysis.
                  </span>
                )}
              </span>
              <span
                className={`relative w-10 h-5 rounded-full shrink-0 transition-colors ${
                  privacyMode ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    privacyMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        <div className="bg-card rounded-xl border border-border p-5 sm:p-7 min-w-0" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center">
              <Briefcase size={14} className="text-primary" />
            </div>
            <div>
              <Display className="text-base font-bold text-foreground block">Job Description</Display>
              <Mono className="text-[10px] text-muted-foreground">Paste the full JD including requirements</Mono>
            </div>
          </div>
          <div className="mb-4">
            <label
              htmlFor="job-title"
              className="text-[10px] text-muted-foreground tracking-widest block mb-2"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              JOB TITLE <span className="text-destructive">*</span>
            </label>
            <input
              id="job-title"
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Senior Product Manager, Growth"
              maxLength={200}
              className="w-full bg-muted/40 border border-border rounded-lg px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
            />
            <Mono className="text-[10px] text-muted-foreground block mt-1.5">
              Many job descriptions never state the title. This is what the result will call the
              role.
            </Mono>
          </div>

          <textarea
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            placeholder="Paste the full job description here: requirements, responsibilities, qualifications..."
            className="w-full h-56 bg-muted/40 border border-border rounded-lg p-3.5 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
          />
          <div className="mt-2.5 flex items-center justify-between">
            <Mono className="text-[11px] text-muted-foreground">{jdText.length} chars</Mono>
            <button
              type="button"
              onClick={() => {
                setJdText(SAMPLE_JD);
                if (!jobTitle.trim()) setJobTitle(SAMPLE_JOB_TITLE);
              }}
              className="text-[11px] text-primary hover:text-primary/80 transition-colors font-medium"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              Load sample →
            </button>
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-4 text-sm text-destructive leading-relaxed" role="alert">
          {error}
        </p>
      )}

      {wall && (
        <QuotaWall
          block={wall}
          action="run this job"
          onLeave={() =>
            saveDraft({ resumeText, jobTitle, jdText, fileName, privacyMode })
          }
        />
      )}

      {duplicate && (
        <div
          className="mt-6 bg-card rounded-xl border border-border p-5 min-w-0"
          style={{ boxShadow: CARD_SHADOW }}
        >
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">
            ALREADY ANALYZED
          </Mono>
          <p className="text-sm text-foreground leading-relaxed mb-1">
            You ran this exact resume against this job description on{" "}
            {new Date(duplicate.analyzedAt).toLocaleDateString(undefined, {
              month: "long",
              day: "numeric",
            })}
            , and scored {duplicate.overall}%.
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed mb-4">
            The score reads your resume against this job and nothing else, so a fresh run has the
            same evidence to work from. It may still shift a point or two, because the models do
            not answer identically every time.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openPast(duplicate.id)}
              className="bg-primary text-primary-foreground px-5 py-2 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors"
            >
              Open saved result
            </button>
            <button
              type="button"
              onClick={() => void startAnalysis()}
              className="px-4 py-2 text-sm rounded-lg border border-border text-muted-foreground hover:text-foreground transition-colors"
            >
              Run again anyway
            </button>
          </div>
        </div>
      )}

      {/* Hidden once the wall is up: it already names the count and carries the only button
          left worth pressing. */}
      {!wall && (
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-6 border-t border-border min-w-0">
          <div className="min-w-0">
            {canAnalyze ? (
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#059669" }} />
                <Mono className="text-[11px]" style={{ color: "#059669" }}>
                  Ready to analyze
                </Mono>
              </div>
            ) : (
              <Mono className="text-[11px] text-muted-foreground">
                Still needed: {missing.join(", ")}
              </Mono>
            )}
            {usage && (
              <Mono className="text-[11px] text-muted-foreground block mt-1.5">
                {usage.analysesLeft === null
                  ? `${usage.analysesUsed} ${usage.analysesUsed === 1 ? "analysis" : "analyses"} ${period}`
                  : `${usage.analysesLeft} of ${usage.analysesLimit} analyses left ${period}`}
              </Mono>
            )}
          </div>
          <button
            type="button"
            onClick={() => void requestAnalysis()}
            disabled={!canAnalyze || checking}
            className={`flex items-center gap-2.5 px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${
              canAnalyze && !checking
                ? "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            }`}
            style={canAnalyze && !checking ? { boxShadow: "0 2px 12px rgba(79,110,158,0.25)" } : undefined}
          >
            <Brain size={15} />
            {checking ? "Checking…" : "Run analysis"}
          </button>
        </div>
      )}
    </PageShell>
  );
}
