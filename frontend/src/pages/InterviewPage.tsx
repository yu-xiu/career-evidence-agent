import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  Lightbulb,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CustomQuestionsDialog } from "../components/CustomQuestionsDialog";
import { PageShell } from "../components/PageShell";
import { QuotaWall } from "../components/QuotaWall";
import { Display, Mono } from "../components/Typography";
import { getAccount, type AccountSnapshot } from "../lib/account";
import { ApiError } from "../lib/api";
import { quotaBlockFrom, quotaBlockFromAccount, type QuotaBlock } from "../lib/billing";
import {
  classifyQuestions,
  createInterviewSession,
  deleteInterviewSession,
  deriveSessionLabel,
  evaluateInterviewAnswer,
  formatSessionDate,
  generateInterviewQuestions,
  getSampleJd,
  groupSessionsByCompany,
  groupSessionsByTopic,
  listInterviewSessions,
  loadInterviewSession,
  parseCustomQuestions,
  pruneResults,
  saveInterviewSession,
  topicsOf,
  UNSORTED_TOPIC as UNSORTED,
  type SavedRun,
  type SessionDraft,
} from "../lib/interview";
import { loadApplications } from "../lib/applied";
import { listMemory, meta, type MemoryEntry } from "../lib/memory";
import type {
  InterviewAnswer,
  InterviewFeedback,
  InterviewPhase,
  InterviewQuestion,
  InterviewSession,
  InterviewSessionSummary,
  JobApplication,
} from "../types";

const PHASE_LABELS: { id: Exclude<InterviewPhase, "idle">; label: string }[] = [
  { id: "answering", label: "Question" },
  { id: "followup", label: "Follow-up" },
  { id: "feedback", label: "Feedback" },
];

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

/** Everything a save writes except the label and the job, which are fixed per run. */
type SessionBody = Omit<SessionDraft, "label" | "applicationId">;

/**
 * `applicationId` arrives from Prepare interview in Applied. It pins every run on this
 * visit to that job, and only that job's practice is listed.
 */
export function InterviewPage({ applicationId }: { applicationId?: string }) {
  const [memory, setMemory] = useState<MemoryEntry[]>([]);
  const [sessions, setSessions] = useState<InterviewSessionSummary[]>([]);
  // Loaded whether or not this visit is pinned to a job: Saved practice files runs into a
  // folder per company, and the run only carries the id.
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const application = applicationId
    ? (applications.find((a) => a.id === applicationId) ?? null)
    : null;

  // Leaving this page unmounts it, so the run has to come back from the server rather
  // than from React state. Reopen the newest one on the way in. Arriving from Applied
  // narrows that to the newest run for that job.
  useEffect(() => {
    void listMemory().then(setMemory).catch(() => setMemory([]));
    void loadApplications()
      .then(setApplications)
      .catch(() => setApplications([]));
    void (async () => {
      try {
        const saved = await listInterviewSessions(applicationId);
        setSessions(saved);
        if (saved.length > 0) applySession(await loadInterviewSession(saved[0].id));
      } catch {
        setSessions([]);
        setSaveError("Could not reach your saved practice. New answers may not be stored.");
      } finally {
        setRestoring(false);
      }
    })();
  }, [applicationId]);

  const [jdText, setJdText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatingMore, setGeneratingMore] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [genBlocked, setGenBlocked] = useState<QuotaBlock | null>(null);
  const [evalBlocked, setEvalBlocked] = useState<QuotaBlock | null>(null);

  useEffect(() => {
    void getAccount().then(setAccount).catch(() => setAccount(null));
  }, []);

  const [bank, setBank] = useState<InterviewQuestion[]>([]);
  const [customRaw, setCustomRaw] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [sortError, setSortError] = useState<string | null>(null);
  /** The saved run being sorted from the history list, if any. */
  const [sortingSavedId, setSortingSavedId] = useState<string | null>(null);
  /** Topics the person folded shut. Screen state, it does not belong in the saved run. */
  const [closedTopics, setClosedTopics] = useState<string[]>([]);

  const [practicing, setPracticing] = useState(false);
  const [queueIndex, setQueueIndex] = useState(0);
  const [phase, setPhase] = useState<InterviewPhase>("idle");
  const [answer, setAnswer] = useState("");
  const [followupAnswer, setFollowupAnswer] = useState("");
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  /** Every scored answer in this run, keyed by question id. */
  const [results, setResults] = useState<Record<string, InterviewAnswer>>({});
  const [sessionLabel, setSessionLabel] = useState("");
  const [openSessionId, setOpenSessionId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /** Topic labels the person opened in Saved practice. The rest stay folded. */
  const [openSavedTopics, setOpenSavedTopics] = useState<string[]>([]);
  /** Company folders they opened, keyed by application id. */
  const [openSavedCompanies, setOpenSavedCompanies] = useState<string[]>([]);
  /** Null follows the saved runs. A pick sticks for the rest of the visit. */
  const [savedView, setSavedView] = useState<"company" | "topic" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<InterviewSessionSummary | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  const labelRef = useRef("");
  const simulatorRef = useRef<HTMLElement>(null);
  // The simulator sits below the question bank, off screen on most windows. Entering
  // practice has to carry them down to it, or the click reads as nothing happening.
  // Bumped once per entry rather than per question, so Next question does not yank the
  // page while they are already reading it.
  const [practiceJump, setPracticeJump] = useState(0);
  // Saves run one after another. Two quick writes before the first insert returns would
  // otherwise create two rows for the same practice run.
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  // The last committed state of the run. A save started before a slow one finished sends
  // this plus the field it changed, instead of whatever its own handler closed over.
  const latest = useRef<SessionBody>({ jdText: "", questions: [], results: {}, queueIndex: 0 });

  useEffect(() => {
    latest.current = { jdText, questions: bank, results, queueIndex };
  }, [jdText, bank, results, queueIndex]);

  useEffect(() => {
    if (practiceJump === 0) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    simulatorRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }, [practiceJump]);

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

  const scoredCount = useMemo(
    () => bank.filter((q) => results[q.id]?.feedback).length,
    [bank, results],
  );

  /**
   * The bank by theme, in the order each theme first appears.
   *
   * Grouping is a view, not a reordering. Every row keeps the position it holds in the
   * queue, so the numbers stay in step with the simulator and opening a question from
   * here still lands on the right one.
   */
  const groups = useMemo(() => {
    const out: { topic: string; rows: { question: InterviewQuestion; index: number }[] }[] = [];
    bank.forEach((question, index) => {
      const topic = question.topic || UNSORTED;
      const group = out.find((g) => g.topic === topic);
      if (group) group.rows.push({ question, index });
      else out.push({ topic, rows: [{ question, index }] });
    });
    return out;
  }, [bank]);

  const savedGroups = useMemo(() => groupSessionsByTopic(sessions), [sessions]);
  const companyGroups = useMemo(
    () => groupSessionsByCompany(sessions, applications),
    [sessions, applications],
  );

  /**
   * Which way Saved practice is filed.
   *
   * Company folders are the useful view once practice is bound to jobs, and a pile of one
   * No company folder is not, so the default follows what is actually saved. Arriving from
   * Applied the list is already one job, where a folder per company says nothing.
   */
  const savedByCompany =
    !applicationId && (savedView ?? (sessions.some((s) => s.applicationId) ? "company" : "topic")) === "company";

  /** Every question in the bank has a score. The moment to offer four more. */
  const allScored = bank.length > 0 && scoredCount === bank.length;
  const genWall = genBlocked ?? quotaBlockFromAccount(account, "interview_set");
  const evalWall = evalBlocked ?? quotaBlockFromAccount(account, "interview_score");

  const averageScore = useMemo(() => {
    const scores = bank.map((q) => results[q.id]?.feedback?.score).filter((s): s is number => typeof s === "number");
    if (scores.length === 0) return null;
    return Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length);
  }, [bank, results]);

  /** Where Resume opens: the spot they stopped on, unless that one is already scored. */
  const resumeIndex = useMemo(() => {
    const stopped = bank[queueIndex];
    if (stopped && !results[stopped.id]?.feedback) return queueIndex;
    const firstUnscored = bank.findIndex((q) => !results[q.id]?.feedback);
    return firstUnscored === -1 ? 0 : firstUnscored;
  }, [bank, results, queueIndex]);

  /**
   * Restart only means something once there is an answer or a score to throw away. On a
   * fresh queue it lands back on the question it is already showing, so the button says
   * what it really does instead of claiming a restart nobody can see.
   */
  const hasProgress =
    queueIndex > 0 || scoredCount > 0 || answer.trim() !== "" || followupAnswer.trim() !== "";

  /** Name a run after the job when it came from Applied, else after the JD. */
  function runLabel(jdText: string): string {
    if (labelRef.current) return labelRef.current;
    if (application) return `${application.company}, ${application.title}`;
    return deriveSessionLabel(jdText);
  }

  function saveSession(changed: Partial<SessionBody>) {
    const draft = { ...latest.current, ...changed };
    // Nothing to save until there is a bank, unless a row already exists that has to
    // learn the bank is now empty.
    if (draft.questions.length === 0 && !sessionIdRef.current) return;
    writes.current = writes.current
      .then(async () => {
        const body: SessionDraft = {
          ...draft,
          label: runLabel(draft.jdText),
          applicationId: applicationId ?? null,
          results: pruneResults(draft.questions, draft.results),
        };
        const id = sessionIdRef.current;
        const saved = id
          ? await saveInterviewSession(id, body)
          : await createInterviewSession(body);
        sessionIdRef.current = saved.id;
        labelRef.current = saved.label;
        setOpenSessionId(saved.id);
        setSessionLabel(saved.label);
        setSaveError(null);
        setSessions(await listInterviewSessions(applicationId));
      })
      .catch((err) => {
        // The row went away, so the next save should start a fresh one instead of
        // failing forever against an id that no longer exists.
        if (err instanceof ApiError && err.status === 404) sessionIdRef.current = null;
        setSaveError("Could not save this practice run. Your answers are still on screen.");
      });
  }

  async function handleGenerate() {
    setGenError(null);
    setGenBlocked(null);
    setGenerating(true);
    try {
      const kept = bank.filter((q) => q.source !== "generated");
      const generated = await generateInterviewQuestions(jdText, [], topicsOf(kept));
      const nextBank = [...kept, ...generated];
      setBank(nextBank);
      saveSession({ jdText, questions: nextBank });
      void getAccount().then(setAccount).catch(() => undefined);
    } catch (err) {
      const refused = quotaBlockFrom(err);
      if (refused) setGenBlocked(refused);
      else setGenError(err instanceof Error ? err.message : "Could not generate questions.");
    } finally {
      setGenerating(false);
    }
  }

  /** Four more on top of the bank, then jump straight into the first of them. */
  async function handleGenerateMore() {
    setGenError(null);
    setGenBlocked(null);
    setGeneratingMore(true);
    try {
      const more = await generateInterviewQuestions(
        jdText,
        bank.map((q) => q.prompt),
        topicsOf(bank),
      );
      if (more.length === 0) {
        setGenError("Nothing new came back for this job description. Try adding your own question.");
        return;
      }
      const nextBank = [...bank, ...more];
      setBank(nextBank);
      saveSession({ questions: nextBank, queueIndex: bank.length });
      startPractice(bank.length, nextBank);
      void getAccount().then(setAccount).catch(() => undefined);
    } catch (err) {
      const refused = quotaBlockFrom(err);
      if (refused) setGenBlocked(refused);
      else setGenError(err instanceof Error ? err.message : "Could not generate more questions.");
    } finally {
      setGeneratingMore(false);
    }
  }

  /**
   * Typed questions join the bank with a theme on them, so they group next to the
   * generated ones instead of piling up under Custom. The sort is a model call, and a
   * failed one must not cost them what they typed: the questions go in unsorted and the
   * bank shows them as such.
   */
  async function handleAddCustom() {
    const parsed = parseCustomQuestions(customRaw);
    if (parsed.length === 0) return;
    setSorting(true);
    setSortError(null);
    try {
      const sorted = await classifyQuestions(
        parsed.map((q) => q.prompt),
        topicsOf(bank),
      );
      parsed.forEach((q, i) => {
        q.topic = sorted[i] ?? "";
      });
    } catch {
      // Left without a topic on purpose. Unsorted is a group they can still practise
      // from, and saying so beats inventing a theme the model never gave.
      setSortError("Could not sort those into topics. They are in the bank under Unsorted.");
    } finally {
      setSorting(false);
    }
    const nextBank = [...bank, ...parsed];
    setBank(nextBank);
    setCustomRaw("");
    setCustomOpen(false);
    saveSession({ questions: nextBank });
  }

  /**
   * Give the Unsorted pile a theme.
   *
   * Reachable because a question can miss its topic for reasons the person cannot see: a
   * sort that failed, or a run saved before topics existed. Without this the only way to
   * group them again is to delete them and type them back in.
   */
  async function sortUnsorted() {
    const pending = bank.filter((q) => !q.topic || q.topic === UNSORTED);
    if (pending.length === 0) return;
    setSorting(true);
    setSortError(null);
    try {
      const sorted = await classifyQuestions(
        pending.map((q) => q.prompt),
        topicsOf(bank),
      );
      const assigned = new Map(pending.map((q, i) => [q.id, sorted[i] ?? ""]));
      const nextBank = bank.map((q) =>
        assigned.get(q.id) ? { ...q, topic: assigned.get(q.id) as string } : q,
      );
      setBank(nextBank);
      saveSession({ questions: nextBank });
    } catch {
      setSortError("Could not sort those into topics. Your questions are untouched.");
    } finally {
      setSorting(false);
    }
  }

  /**
   * Give a stored run its themes without opening it.
   *
   * Practice saved before topics existed has no theme on any question, so Saved practice
   * shows the whole history as one Unsorted pile. Making them open each run and sort it
   * from the bank is the long way round to a list they are already looking at.
   */
  async function sortSavedRun(id: string) {
    // The run on screen has a save queue of its own. Going around it would race the
    // writes already lined up behind it.
    if (sessionIdRef.current === id) {
      setSortingSavedId(id);
      await sortUnsorted();
      // The queued save refreshes the list itself once it lands.
      await writes.current;
      setSortingSavedId(null);
      return;
    }
    setSortingSavedId(id);
    setSaveError(null);
    try {
      const session = await loadInterviewSession(id);
      const pending = session.questions.filter((q) => !q.topic || q.topic === UNSORTED);
      if (pending.length === 0) return;
      const sorted = await classifyQuestions(
        pending.map((q) => q.prompt),
        topicsOf(session.questions),
      );
      const assigned = new Map(pending.map((q, i) => [q.id, sorted[i] ?? ""]));
      await saveInterviewSession(id, {
        label: session.label,
        applicationId: session.applicationId,
        jdText: session.jdText,
        questions: session.questions.map((q) => {
          const topic = assigned.get(q.id);
          return topic ? { ...q, topic } : q;
        }),
        results: session.results ?? {},
        queueIndex: session.queueIndex,
      });
      // The run leaves Unsorted and lands in groups that start folded. Opening them is
      // what shows the sort actually happened.
      const landed = [...new Set([...assigned.values()].filter(Boolean))];
      setOpenSavedTopics((current) => [...new Set([...current, ...landed])]);
      setSessions(await listInterviewSessions(applicationId));
    } catch {
      // Reported where the saved list already reports trouble, not down in the bank.
      setSaveError("Could not sort that run into topics. Nothing was changed.");
    } finally {
      setSortingSavedId(null);
    }
  }

  function removeQuestion(id: string) {
    const nextBank = bank.filter((q) => q.id !== id);
    const nextResults = pruneResults(nextBank, results);
    const nextIndex = Math.min(queueIndex, Math.max(0, nextBank.length - 1));
    setBank(nextBank);
    setResults(nextResults);
    setQueueIndex(nextIndex);
    if (nextBank.length === 0) {
      setPracticing(false);
      setPhase("idle");
    }
    saveSession({ questions: nextBank, results: nextResults, queueIndex: nextIndex });
  }

  /** Show a question, with the answer and score it already has if it was scored before. */
  function openQuestion(
    index: number,
    from: InterviewQuestion[] = bank,
    scored: Record<string, InterviewAnswer> = results,
  ) {
    const question = from[index];
    const saved = question ? scored[question.id] : undefined;
    setQueueIndex(index);
    setAnswer(saved?.answer ?? "");
    setFollowupAnswer(saved?.followupAnswer ?? "");
    setFeedback(saved?.feedback ?? null);
    setPhase(saved?.feedback ? "feedback" : "answering");
    setEvalError(null);
  }

  // `from` and `scored` matter right after generating more, or after opening a stored run
  // straight onto one of its questions: state has not re-rendered yet, so the questions
  // and the answers are only in what the caller is holding. Reading state here would show
  // a scored question as blank.
  function startPractice(
    fromIndex = 0,
    from: InterviewQuestion[] = bank,
    scored: Record<string, InterviewAnswer> = results,
  ) {
    if (from.length === 0) return;
    setPracticing(true);
    openQuestion(Math.min(Math.max(fromIndex, 0), from.length - 1), from, scored);
    setPracticeJump((n) => n + 1);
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
    setEvalBlocked(null);
    try {
      const result = await evaluateInterviewAnswer({
        question: current,
        answer,
        followupAnswer,
      });
      const nextResults = {
        ...results,
        [current.id]: { answer, followupAnswer, feedback: result },
      };
      setResults(nextResults);
      setFeedback(result);
      setPhase("feedback");
      saveSession({ results: nextResults });
      void getAccount().then(setAccount).catch(() => undefined);
    } catch (err) {
      const refused = quotaBlockFrom(err);
      if (refused) setEvalBlocked(refused);
      else setEvalError(err instanceof Error ? err.message : "Evaluation failed.");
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
    const next = queueIndex + 1;
    openQuestion(next);
    saveSession({ queueIndex: next });
  }

  /** Put a stored run back on screen, with its answers and the scores it already has. */
  function applySession(session: InterviewSession) {
    const index = Math.min(session.queueIndex, Math.max(0, session.questions.length - 1));
    sessionIdRef.current = session.id;
    labelRef.current = session.label;
    // Set now rather than waiting for the effect, so a save fired right after this
    // cannot write the run that was on screen a moment ago.
    latest.current = {
      jdText: session.jdText,
      questions: session.questions,
      results: session.results ?? {},
      queueIndex: index,
    };
    setOpenSessionId(session.id);
    setSessionLabel(session.label);
    setJdText(session.jdText);
    setBank(session.questions);
    setResults(session.results ?? {});
    setQueueIndex(index);
    setPracticing(false);
    setPhase("idle");
    setFeedback(null);
    setAnswer("");
    setFollowupAnswer("");
    setEvalError(null);
    setGenError(null);
  }

  async function openSession(id: string, startAt?: number) {
    setOpeningId(id);
    setSaveError(null);
    try {
      const session = await loadInterviewSession(id);
      applySession(session);
      if (startAt !== undefined && session.questions[startAt]) {
        startPractice(startAt, session.questions, session.results ?? {});
      }
    } catch {
      setSaveError("Could not open that practice run.");
    } finally {
      setOpeningId(null);
    }
  }

  function startNewSession() {
    sessionIdRef.current = null;
    labelRef.current = "";
    latest.current = { jdText: "", questions: [], results: {}, queueIndex: 0 };
    setHistoryOpen(false);
    setOpenSessionId(null);
    setSessionLabel("");
    setJdText("");
    setBank([]);
    setResults({});
    setQueueIndex(0);
    setPracticing(false);
    setPhase("idle");
    setFeedback(null);
    setAnswer("");
    setFollowupAnswer("");
    setCustomRaw("");
    setGenError(null);
    setEvalError(null);
    setSaveError(null);
  }

  async function removeSession(id: string) {
    setConfirmDelete(null);
    try {
      await deleteInterviewSession(id);
      if (sessionIdRef.current === id) startNewSession();
      setSessions(await listInterviewSessions(applicationId));
    } catch {
      setSaveError("Could not delete that practice run.");
    }
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">MOCK INTERVIEW</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          Interview prep
        </Display>
        {application && (
          <Mono className="label-xs text-primary tracking-widest block mt-3">
            PREPARING FOR · {application.company.toUpperCase()} · {application.title.toUpperCase()}
          </Mono>
        )}
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          Generate technical and behavioral questions from Experience + a job description, collect them into a
          practice queue, then work through them one by one with structured feedback.{" "}
          {application
            ? "This practice is filed under that application, so Applied can show what you have covered."
            : "Each run is saved, so you can stop and pick it up later."}
        </p>
        {(sessionLabel || bank.length > 0) && (
          <div className="mt-4 flex flex-wrap items-center gap-3 min-w-0">
            <Mono className="label-xs text-muted-foreground tracking-widest truncate max-w-full sm:max-w-md">
              {sessionLabel ? `THIS RUN · ${sessionLabel}` : "THIS RUN · NOT SAVED YET"}
            </Mono>
            <button
              type="button"
              onClick={startNewSession}
              className="flex items-center gap-1.5 text-white px-4 py-2 rounded-lg font-semibold hover:opacity-90 active:scale-[0.98] transition-all shrink-0"
              style={{
                backgroundColor: "#059669",
                fontFamily: "var(--font-mono)",
                fontSize: "0.7rem",
                letterSpacing: "0.05em",
                boxShadow: "0 2px 12px rgba(5,150,105,0.28)",
              }}
            >
              START A NEW RUN
            </button>
          </div>
        )}
        {saveError && <p className="text-sm text-destructive mt-3">{saveError}</p>}
      </div>

      {/* Closed by default, same shape as Past analyses. An always-on list pushed the JD
          field down and read as a heading rather than something you click. */}
      {sessions.length > 0 && (
        <div className="mb-8 min-w-0">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            aria-controls="saved-practice"
            className={`w-full flex items-center gap-3 bg-card border border-border rounded-xl px-4 sm:px-5 py-3 hover:bg-muted/30 hover:border-primary/30 transition-colors min-w-0 ${
              historyOpen ? "mb-3" : ""
            }`}
            style={{ boxShadow: CARD_SHADOW }}
          >
            <span className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
              <History size={14} className="text-primary" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-sm text-foreground font-medium">
                {application ? "Practice for this job" : "Saved practice"}
              </span>
              <span className="block text-xs text-muted-foreground mt-0.5">
                {sessions.length} saved {sessions.length === 1 ? "run" : "runs"} ·{" "}
                {savedByCompany
                  ? `${companyGroups.length} ${companyGroups.length === 1 ? "folder" : "folders"}, open one to see the job description and questions`
                  : `${savedGroups.length} ${savedGroups.length === 1 ? "topic" : "topics"}, open a label to see the questions`}
              </span>
            </span>
            {historyOpen ? (
              <ChevronDown size={16} className="text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight size={16} className="text-muted-foreground shrink-0" />
            )}
          </button>

          <div
            id="saved-practice"
            hidden={!historyOpen}
            className="bg-card rounded-xl border border-border overflow-x-hidden overflow-y-auto max-h-[28rem] min-w-0"
            style={{ boxShadow: CARD_SHADOW }}
          >
            {/* Not in the header above, which is itself a button. Nesting one inside it
                would make the whole row ambiguous to click and invalid markup. */}
            {!applicationId && (
              <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-border">
                <Mono className="label-xs text-muted-foreground tracking-widest">FILE BY</Mono>
                <div className="flex items-center gap-1">
                  {(["company", "topic"] as const).map((view) => {
                    const on = savedByCompany === (view === "company");
                    return (
                      <button
                        key={view}
                        type="button"
                        onClick={() => setSavedView(view)}
                        aria-pressed={on}
                        className={`rounded-lg px-3 py-1.5 transition-colors ${
                          on
                            ? "bg-primary/15 text-primary"
                            : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        }`}
                        style={{
                          fontFamily: "var(--font-mono)",
                          fontSize: "0.65rem",
                          letterSpacing: "0.05em",
                        }}
                      >
                        {view.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {savedByCompany &&
              companyGroups.map((group) => {
                const key = group.applicationId ?? "none";
                const questionCount = group.runs.reduce(
                  (sum, r) => sum + r.session.questionCount,
                  0,
                );
                const open = openSavedCompanies.includes(key);
                const panelId = `saved-company-${key}`;
                return (
                  <div key={key} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSavedCompanies((current) =>
                          open ? current.filter((c) => c !== key) : [...current, key],
                        )
                      }
                      aria-expanded={open}
                      aria-controls={panelId}
                      className="w-full flex items-center gap-2.5 px-3 sm:px-5 py-2.5 bg-muted/30 hover:bg-muted/50 transition-colors min-w-0"
                    >
                      {open ? (
                        <ChevronDown size={14} className="text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-muted-foreground shrink-0" />
                      )}
                      <Mono className="label-xs tracking-widest text-foreground truncate">
                        {group.company.toUpperCase()}
                      </Mono>
                      {group.title && (
                        <Mono className="label-xs text-muted-foreground truncate hidden sm:block">
                          {group.title}
                        </Mono>
                      )}
                      <Mono className="label-xs text-muted-foreground ml-auto shrink-0">
                        {group.runs.length} {group.runs.length === 1 ? "run" : "runs"} ·{" "}
                        {questionCount} {questionCount === 1 ? "question" : "questions"}
                      </Mono>
                    </button>

                    <div id={panelId} hidden={!open}>
                      {group.runs.map((run) => (
                        <SavedRunRow
                          key={`${key}-${run.session.id}`}
                          run={run}
                          active={run.session.id === openSessionId}
                          opening={openingId === run.session.id}
                          // A run with no theme on any question is the pile Sort fixes.
                          // Under a company folder there is no Unsorted label to hang it on.
                          showSort={(run.session.topics ?? []).length === 0}
                          sortingThis={sortingSavedId === run.session.id}
                          sortBusy={sortingSavedId !== null || sorting}
                          onOpen={(index) => void openSession(run.session.id, index)}
                          onSort={() => void sortSavedRun(run.session.id)}
                          onDelete={() => setConfirmDelete(run.session)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

            {!savedByCompany &&
              savedGroups.map((group) => {
                const questionCount = group.runs.reduce((sum, r) => sum + r.questions.length, 0);
                const open = openSavedTopics.includes(group.topic);
                const panelId = `saved-topic-${group.topic.replace(/\W+/g, "-").toLowerCase()}`;
                return (
                  <div key={group.topic} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSavedTopics((current) =>
                          open
                            ? current.filter((t) => t !== group.topic)
                            : [...current, group.topic],
                        )
                      }
                      aria-expanded={open}
                      aria-controls={panelId}
                      className="w-full flex items-center gap-2.5 px-3 sm:px-5 py-2.5 bg-muted/30 hover:bg-muted/50 transition-colors min-w-0"
                    >
                      {open ? (
                        <ChevronDown size={14} className="text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-muted-foreground shrink-0" />
                      )}
                      <Mono className="label-xs tracking-widest text-foreground truncate">
                        {group.topic.toUpperCase()}
                      </Mono>
                      <Mono className="label-xs text-muted-foreground ml-auto shrink-0">
                        {questionCount} {questionCount === 1 ? "question" : "questions"} ·{" "}
                        {group.runs.length} {group.runs.length === 1 ? "run" : "runs"}
                      </Mono>
                    </button>

                    <div id={panelId} hidden={!open}>
                      {group.runs.map((run) => (
                        <SavedRunRow
                          key={`${group.topic}-${run.session.id}`}
                          run={run}
                          active={run.session.id === openSessionId}
                          opening={openingId === run.session.id}
                          // Only under Unsorted, which is the pile this fixes. A run saved
                          // before topics existed has no theme on any question.
                          showSort={group.topic === UNSORTED}
                          sortingThis={sortingSavedId === run.session.id}
                          sortBusy={sortingSavedId !== null || sorting}
                          onOpen={(index) => void openSession(run.session.id, index)}
                          onSort={() => void sortSavedRun(run.session.id)}
                          onDelete={() => setConfirmDelete(run.session)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ── Generate Questions ───────────────────────────────────────── */}
      <section className="figma-card mb-8 min-w-0 overflow-hidden">
        <div className="border-b border-border px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-secondary">
          <div>
            <Mono className="label-xs text-primary tracking-widest block mb-1">GENERATE QUESTIONS</Mono>
            <Display className="text-xl font-bold text-foreground">From your work + job description</Display>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <BookOpen size={14} className="text-primary" />
            <Mono className="label-xs tracking-wide">
              EXPERIENCE · {memory.length} {memory.length === 1 ? "entry" : "entries"}
            </Mono>
          </div>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-6 min-w-0">
          <div className="min-w-0">
            <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">JOB DESCRIPTION</Mono>
            <textarea
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder="Paste the JD. DaResume will scan Experience and generate tech + behavioral questions..."
              className="w-full h-44 bg-muted/40 border border-border rounded-lg p-3.5 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setJdText(getSampleJd())}
                className="label-sm text-primary hover:text-primary/80 transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                Load sample JD →
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border label-sm text-foreground hover:border-primary/40 hover:text-primary transition-colors"
                  style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                >
                  <Plus size={12} />
                  Customize questions
                  {counts.custom > 0 && ` · ${counts.custom}`}
                </button>
                <button
                  type="button"
                  disabled={generating || !jdText.trim() || Boolean(genWall)}
                  onClick={() => void handleGenerate()}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                    generating || !jdText.trim() || genWall
                      ? "bg-muted text-muted-foreground cursor-not-allowed"
                      : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98]"
                  }`}
                  style={
                    generating || !jdText.trim() || genWall
                      ? undefined
                      : { boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }
                  }
                >
                  <Sparkles size={14} />
                  {generating ? "Generating…" : "Generate questions"}
                </button>
              </div>
            </div>
            {genWall && <QuotaWall block={genWall} action="generate interview questions" />}
            {genError && !genWall && <p className="text-sm text-destructive mt-3">{genError}</p>}
          </div>

          <div className="min-w-0 border border-border bg-muted/30 rounded-lg p-4">
            <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">
              SOURCES FROM EXPERIENCE
            </Mono>
            {memory.length === 0 ? (
              <p className="text-sm text-muted-foreground mb-5">
                Experience is empty. Run an analysis or add an entry first, questions are grounded
                in them.
              </p>
            ) : (
              <ul className="space-y-2.5 mb-5">
                {memory.slice(0, 5).map((entry) => (
                  <li key={entry.id} className="text-sm">
                    <span className="text-foreground font-medium">{entry.title}</span>
                    <Mono className="label-xs text-muted-foreground block">
                      {[
                        meta(entry, "role"),
                        meta(entry, "period") || meta(entry, "year"),
                        meta(entry, "impact"),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Mono>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

      </section>

      {/* ── Question bank ────────────────────────────────────────────── */}
      <section className="mb-12 min-w-0">
        <div className="figma-card min-w-0 overflow-hidden">
          <div className="border-b border-border px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 bg-secondary">
            <Mono className="label-xs text-muted-foreground tracking-widest">
              QUESTION BANK · {counts.total}
            </Mono>
            <Mono className="label-xs text-muted-foreground">
              {counts.technical} tech · {counts.behavioral} behavioral · {counts.custom} custom
            </Mono>
          </div>

          {sortError && (
            <p className="text-sm text-destructive px-4 sm:px-5 pt-3">{sortError}</p>
          )}

          {bank.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-muted-foreground">
                {restoring
                  ? "Loading your last practice run…"
                  : sorting
                    ? "Sorting your questions into topics…"
                    : "No questions yet. Generate from a JD, or use Customize questions to add your own."}
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto">
              {groups.map((group) => {
                const closed = closedTopics.includes(group.topic);
                const scored = group.rows.filter((r) => results[r.question.id]?.feedback).length;
                const panelId = `topic-${group.topic.replace(/\W+/g, "-").toLowerCase()}`;
                return (
                  <div key={group.topic} className="border-b border-border last:border-0">
                    <div className="flex items-center bg-muted/30 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setClosedTopics((open) =>
                            closed ? open.filter((t) => t !== group.topic) : [...open, group.topic],
                          )
                        }
                        aria-expanded={!closed}
                        aria-controls={panelId}
                        className="flex-1 flex items-center gap-2.5 px-4 sm:px-5 py-2.5 hover:bg-muted/40 transition-colors min-w-0"
                      >
                        {closed ? (
                          <ChevronRight size={14} className="text-muted-foreground shrink-0" />
                        ) : (
                          <ChevronDown size={14} className="text-muted-foreground shrink-0" />
                        )}
                        <Mono className="label-xs tracking-widest text-foreground truncate">
                          {group.topic.toUpperCase()}
                        </Mono>
                        <Mono className="label-xs text-muted-foreground ml-auto shrink-0">
                          {scored} / {group.rows.length} scored
                        </Mono>
                      </button>
                      {/* Only the pile with no theme. A question lands here when the sort
                          failed, or when the run predates topics. */}
                      {group.topic === UNSORTED && (
                        <button
                          type="button"
                          disabled={sorting}
                          onClick={() => void sortUnsorted()}
                          className="shrink-0 mr-3 sm:mr-4 px-2.5 py-1 rounded-lg text-primary hover:bg-primary/10 transition-colors disabled:opacity-60"
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: "0.65rem",
                            letterSpacing: "0.05em",
                          }}
                        >
                          {sorting ? "SORTING…" : "SORT INTO TOPICS"}
                        </button>
                      )}
                    </div>

                    <ul id={panelId} hidden={closed} className="divide-y divide-border">
                      {group.rows.map(({ question: q, index: i }) => {
                        const score = results[q.id]?.feedback?.score;
                        return (
                          <li
                            key={q.id}
                            className="px-4 sm:px-5 py-3.5 flex items-start gap-3 min-w-0 group"
                          >
                            <Mono className="label-sm text-muted-foreground shrink-0 mt-0.5">
                              {String(i + 1).padStart(2, "0")}
                            </Mono>
                            <div className="flex-1 min-w-0">
                              <Mono
                                className={`label-xs tracking-wide block mb-1 ${
                                  q.kind === "technical"
                                    ? "text-primary"
                                    : q.kind === "behavioral"
                                      ? "text-[#059669]"
                                      : "text-muted-foreground"
                                }`}
                              >
                                {q.tag.toUpperCase()}
                              </Mono>
                              <p className="text-sm text-foreground leading-relaxed break-words">
                                {q.prompt}
                              </p>
                              {q.memoryAnchors && q.memoryAnchors.length > 0 && (
                                <Mono className="label-xs text-muted-foreground block mt-1.5">
                                  Anchors: {q.memoryAnchors.join(" · ")}
                                </Mono>
                              )}
                            </div>
                            {score !== undefined && (
                              <button
                                type="button"
                                onClick={() => startPractice(i)}
                                className="shrink-0 border border-border px-2 py-1 text-primary hover:border-primary/40 transition-colors"
                                style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem" }}
                                aria-label={`Open question ${i + 1} and its saved feedback`}
                              >
                                {score}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => removeQuestion(q.id)}
                              className="text-muted-foreground/50 hover:text-destructive transition-colors shrink-0 opacity-0 group-hover:opacity-100"
                              aria-label="Remove question"
                            >
                              <Trash2 size={14} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          <div className="border-t border-border px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <Mono className="label-sm text-muted-foreground">
              {practicing
                ? `Practicing ${queueIndex + 1} / ${bank.length}`
                : allScored
                  ? `All ${bank.length} scored`
                  : scoredCount > 0
                    ? `${scoredCount} of ${bank.length} scored`
                    : "Queue ready when you are"}
            </Mono>
            <button
              type="button"
              disabled={bank.length === 0}
              onClick={() => startPractice(practicing ? 0 : resumeIndex)}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm transition-colors ${
                bank.length === 0
                  ? "bg-muted text-muted-foreground cursor-not-allowed"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              }`}
              style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
            >
              {practicing
                ? hasProgress
                  ? "Restart practice"
                  : "Back to the question"
                : allScored
                  ? "Practice again"
                  : scoredCount > 0
                    ? `Resume at Q${resumeIndex + 1}`
                    : "Start practice"}
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </section>

      {/* ── Simulator ────────────────────────────────────────────────── */}
      <section
        ref={simulatorRef}
        className="border-t border-border pt-10 min-w-0 scroll-mt-[var(--nav-offset)]"
      >
        <div className="mb-8 min-w-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">SIMULATOR</Mono>
            <Display className="text-[clamp(1.5rem,3.5vw,2rem)] font-bold block text-foreground">
              Practice one question at a time
            </Display>
          </div>
          {practicing && current && (
            <div className="flex items-center gap-3 shrink-0">
              <Mono className="label-sm text-muted-foreground">
                Q{queueIndex + 1} / {bank.length} · {current.tag}
              </Mono>
              <button
                type="button"
                onClick={resetCurrent}
                className="flex items-center gap-1.5 label-sm border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                <RotateCcw size={11} /> RESTART
              </button>
            </div>
          )}
        </div>

        {!practicing && allScored ? (
          <div className="border border-primary/20 bg-card p-8 text-center">
            <Mono className="label-xs text-primary tracking-widest block mb-3">
              QUEUE FINISHED
            </Mono>
            <p className="text-sm text-foreground max-w-md mx-auto leading-relaxed">
              You worked through all {bank.length} questions
              {averageScore === null ? "" : `, averaging ${averageScore}`}. Want four more on
              this job description? They will skip anything you have already been asked.
            </p>
            {genWall ? (
              <div className="mt-6 text-left">
                <QuotaWall block={genWall} action="generate four more questions" />
              </div>
            ) : (
              jdText.trim() && (
                <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
                  <button
                    type="button"
                    disabled={generatingMore}
                    onClick={() => void handleGenerateMore()}
                    className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm hover:bg-primary/90 transition-colors disabled:opacity-60"
                    style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                  >
                    <Sparkles size={13} />
                    {generatingMore ? "Writing four more…" : "Generate 4 more"}
                  </button>
                </div>
              )
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
              <button
                type="button"
                onClick={() => startPractice(0)}
                className="flex items-center gap-2 border border-border bg-card px-5 py-2.5 rounded-lg text-sm hover:border-primary/40 transition-colors"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
              >
                Practice again
              </button>
            </div>
          </div>
        ) : !practicing || !current ? (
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
                    className={`w-6 h-6 rounded-full flex items-center justify-center label-sm font-medium transition-all ${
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
                  <Mono className="label-xs text-muted-foreground block">DARESUME AI</Mono>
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
                  <Mono className="label-xs text-muted-foreground">YOUR ANSWER</Mono>
                </div>
                <textarea
                  value={currentAnswer}
                  onChange={(e) => setCurrentAnswer(e.target.value)}
                  placeholder="Type your answer here. Use STAR when relevant: Situation, Task, Action, Result..."
                  className="w-full h-48 bg-muted/40 border border-border rounded-lg p-4 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
                />
                {phase === "followup" && evalWall ? (
                  <div className="mt-4">
                    <QuotaWall block={evalWall} action="score this answer" />
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <Mono className="label-sm text-muted-foreground">{wordCount} words</Mono>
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
                )}
                {evalError && !evalWall && <p className="text-sm text-destructive mt-3">{evalError}</p>}
              </div>
            )}

            {phase === "feedback" && feedback && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row items-stretch gap-4 min-w-0">
                  <div className="figma-card p-6 text-center flex flex-col justify-center sm:min-w-[112px]">
                    <Display className="text-6xl font-bold text-primary leading-none block">
                      {feedback.score}
                    </Display>
                    <Mono className="label-xs text-muted-foreground block mt-2">SCORE</Mono>
                  </div>
                  <div className="flex-1 min-w-0 figma-card p-6">
                    <Mono className="label-xs text-primary tracking-widest block mb-3">OVERALL VERDICT</Mono>
                    <p className="text-sm leading-relaxed text-foreground">{feedback.verdict}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div
                    className="figma-card p-6"
                    style={{ borderLeftWidth: 2, borderLeftColor: "#059669" }}
                  >
                    <Mono className="label-xs tracking-widest block mb-4" style={{ color: "#059669" }}>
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
                    <Mono className="label-xs tracking-widest block mb-4" style={{ color: "#b45309" }}>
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
                    <Mono className="label-xs text-primary tracking-widest">SUGGESTED ANSWER</Mono>
                  </div>
                  <Paragraphs text={feedback.suggestedAnswer} />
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

      {customOpen && (
        <CustomQuestionsDialog
          value={customRaw}
          busy={sorting}
          onChange={setCustomRaw}
          onAdd={() => void handleAddCustom()}
          onClose={() => setCustomOpen(false)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          eyebrow="DELETE PRACTICE RUN"
          title={`Delete ${confirmDelete.label}?`}
          body="The questions, your answers, and the scores go with it. This cannot be undone."
          confirmLabel="Delete"
          onConfirm={() => void removeSession(confirmDelete.id)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </PageShell>
  );
}

/**
 * One saved run inside a Saved practice group.
 *
 * Shared by both groupings. The row is the same whether the heading above it is a theme or
 * a company, and keeping one copy is what stops the two views drifting apart.
 */
function SavedRunRow({
  run,
  active,
  opening,
  showSort,
  sortingThis,
  sortBusy,
  onOpen,
  onSort,
  onDelete,
}: {
  run: SavedRun;
  /** This run is the one on screen. */
  active: boolean;
  opening: boolean;
  showSort: boolean;
  sortingThis: boolean;
  /** Some sort is running, anywhere on the page. */
  sortBusy: boolean;
  onOpen: (startAt?: number) => void;
  onSort: () => void;
  onDelete: () => void;
}) {
  const s = run.session;

  return (
    <div
      className={`border-t border-border px-3 sm:px-5 py-3 min-w-0 ${
        active ? "bg-primary/[0.04]" : ""
      }`}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-foreground font-medium truncate">{s.label}</span>
          <span className="block text-xs text-muted-foreground truncate mt-0.5">
            {[
              `${s.questionCount} ${s.questionCount === 1 ? "question" : "questions"}`,
              `${s.scoredCount} scored`,
              s.averageScore === null ? "" : `avg ${s.averageScore}`,
              formatSessionDate(s.updatedAt),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {showSort && (
          <button
            type="button"
            disabled={sortBusy}
            onClick={onSort}
            className="shrink-0 rounded-lg px-3 py-1.5 border border-border text-primary hover:border-primary/40 hover:bg-primary/5 transition-colors disabled:opacity-60"
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "0.65rem",
              letterSpacing: "0.05em",
            }}
          >
            {sortingThis ? "SORTING…" : "SORT INTO TOPICS"}
          </button>
        )}
        <button
          type="button"
          disabled={opening}
          onClick={() => onOpen()}
          className="shrink-0 rounded-lg px-3 py-1.5 bg-primary/15 text-primary hover:bg-primary/25 transition-colors disabled:opacity-60"
          style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", letterSpacing: "0.05em" }}
        >
          {opening ? "OPENING…" : active ? "REOPEN" : "OPEN"}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="p-2 rounded-lg text-muted-foreground/60 hover:text-destructive hover:bg-destructive/5 transition-colors shrink-0"
          aria-label={`Delete practice run ${s.label}`}
        >
          <Trash2 size={14} />
        </button>
      </div>
      {run.questions.some((q) => q.prompt) && (
        <ul className="mt-2 space-y-1">
          {run.questions.map((q) =>
            q.prompt ? (
              <li key={`${s.id}-${q.index}`}>
                <button
                  type="button"
                  disabled={opening}
                  onClick={() => onOpen(q.index)}
                  className="w-full flex items-start gap-2 text-left text-sm text-foreground/90 hover:text-primary transition-colors py-0.5 disabled:opacity-60"
                >
                  <Mono className="label-xs text-muted-foreground shrink-0 mt-0.5">
                    {String(q.index + 1).padStart(2, "0")}
                  </Mono>
                  <span className="break-words flex-1 min-w-0">{q.prompt}</span>
                  {/* Scored questions reopen on their feedback, so the number says what
                      clicking will show. */}
                  <Mono
                    className={`label-xs shrink-0 mt-0.5 ${
                      typeof q.score === "number" ? "text-primary" : "text-muted-foreground/60"
                    }`}
                  >
                    {typeof q.score === "number" ? q.score : "NOT ANSWERED"}
                  </Mono>
                </button>
              </li>
            ) : null,
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Model prose, with its own breaks kept.
 *
 * A suggested answer runs several hundred words through Situation, Task, Action, Result.
 * In one `<p>` the browser folds every newline away and it arrives as a wall, which is
 * the one shape nobody reads back to an interviewer.
 */
function Paragraphs({ text }: { text: string }) {
  const blocks = text
    .split(/\n\s*\n|\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (blocks.length === 0) return null;

  return (
    <div className="space-y-3">
      {blocks.map((block, i) => (
        <p key={i} className="text-sm leading-relaxed text-foreground">
          {block}
        </p>
      ))}
    </div>
  );
}
