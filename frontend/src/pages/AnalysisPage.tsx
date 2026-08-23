import { useEffect, useRef, useState } from "react";
import { Brain, Briefcase, CheckCircle2, FileText, RotateCcw, Upload } from "lucide-react";
import { AgentWorkflowView } from "../components/AgentWorkflowView";
import { AnalysisResultsView } from "../components/AnalysisResultsView";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { AGENT_STAGES, SAMPLE_JD, STAGE_DELAYS } from "../data/sample";
import { extractResumeText, runAnalysis } from "../lib/analysis";
import type { AnalysisResult, Page } from "../types";

type Phase = "input" | "running" | "results";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

export function AnalysisPage({ setPage }: { setPage: (p: Page) => void }) {
  const [phase, setPhase] = useState<Phase>("input");
  const [resumeText, setResumeText] = useState("");
  const [jdText, setJdText] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [agentStage, setAgentStage] = useState(-1);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const startAnalysis = async () => {
    setError(null);
    setAgentStage(-1);
    setPhase("running");
    try {
      const next = await runAnalysis({
        resumeText,
        jdText,
        resumeLabel: fileName || "pasted resume",
      });
      setAgentStage(AGENT_STAGES.length - 1);
      setResult(next);
      setPhase("results");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
      setPhase("input");
    }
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

  const canAnalyze = resumeText.trim().length > 40 && jdText.trim().length > 40;

  const reset = () => {
    setPhase("input");
    setAgentStage(-1);
    setResult(null);
  };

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
          <AgentWorkflowView stage={agentStage} />
        </div>
      </PageShell>
    );
  }

  if (phase === "results" && result) {
    return (
      <PageShell>
        <div className="flex justify-end mb-4">
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-1.5 text-[11px] border border-border bg-card px-3 py-1.5 rounded-lg text-muted-foreground hover:text-foreground transition-colors"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <RotateCcw size={11} /> NEW ANALYSIS
          </button>
        </div>
        <AnalysisResultsView data={result} onChange={setResult} setPage={setPage} />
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
          <textarea
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            placeholder="Paste the full job description here: requirements, responsibilities, qualifications..."
            className="w-full h-64 bg-muted/40 border border-border rounded-lg p-3.5 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
          />
          <div className="mt-2.5 flex items-center justify-between">
            <Mono className="text-[11px] text-muted-foreground">{jdText.length} chars</Mono>
            <button
              type="button"
              onClick={() => setJdText(SAMPLE_JD)}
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

      <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-6 border-t border-border min-w-0">
        <div>
          {canAnalyze ? (
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#059669" }} />
              <Mono className="text-[11px]" style={{ color: "#059669" }}>
                Ready to analyze
              </Mono>
            </div>
          ) : (
            <Mono className="text-[11px] text-muted-foreground">
              Upload resume and paste job description to continue
            </Mono>
          )}
        </div>
        <button
          type="button"
          onClick={() => void startAnalysis()}
          disabled={!canAnalyze}
          className={`flex items-center gap-2.5 px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${
            canAnalyze
              ? "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
              : "bg-muted text-muted-foreground cursor-not-allowed"
          }`}
          style={canAnalyze ? { boxShadow: "0 2px 12px rgba(79,110,158,0.25)" } : undefined}
        >
          <Brain size={15} />
          Run analysis
        </button>
      </div>
    </PageShell>
  );
}
