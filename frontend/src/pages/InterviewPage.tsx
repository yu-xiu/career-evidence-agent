import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import {
  evaluateInterviewAnswer,
  generateInterviewQuestions,
  getSampleJd,
  parseCustomQuestions,
} from "../lib/interview";
import { listMemory, meta, type MemoryEntry } from "../lib/memory";
import type { InterviewFeedback, InterviewPhase, InterviewQuestion } from "../types";

const PHASE_LABELS: { id: Exclude<InterviewPhase, "idle">; label: string }[] = [
  { id: "answering", label: "Question" },
  { id: "followup", label: "Follow-up" },
  { id: "feedback", label: "Feedback" },
];

export function InterviewPage() {
  const [memory, setMemory] = useState<MemoryEntry[]>([]);

  useEffect(() => {
    void listMemory().then(setMemory).catch(() => setMemory([]));
  }, []);

  const projects = memory.filter((m) => m.kind === "project");
  const experience = memory.filter((m) => m.kind === "experience");

  const [jdText, setJdText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [bank, setBank] = useState<InterviewQuestion[]>([]);
  const [customRaw, setCustomRaw] = useState("");

  const [practicing, setPracticing] = useState(false);
  const [queueIndex, setQueueIndex] = useState(0);
  const [phase, setPhase] = useState<InterviewPhase>("idle");
  const [answer, setAnswer] = useState("");
  const [followupAnswer, setFollowupAnswer] = useState("");
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const current = practicing ? bank[queueIndex] ?? null : null;
  const phaseIndex = PHASE_LABELS.findIndex((p) => p.id === phase);
  const currentAnswer = phase === "answering" ? answer : followupAnswer;
  const setCurrentAnswer = phase === "answering" ? setAnswer : setFollowupAnswer;
  const wordCount = currentAnswer.trim().split(/\s+/).filter(Boolean).length;

  const counts = useMemo(() => {
    const technical = bank.filter((q) => q.kind === "technical").length;
    const behavioral = bank.filter((q) => q.kind === "behavioral").length;
    const custom = bank.filter((q) => q.kind === "custom").length;
    return { technical, behavioral, custom, total: bank.length };
  }, [bank]);

  async function handleGenerate() {
    setGenError(null);
    setGenerating(true);
    try {
      const generated = await generateInterviewQuestions(jdText);
      setBank((prev) => {
        const withoutGenerated = prev.filter((q) => q.source !== "generated");
        return [...withoutGenerated, ...generated];
      });
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Could not generate questions.");
    } finally {
      setGenerating(false);
    }
  }

  function handleAddCustom() {
    const parsed = parseCustomQuestions(customRaw);
    if (parsed.length === 0) return;
    setBank((prev) => [...prev, ...parsed]);
    setCustomRaw("");
  }

  function removeQuestion(id: string) {
    setBank((prev) => prev.filter((q) => q.id !== id));
  }

  function startPractice(fromIndex = 0) {
    if (bank.length === 0) return;
    setQueueIndex(Math.min(fromIndex, bank.length - 1));
    setPracticing(true);
    setPhase("answering");
    setAnswer("");
    setFollowupAnswer("");
    setFeedback(null);
    setEvalError(null);
  }

  function resetCurrent() {
    setPhase("answering");
    setAnswer("");
    setFollowupAnswer("");
    setFeedback(null);
    setEvalError(null);
  }

  async function submitForFeedback() {
    if (!current) return;
    setEvaluating(true);
    setEvalError(null);
    try {
      const result = await evaluateInterviewAnswer({
        question: current,
        answer,
        followupAnswer,
      });
      setFeedback(result);
      setPhase("feedback");
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setEvaluating(false);
    }
  }

  function goNextQuestion() {
    if (queueIndex + 1 >= bank.length) {
      setPracticing(false);
      setPhase("idle");
      setFeedback(null);
      return;
    }
    setQueueIndex((i) => i + 1);
    resetCurrent();
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">MOCK INTERVIEW</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          Interview prep
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          Generate technical and behavioral questions from Career Memory + a job description, collect them into a
          practice queue, then work through them one by one with structured feedback.
        </p>
      </div>

      {/* ── Generate Questions ───────────────────────────────────────── */}
      <section className="figma-card mb-8 min-w-0">
        <div className="border-b border-border px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Mono className="text-[10px] text-primary tracking-widest block mb-1">GENERATE QUESTIONS</Mono>
            <Display className="text-xl font-bold text-foreground">From memory + job description</Display>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <BookOpen size={14} className="text-primary" />
            <Mono className="text-[10px] tracking-wide">
              MEMORY · {projects.length} projects · {experience.length} roles
            </Mono>
          </div>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-6 min-w-0">
          <div className="min-w-0">
            <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">JOB DESCRIPTION</Mono>
            <textarea
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Paste the JD. DaResume will scan Career Memory (projects & experience) and generate tech + behavioral questions..."
              className="w-full h-44 bg-muted/40 border border-border rounded-lg p-3.5 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setJdText(getSampleJd())}
                className="text-[11px] text-primary hover:text-primary/80 transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Load sample JD →
              </button>
              <button
                type="button"
                disabled={generating || !jdText.trim()}
                onClick={() => void handleGenerate()}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                  generating || !jdText.trim()
                    ? "bg-muted text-muted-foreground cursor-not-allowed"
                    : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
                }`}
                style={
                  generating || !jdText.trim()
                    ? undefined
                    : { boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }
                }
              >
                <Sparkles size={14} />
                {generating ? "Generating…" : "Generate questions"}
              </button>
            </div>
            {genError && <p className="text-sm text-destructive mt-3">{genError}</p>}
          </div>

          <div className="min-w-0 border border-border bg-muted/30 rounded-lg p-4">
            <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">
              MEMORY SOURCES
            </Mono>
            {memory.length === 0 && (
              <p className="text-sm text-muted-foreground mb-5">
                Career Memory is empty. Add projects and roles first, questions are grounded in them.
              </p>
            )}
            <ul className="space-y-2.5 mb-5">
              {projects.slice(0, 3).map((p) => (
                <li key={p.id} className="text-sm">
                  <span className="text-foreground font-medium">{p.title}</span>
                  <Mono className="text-[10px] text-muted-foreground block">
                    {[meta(p, "year"), meta(p, "impact")].filter(Boolean).join(" · ")}
                  </Mono>
                </li>
              ))}
            </ul>
            {experience.length > 0 && (
              <>
                <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">EXPERIENCE</Mono>
                <ul className="space-y-2">
                  {experience.slice(0, 2).map((e) => (
                    <li key={e.id} className="text-sm text-foreground">
                      {[meta(e, "role"), e.title].filter(Boolean).join(" · ")}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Question bank + custom upload ────────────────────────────── */}
      <section className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-6 mb-12 min-w-0">
        <div className="figma-card min-w-0">
          <div className="border-b border-border px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <Mono className="text-[10px] text-muted-foreground tracking-widest">
              QUESTION BANK · {counts.total}
            </Mono>
            <Mono className="text-[10px] text-muted-foreground">
              {counts.technical} tech · {counts.behavioral} behavioral · {counts.custom} custom
            </Mono>
          </div>

          {bank.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-muted-foreground">
                No questions yet. Generate from a JD, or add custom questions on the right.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border max-h-[420px] overflow-y-auto">
              {bank.map((q, i) => (
                <li key={q.id} className="px-4 sm:px-5 py-3.5 flex items-start gap-3 min-w-0 group">
                  <Mono className="text-[11px] text-muted-foreground shrink-0 mt-0.5">
                    {String(i + 1).padStart(2, "0")}
                  </Mono>
                  <div className="flex-1 min-w-0">
                    <Mono
                      className={`text-[10px] tracking-wide block mb-1 ${
                        q.kind === "technical"
                          ? "text-primary"
                          : q.kind === "behavioral"
                            ? "text-[#059669]"
                            : "text-muted-foreground"
                      }`}
                    >
                      {q.tag.toUpperCase()}
                    </Mono>
                    <p className="text-sm text-foreground leading-relaxed break-words">{q.prompt}</p>
                    {q.memoryAnchors && q.memoryAnchors.length > 0 && (
                      <Mono className="text-[10px] text-muted-foreground block mt-1.5">
                        Anchors: {q.memoryAnchors.join(" · ")}
                      </Mono>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeQuestion(q.id)}
                    className="text-muted-foreground/50 hover:text-destructive transition-colors shrink-0 opacity-0 group-hover:opacity-100"
                    aria-label="Remove question"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-border px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <Mono className="text-[11px] text-muted-foreground">
              {practicing
                ? `Practicing ${queueIndex + 1} / ${bank.length}`
                : "Queue ready when you are"}
            </Mono>
            <button
              type="button"
              disabled={bank.length === 0}
              onClick={() => startPractice(0)}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm transition-colors ${
                bank.length === 0
                  ? "bg-muted text-muted-foreground cursor-not-allowed"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }`}
              style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
            >
              {practicing ? "Restart practice" : "Start practice"}
              <ChevronRight size={13} />
            </button>
          </div>
        </div>

        <div className="figma-card p-4 sm:p-5 min-w-0 h-fit">
          <div className="flex items-center gap-2 mb-1">
            <Upload size={14} className="text-primary" />
            <Mono className="text-[10px] text-muted-foreground tracking-widest">CUSTOM QUESTIONS</Mono>
          </div>
          <Display className="text-lg font-bold block mb-2 text-foreground">Add your own</Display>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Paste one question per line. They join the same practice queue and appear one by one in the simulator.
          </p>
          <textarea
            value={customRaw}
            onChange={(e) => setCustomRaw(e.target.value)}
            placeholder={"Tell me about a time you disagreed with leadership...\nHow would you design a caching layer for..."}
            className="w-full h-36 bg-background border border-border p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 leading-relaxed"
          />
          <button
            type="button"
            disabled={!customRaw.trim()}
            onClick={handleAddCustom}
            className={`mt-3 flex items-center gap-2 px-4 py-2 text-sm transition-colors ${
              customRaw.trim()
                ? "border border-border text-foreground hover:border-primary/40 hover:text-primary"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            }`}
            style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", letterSpacing: "0.05em" }}
          >
            <Plus size={13} />
            ADD TO BANK
          </button>
        </div>
      </section>

      {/* ── Simulator ────────────────────────────────────────────────── */}
      <section className="border-t border-border pt-10 min-w-0">
        <div className="mb-8 min-w-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">SIMULATOR</Mono>
            <Display className="text-[clamp(1.5rem,3.5vw,2rem)] font-bold block text-foreground">
              Practice one question at a time
            </Display>
          </div>
          {practicing && current && (
            <div className="flex items-center gap-3 shrink-0">
              <Mono className="text-[11px] text-muted-foreground">
                Q{queueIndex + 1} / {bank.length} · {current.tag}
              </Mono>
              <button
                type="button"
                onClick={resetCurrent}
                className="flex items-center gap-1.5 text-[11px] border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <RotateCcw size={11} /> RESTART
              </button>
            </div>
          )}
        </div>

        {!practicing || !current ? (
          <div className="border border-dashed border-border bg-card/50 p-10 text-center">
            <Brain size={22} className="mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              Build your question bank above, then start practice. Questions appear one by one, generated or custom,
              with follow-ups and LLM-style feedback including a suggested answer.
            </p>
          </div>
        ) : (
          <div className="max-w-5xl">
            <div className="flex flex-wrap items-center gap-2 mb-8 min-w-0">
              {PHASE_LABELS.map((p, i) => (
                <div key={p.id} className="flex items-center gap-2">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-medium transition-all ${
                      i < phaseIndex
                        ? "bg-primary/20 text-primary"
                        : i === phaseIndex
                          ? "bg-primary text-white"
                          : "bg-muted text-muted-foreground"
                    }`}
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {i < phaseIndex ? "✓" : i + 1}
                  </div>
                  <span
                    className={`text-sm transition-colors ${
                      i === phaseIndex ? "text-foreground font-medium" : "text-muted-foreground"
                    }`}
                  >
                    {p.label}
                  </span>
                  {i < 2 && <div className="w-8 h-px bg-border mx-2" />}
                </div>
              ))}
            </div>

            <div className="figma-card p-4 sm:p-7 mb-6 min-w-0">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-9 h-9 bg-primary rounded-lg flex items-center justify-center">
                  <Brain size={16} className="text-white" />
                </div>
                <div>
                  <Mono className="text-[10px] text-muted-foreground block">DARESUME AI</Mono>
                  <p className="text-xs text-foreground font-medium">Interviewer</p>
                </div>
              </div>
              <p className="text-base md:text-lg leading-relaxed text-foreground">
                {phase === "followup" ? current.followup : current.prompt}
              </p>
            </div>

            {(phase === "answering" || phase === "followup") && (
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-7 h-7 bg-muted rounded-lg flex items-center justify-center">
                    <User size={14} className="text-foreground" />
                  </div>
                  <Mono className="text-[10px] text-muted-foreground">YOUR ANSWER</Mono>
                </div>
                <textarea
                  value={currentAnswer}
                  onChange={(e) => setCurrentAnswer(e.target.value)}
                  placeholder="Type your answer here. Use STAR when relevant: Situation, Task, Action, Result..."
                  className="w-full h-48 bg-muted/40 border border-border rounded-lg p-4 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
                />
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <Mono className="text-[11px] text-muted-foreground">{wordCount} words</Mono>
                  <button
                    type="button"
                    disabled={currentAnswer.trim().length < 10 || evaluating}
                    onClick={() => {
                      if (phase === "answering") setPhase("followup");
                      else void submitForFeedback();
                    }}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                      currentAnswer.trim().length >= 10 && !evaluating
                        ? "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
                        : "bg-muted text-muted-foreground cursor-not-allowed"
                    }`}
                    style={
                      currentAnswer.trim().length >= 10 && !evaluating
                        ? { boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }
                        : undefined
                    }
                  >
                    <Send size={13} />
                    {phase === "answering"
                      ? "Submit answer"
                      : evaluating
                        ? "Evaluating…"
                        : "Get feedback"}
                  </button>
                </div>
                {evalError && <p className="text-sm text-destructive mt-3">{evalError}</p>}
              </div>
            )}

            {phase === "feedback" && feedback && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row items-stretch gap-4 min-w-0">
                  <div className="figma-card p-6 text-center flex flex-col justify-center sm:min-w-[112px]">
                    <Display className="text-6xl font-bold text-primary leading-none block">
                      {feedback.score}
                    </Display>
                    <Mono className="text-[10px] text-muted-foreground block mt-2">SCORE</Mono>
                  </div>
                  <div className="flex-1 min-w-0 figma-card p-6">
                    <Mono className="text-[10px] text-primary tracking-widest block mb-3">OVERALL VERDICT</Mono>
                    <p className="text-sm leading-relaxed text-foreground">{feedback.verdict}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div
                    className="figma-card p-6"
                    style={{ borderLeftWidth: 2, borderLeftColor: "#059669" }}
                  >
                    <Mono className="text-[10px] tracking-widest block mb-4" style={{ color: "#059669" }}>
                      STRENGTHS
                    </Mono>
                    <ul className="space-y-2.5">
                      {feedback.strengths.map((s) => (
                        <li key={s} className="flex items-start gap-2 text-sm">
                          <CheckCircle2 size={13} className="mt-0.5 shrink-0" style={{ color: "#059669" }} />
                          <span className="leading-relaxed">{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div
                    className="figma-card p-6"
                    style={{ borderLeftWidth: 2, borderLeftColor: "#b45309" }}
                  >
                    <Mono className="text-[10px] tracking-widest block mb-4" style={{ color: "#b45309" }}>
                      IMPROVE
                    </Mono>
                    <ul className="space-y-2.5">
                      {feedback.improve.map((s) => (
                        <li key={s} className="flex items-start gap-2 text-sm">
                          <AlertCircle size={13} className="mt-0.5 shrink-0" style={{ color: "#b45309" }} />
                          <span className="leading-relaxed">{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="figma-card p-6" style={{ borderLeftWidth: 2, borderLeftColor: "#4f6e9e" }}>
                  <div className="flex items-center gap-2 mb-3">
                    <Lightbulb size={14} className="text-primary" />
                    <Mono className="text-[10px] text-primary tracking-widest">SUGGESTED ANSWER</Mono>
                  </div>
                  <p className="text-sm leading-relaxed text-foreground">{feedback.suggestedAnswer}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={resetCurrent}
                    className="flex items-center gap-2 border border-border bg-card px-5 py-2.5 rounded-lg text-foreground hover:border-foreground/20 transition-colors"
                    style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", letterSpacing: "0.05em" }}
                  >
                    <RotateCcw size={11} /> RETRY QUESTION
                  </button>
                  <button
                    type="button"
                    onClick={goNextQuestion}
                    className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-lg hover:bg-primary/90 transition-colors font-semibold"
                    style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", letterSpacing: "0.05em" }}
                  >
                    {queueIndex + 1 >= bank.length ? "FINISH QUEUE" : "NEXT QUESTION"}
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </PageShell>
  );
}
