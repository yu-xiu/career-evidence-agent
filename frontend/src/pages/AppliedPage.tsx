import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppliedCalendar } from "../components/AppliedCalendar";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageShell } from "../components/PageShell";
import { PracticeFolder } from "../components/PracticeFolder";
import { Display, Mono } from "../components/Typography";
import {
  STATUS_LABELS,
  collectAskedQuestions,
  createApplication,
  createRound,
  deleteApplication,
  generatePrepPlan,
  loadApplications,
  saveApplication,
  todayKey,
} from "../lib/applied";
import {
  FOLDER_SESSION_LIMIT,
  listInterviewSessions,
  practiceForApplication,
  sessionsForApplication,
} from "../lib/interview";
import type {
  ApplicationStatus,
  InterviewRound,
  InterviewSessionSummary,
  JobApplication,
  PrepPlan,
} from "../types";

const STATUSES = Object.keys(STATUS_LABELS) as ApplicationStatus[];

export function AppliedPage({
  onPrepareInterview,
}: {
  onPrepareInterview: (applicationId: string) => void;
}) {
  const [apps, setApps] = useState<JobApplication[]>([]);
  const [practice, setPractice] = useState<InterviewSessionSummary[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [plan, setPlan] = useState<{ appId: string; plan: PrepPlan } | null>(null);
  const [planning, setPlanning] = useState<string | null>(null);
  const [planError, setPlanError] = useState<{ appId: string; message: string } | null>(null);
  const [saveState, setSaveState] = useState<Record<string, "idle" | "saving" | "saved">>({});
  const [pendingRound, setPendingRound] = useState<{
    appId: string;
    company: string;
    round: InterviewRound;
  } | null>(null);

  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<ApplicationStatus>("applied");
  const [appliedDate, setAppliedDate] = useState(todayKey);
  const [link, setLink] = useState("");

  const [error, setError] = useState<string | null>(null);
  /** The card the calendar just sent us to. Cleared once the page has scrolled to it. */
  const [focusId, setFocusId] = useState<string | null>(null);
  const saveTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const appsRef = useRef<JobApplication[]>([]);
  appsRef.current = apps;

  useEffect(() => {
    void loadApplications()
      .then(setApps)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Could not load applications."),
      );
    // One request for every card, asking for a page big enough to fill each folder.
    // Practice is a nice to have here, so a failure stays quiet rather than covering the
    // tracker in an error.
    void listInterviewSessions(undefined, FOLDER_SESSION_LIMIT)
      .then(setPractice)
      .catch(() => setPractice([]));
  }, []);

  /**
   * Open one card and carry the page down to it.
   *
   * The tracker can be long, and the calendar sits at the top of it, so expanding a card
   * on its own looks like the click did nothing.
   */
  function openApplication(id: string) {
    setExpandedId(id);
    setFocusId(id);
  }

  useEffect(() => {
    if (!focusId) return;
    // Runs after the card has rendered open, so the scroll lands on its full height.
    const card = document.getElementById(`application-${focusId}`);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    setFocusId(null);
  }, [focusId]);

  // Typing in a round's notes should not fire a request per keystroke.
  function queueSave(app: JobApplication) {
    const timers = saveTimers.current;
    clearTimeout(timers.get(app.id));
    timers.set(
      app.id,
      setTimeout(() => {
        void saveApplication(app).catch((err: unknown) =>
          setError(err instanceof Error ? err.message : "Could not save changes."),
        );
      }, 600),
    );
  }

  function persistOne(id: string, patch: Partial<JobApplication>) {
    setApps((current) => {
      const next = current.map((a) => (a.id === id ? { ...a, ...patch } : a));
      appsRef.current = next;
      const updated = next.find((a) => a.id === id);
      if (updated) queueSave(updated);
      return next;
    });
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!company.trim() || !title.trim()) return;
    try {
      const app = await createApplication({ company, title, status, appliedDate, link });
      setApps((current) => [app, ...current]);
      setCompany("");
      setTitle("");
      setStatus("applied");
      setLink("");
      setAppliedDate(todayKey());
      setExpandedId(app.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that application.");
    }
  }

  function updateApp(id: string, patch: Partial<JobApplication>) {
    persistOne(id, patch);
  }

  function removeApp(id: string) {
    setApps((current) => current.filter((a) => a.id !== id));
    void deleteApplication(id).catch(() => setError("Could not delete that application."));
    if (expandedId === id) setExpandedId(null);
    if (plan?.appId === id) setPlan(null);
  }

  function addRound(app: JobApplication) {
    const nextNum = app.rounds.length === 0 ? 1 : Math.max(...app.rounds.map((r) => r.roundNumber)) + 1;
    updateApp(app.id, { rounds: [...app.rounds, createRound(nextNum)], status: "interviewing" });
  }

  function updateRound(
    appId: string,
    roundId: string,
    patch: Partial<JobApplication["rounds"][number]>,
  ) {
    const app = apps.find((a) => a.id === appId);
    if (!app) return;
    persistOne(appId, {
      rounds: app.rounds.map((r) => (r.id === roundId ? { ...r, ...patch } : r)),
    });
  }

  function removeRound(appId: string, roundId: string) {
    const app = apps.find((a) => a.id === appId);
    if (!app) return;
    persistOne(appId, { rounds: app.rounds.filter((r) => r.id !== roundId) });
  }

  /**
   * Ask for a plan. Refresh is true only when one already exists, so pressing this on a
   * card that has never been planned cannot quietly pay for the same plan twice.
   */
  async function handlePlanNext(app: JobApplication) {
    const refresh = Boolean(app.prepPlan);
    setPlanning(app.id);
    setPlanError(null);
    try {
      const next = await generatePrepPlan(app.id, refresh);
      const at = new Date().toISOString();
      setApps((current) =>
        current.map((a) => (a.id === app.id ? { ...a, prepPlan: next, prepPlanAt: at } : a)),
      );
      setPlan({ appId: app.id, plan: next });
    } catch (err) {
      setPlanError({
        appId: app.id,
        message: err instanceof Error ? err.message : "Could not plan the next round.",
      });
    } finally {
      setPlanning(null);
    }
  }

  async function saveNow(id: string) {
    const timers = saveTimers.current;
    clearTimeout(timers.get(id));
    timers.delete(id);
    const app = appsRef.current.find((a) => a.id === id);
    if (!app) return;
    setSaveState((current) => ({ ...current, [id]: "saving" }));
    try {
      await saveApplication(app);
      setError(null);
      setSaveState((current) => ({ ...current, [id]: "saved" }));
      window.setTimeout(() => {
        setSaveState((current) => (current[id] === "saved" ? { ...current, [id]: "idle" } : current));
      }, 2500);
    } catch (err) {
      setSaveState((current) => ({ ...current, [id]: "idle" }));
      setError(err instanceof Error ? err.message : "Could not save changes.");
    }
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
        <div className="min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">APPLIED</Mono>
          <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
            Application tracker
          </Display>
          <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
            Track roles you’ve applied to, log each interview round, and turn asked questions into a next-round prep
            plan. Saved in this browser until a backend is connected.
          </p>
        </div>
        <AppliedCalendar apps={apps} onOpenApplication={openApplication} />
      </div>

      {error && <p className="text-sm text-destructive mb-6">{error}</p>}

      {/* Add application */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="figma-card p-4 sm:p-6 mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 min-w-0"
      >
        <label className="sm:col-span-1 lg:col-span-1 min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">COMPANY</Mono>
          <input
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            required
            placeholder="Acme Corp"
            className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
          />
        </label>
        <label className="sm:col-span-1 lg:col-span-2 min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">TITLE</Mono>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="Senior PM, Growth"
            className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
          />
        </label>
        <label className="min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">STATUS</Mono>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
            className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">APPLIED</Mono>
          <input
            type="date"
            value={appliedDate}
            onChange={(e) => setAppliedDate(e.target.value)}
            className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
          />
        </label>
        <div className="flex items-end min-w-0">
          <button
            type="submit"
            className="w-full h-10 flex items-center justify-center gap-2 bg-primary text-primary-foreground text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors"
            style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
          >
            <Plus size={14} />
            ADD
          </button>
        </div>
        <label className="sm:col-span-2 lg:col-span-6 min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
            LINK (OPTIONAL)
          </Mono>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://boards.greenhouse.io/..."
            className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
          />
        </label>
      </form>

      {apps.length === 0 ? (
        <div className="border border-dashed border-border rounded-xl p-10 text-center bg-card">
          <p className="text-sm text-muted-foreground">No applications yet. Add a company and title above.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => {
            const open = expandedId === app.id;
            const asked = collectAskedQuestions(app);
            const showPlan = plan?.appId === app.id ? plan.plan : null;
            const practised = practiceForApplication(practice, app.id);

            return (
              <div
                key={app.id}
                id={`application-${app.id}`}
                className="figma-card min-w-0 scroll-mt-[calc(var(--nav-offset)+0.75rem)]"
              >
                <div className="px-4 sm:px-5 py-4 flex flex-wrap items-start gap-3 justify-between">
                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : app.id)}
                    className="flex items-start gap-3 text-left min-w-0 flex-1"
                  >
                    {open ? (
                      <ChevronDown size={16} className="text-muted-foreground mt-1 shrink-0" />
                    ) : (
                      <ChevronRight size={16} className="text-muted-foreground mt-1 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <Display className="text-xl font-bold text-foreground block break-words">
                        {app.company}
                      </Display>
                      <p className="text-sm text-muted-foreground mt-0.5">{app.title}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
                        <Mono className="label-xs text-primary tracking-wide">
                          {STATUS_LABELS[app.status].toUpperCase()}
                        </Mono>
                        <Mono className="label-xs text-muted-foreground">
                          Applied {app.appliedDate || "not set"}
                        </Mono>
                        <Mono className="label-xs text-muted-foreground">
                          {app.rounds.length} round{app.rounds.length === 1 ? "" : "s"}
                        </Mono>
                        {practised && (
                          <Mono className="label-xs text-primary">
                            Practised {practised.scoredCount} of {practised.questionCount}
                            {practised.averageScore === null ? "" : ` · avg ${practised.averageScore}`}
                          </Mono>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPrepareInterview(app.id)}
                      className="flex items-center justify-center bg-primary text-primary-foreground px-3.5 py-2 label-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors"
                      style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                    >
                      {practised ? "Continue prep" : "Prepare interview"}
                    </button>
                    {app.link && (
                      <a
                        href={app.link}
                        target="_blank"
                        rel="noreferrer"
                        className="text-muted-foreground hover:text-primary p-1.5"
                        aria-label="Open job link"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => removeApp(app.id)}
                      className="text-muted-foreground hover:text-destructive p-1.5"
                      aria-label="Delete application"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="border-t border-border px-4 sm:px-5 py-5 space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="min-w-0">
                        <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                          STATUS
                        </Mono>
                        <select
                          value={app.status}
                          onChange={(e) =>
                            updateApp(app.id, { status: e.target.value as ApplicationStatus })
                          }
                          className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="min-w-0">
                        <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                          APPLIED DATE
                        </Mono>
                        <input
                          type="date"
                          value={app.appliedDate}
                          onChange={(e) => updateApp(app.id, { appliedDate: e.target.value })}
                          className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
                        />
                      </label>
                      <label className="min-w-0">
                        <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                          LINK
                        </Mono>
                        <input
                          value={app.link}
                          onChange={(e) => updateApp(app.id, { link: e.target.value })}
                          placeholder="Posting URL"
                          className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
                        />
                      </label>
                    </div>

                    <PracticeFolder
                      sessions={sessionsForApplication(practice, app.id)}
                      onPrepareInterview={() => onPrepareInterview(app.id)}
                    />

                    <div>
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <Mono className="label-xs text-muted-foreground tracking-widest">
                          INTERVIEW ROUNDS
                        </Mono>
                        <button
                          type="button"
                          onClick={() => addRound(app)}
                          className="flex items-center gap-1.5 label-sm text-primary hover:text-primary/80"
                          style={{ fontFamily: "var(--font-mono)" }}
                        >
                          <Plus size={12} /> ADD ROUND
                        </button>
                      </div>

                      {app.rounds.length === 0 ? (
                        <div className="border border-dashed border-border p-4 space-y-3">
                          <p className="text-sm text-muted-foreground">
                            No rounds yet. Prepare for this role in Interview, or add a round after a screen.
                          </p>
                          <button
                            type="button"
                            onClick={() => onPrepareInterview(app.id)}
                            className="flex items-center justify-center bg-primary text-primary-foreground px-4 py-2 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors"
                          >
                            Prepare interview
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {app.rounds
                            .slice()
                            .sort((a, b) => a.roundNumber - b.roundNumber)
                            .map((r) => (
                              <div key={r.id} className="border border-border bg-muted/15 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-3">
                                    <Mono className="label-sm text-primary">ROUND</Mono>
                                    <input
                                      type="number"
                                      min={1}
                                      value={r.roundNumber}
                                      onChange={(e) =>
                                        updateRound(app.id, r.id, {
                                          roundNumber: Math.max(1, Number(e.target.value) || 1),
                                        })
                                      }
                                      className="w-14 h-8 bg-background border border-border px-2 text-sm text-center focus:outline-none focus:border-primary/40"
                                    />
                                    <input
                                      type="date"
                                      value={r.date}
                                      onChange={(e) => updateRound(app.id, r.id, { date: e.target.value })}
                                      className="h-8 bg-background border border-border px-2 text-sm focus:outline-none focus:border-primary/40"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingRound({ appId: app.id, company: app.company, round: r })
                                    }
                                    className="text-muted-foreground hover:text-destructive"
                                    aria-label={`Delete round ${r.roundNumber}`}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>

                                <label className="block min-w-0">
                                  <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                                    WHO YOU TALKED WITH
                                  </Mono>
                                  <input
                                    value={r.withWhom}
                                    onChange={(e) =>
                                      updateRound(app.id, r.id, { withWhom: e.target.value })
                                    }
                                    placeholder="e.g. Jane Doe · Hiring manager"
                                    className="w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm focus:outline-none focus:border-primary/40 focus:bg-card transition-colors"
                                  />
                                </label>

                                <label className="block min-w-0">
                                  <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                                    QUESTIONS ASKED
                                  </Mono>
                                  <textarea
                                    value={r.questionsAsked}
                                    onChange={(e) =>
                                      updateRound(app.id, r.id, { questionsAsked: e.target.value })
                                    }
                                    placeholder="One question per line. These feed Plan Next"
                                    className="w-full h-24 bg-background border border-border p-3 text-sm resize-none focus:outline-none focus:border-primary/40 leading-relaxed"
                                  />
                                </label>

                                <label className="block min-w-0">
                                  <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                                    REFLECTION / NOTES
                                  </Mono>
                                  <textarea
                                    value={r.reflection}
                                    onChange={(e) =>
                                      updateRound(app.id, r.id, { reflection: e.target.value })
                                    }
                                    placeholder="What went well, what felt shaky, what to fix next..."
                                    className="w-full h-24 bg-background border border-border p-3 text-sm resize-none focus:outline-none focus:border-primary/40 leading-relaxed"
                                  />
                                </label>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                      <Mono className="label-sm text-muted-foreground">
                        {asked.length} collected question{asked.length === 1 ? "" : "s"}
                        {saveState[app.id] === "saved" ? " · Saved" : ""}
                      </Mono>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void saveNow(app.id)}
                          disabled={saveState[app.id] === "saving"}
                          className="flex items-center gap-2 border border-border bg-card text-foreground px-5 py-2.5 text-sm rounded-lg hover:bg-muted transition-colors disabled:opacity-60"
                          style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                        >
                          {saveState[app.id] === "saving" ? "Saving…" : saveState[app.id] === "saved" ? "Saved" : "Save"}
                        </button>
                        {app.prepPlan && !showPlan && (
                          <button
                            type="button"
                            onClick={() => setPlan({ appId: app.id, plan: app.prepPlan! })}
                            className="flex items-center gap-2 border border-border bg-card text-foreground px-5 py-2.5 text-sm rounded-lg hover:bg-muted transition-colors"
                            style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                          >
                            Show plan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handlePlanNext(app)}
                          disabled={planning === app.id}
                          className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 text-sm rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-60"
                          style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                        >
                          <Sparkles size={14} />
                          {planning === app.id
                            ? "Reading your notes…"
                            : app.prepPlan
                              ? "Update plan"
                              : "Plan next"}
                        </button>
                      </div>
                    </div>

                    {planError?.appId === app.id && (
                      <p className="text-sm" style={{ color: "#dc2626" }}>
                        {planError.message}
                      </p>
                    )}

                    {showPlan && (
                      <div className="border border-primary/20 bg-card p-5 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Mono className="label-xs text-muted-foreground tracking-widest">
                            {app.prepPlanAt
                              ? `WRITTEN ${new Date(app.prepPlanAt).toLocaleDateString()}`
                              : "NEXT ROUND PLAN"}
                          </Mono>
                          <Mono className="label-xs text-muted-foreground">
                            Add a round, then update the plan
                          </Mono>
                        </div>
                        <div>
                          <Mono className="label-xs text-primary tracking-widest block mb-2">
                            ENCOURAGEMENT
                          </Mono>
                          <p className="text-sm leading-relaxed text-foreground">{showPlan.encouragement}</p>
                        </div>
                        <div>
                          <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">
                            FOCUS AREAS
                          </Mono>
                          <ul className="space-y-2">
                            {showPlan.focusAreas.map((f) => (
                              <li key={f} className="flex items-start gap-2 text-sm">
                                <span className="text-primary mt-0.5">•</span>
                                <span className="leading-relaxed">{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">
                            PRACTICE THESE
                          </Mono>
                          <ul className="space-y-2">
                            {showPlan.practiceQuestions.map((q) => (
                              <li key={q} className="text-sm leading-relaxed text-foreground border border-border bg-muted/20 px-3 py-2">
                                {q}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <Mono className="label-xs tracking-widest block mb-2" style={{ color: "#059669" }}>
                            NEXT ACTIONS
                          </Mono>
                          <ul className="space-y-2">
                            {showPlan.nextActions.map((a) => (
                              <li key={a} className="flex items-start gap-2 text-sm">
                                <span className="text-primary mt-0.5">•</span>
                                <span className="leading-relaxed">{a}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {pendingRound && (
        <ConfirmDialog
          eyebrow="DELETE ROUND"
          title={`Round ${pendingRound.round.roundNumber} at ${pendingRound.company}`}
          body="The notes on who you talked with, what they asked, and how it went will be removed. Practice for this job stays."
          confirmLabel="Delete"
          onConfirm={() => {
            removeRound(pendingRound.appId, pendingRound.round.id);
            setPendingRound(null);
          }}
          onCancel={() => setPendingRound(null)}
        />
      )}
    </PageShell>
  );
}
