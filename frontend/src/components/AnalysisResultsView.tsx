import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  FolderSearch,
  XCircle,
} from "lucide-react";
import { scanWorkspace } from "../lib/analysis";
import type { AccountSnapshot } from "../lib/account";
import { quotaBlockFrom, quotaBlockFromAccount, type QuotaBlock } from "../lib/billing";
import { titleCaseRole } from "../lib/text";
import { AGENT_SUGGESTIONS, SAMPLE_REWRITES, STRENGTH_CONFIG } from "../data/sample";
import type {
  AnalysisResult,
  AnalysisTab,
  BulletRewrite,
  EvidenceRow,
  EvidenceStatus,
  GapSuggestion,
  Page,
  RewriteDraft,
} from "../types";
import { RewritePanel } from "./RewritePanel";
import { DemoChrome } from "./DemoChrome";
import { EvidenceRowItem } from "./EvidenceRowItem";
import { QuotaWall } from "./QuotaWall";
import { Display, Mono } from "./Typography";

/**
 * Ordered by what the reader does with each one: see the score, see the proof, fix the
 * wording, then go find or make the missing evidence.
 */
const TABS: { id: AnalysisTab; label: string }[] = [
  { id: "match", label: "Job Match" },
  { id: "evidence", label: "Evidence Map" },
  { id: "rewrite", label: "Resume Edits" },
  { id: "gaps", label: "Skill Gaps" },
  { id: "agent", label: "Evidence Agent" },
];

/** Requirements that still need work are the ones worth reading, so they sort first. */
const STATUS_ORDER: Record<EvidenceStatus, number> = { gap: 0, partial: 1, match: 2 };

/** Nothing typed and nothing kept. One frozen object, so resetting never causes a re-render loop. */
const EMPTY_DRAFT: RewriteDraft = { fills: {}, kept: [], passed: [] };

/**
 * The day a run happened, in the reader's own timezone.
 *
 * The row stores an instant, and the server used to format the day out of it. That put the
 * date a day ahead for anyone west of UTC through their whole evening.
 */
function analyzedOn(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";
const CARD_SHADOW_SOFT = "0 2px 8px rgba(26,31,54,0.04)";
const SCORE_SHADOW = "0 2px 12px rgba(67,97,238,0.14)";

/**
 * Landing demo tab body. Fixed height on large screens keeps the auto-rotate steady.
 * On phones the stage scrolls so Skill Gaps / Evidence Agent / Resume Edits are readable.
 */
const SHOWCASE_STAGE_CLASS =
  "relative max-h-[min(70dvh,34rem)] sm:max-h-none sm:h-[34rem] lg:h-[40rem] overflow-y-auto sm:overflow-hidden";

type AnalysisResultsViewProps = {
  data: AnalysisResult;
  setPage?: (p: Page) => void;
  /** Compact showcase mode for the landing page */
  showcase?: boolean;
  account?: AccountSnapshot | null;
};

export function AnalysisResultsView({
  data,
  setPage,
  showcase = false,
  account,
}: AnalysisResultsViewProps) {
  const [tab, setTab] = useState<AnalysisTab>("match");
  const [mounted, setMounted] = useState(false);
  const tabStripRef = useRef<HTMLDivElement>(null);
  const result = data;

  // Kept here, not in the tab panels. Switching tabs unmounts the panel, and those two
  // calls cost money. Evidence Map never had this problem because its data arrives with
  // the analysis itself.
  const [rewrites, setRewrites] = useState<BulletRewrite[] | null>(
    showcase ? SAMPLE_REWRITES : (data.rewrites ?? null),
  );
  const [suggestions, setSuggestions] = useState<GapSuggestion[] | null>(
    showcase ? AGENT_SUGGESTIONS : (data.workspaceScan ?? null),
  );
  // Same reason, and it matters more here: this is text the person typed by hand, so
  // losing it to a tab click would be losing their work rather than a paid call.
  const [draft, setDraft] = useState<RewriteDraft>(EMPTY_DRAFT);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 120);
    return () => clearTimeout(t);
  }, []);

  // A different analysis is a different session. Load what that run already stored.
  useEffect(() => {
    if (showcase) return;
    setRewrites(data.rewrites ?? null);
    setSuggestions(data.workspaceScan ?? null);
  }, [result.id, showcase, data.rewrites, data.workspaceScan]);

  useEffect(() => setDraft(EMPTY_DRAFT), [result.id]);

  useEffect(() => {
    if (!showcase) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    const id = window.setInterval(() => {
      setTab((current) => {
        const i = TABS.findIndex((item) => item.id === current);
        return TABS[(i + 1) % TABS.length].id;
      });
    }, 4000);
    return () => window.clearInterval(id);
  }, [showcase]);

  // Keep the active tab button in the strip, especially on phones where five labels
  // do not fit and the auto-rotate would otherwise leave Skill Gaps / Agent off-screen.
  // Scroll the strip itself rather than scrollIntoView, so the landing page does not jump.
  useEffect(() => {
    const strip = tabStripRef.current;
    if (!strip) return;
    const active = strip.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    if (!active) return;
    const left = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: Math.max(0, left), behavior: reduce ? "auto" : "smooth" });
  }, [tab]);

  const evidence = useMemo(() => {
    if (!showcase) return result.evidence;
    const by = (status: EvidenceStatus) => result.evidence.filter((row) => row.status === status);
    return [...by("gap").slice(0, 1), ...by("partial").slice(0, 2), ...by("match").slice(0, 2)];
  }, [showcase, result.evidence]);
  const gaps = showcase ? result.gaps.slice(0, 2) : result.gaps;
  const shownSuggestions = showcase ? (suggestions ?? []).slice(0, 2) : suggestions;

  const tree = (
    <div className="w-full min-w-0">
      <div className={`${showcase ? "mb-5" : "mb-8 sm:mb-10"} min-w-0`}>
        {!showcase && (
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">ANALYSIS RESULTS</Mono>
        )}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <Display
              className={`${showcase ? "text-xl sm:text-2xl" : "text-[clamp(1.75rem,5vw,3rem)]"} font-bold block leading-tight text-foreground break-words`}
            >
              {titleCaseRole(result.role)}
            </Display>
            <p className="text-muted-foreground mt-2 text-sm">
              {result.company ? `${result.company} · ` : ""}Analyzed {analyzedOn(result.analyzedAt)}
            </p>
          </div>
          <div
            className="sm:text-center shrink-0 bg-card rounded-xl border border-border px-5 sm:px-6 py-3.5 sm:py-4 self-start"
            style={{ boxShadow: SCORE_SHADOW }}
          >
            <Display
              className={`${showcase ? "text-[2.25rem]" : "text-[clamp(2.5rem,8vw,3.75rem)]"} font-bold leading-none block`}
              style={{ color: "#4361ee" }}
            >
              {result.overall}%
            </Display>
            <Mono className="label-xs text-muted-foreground block mt-1.5">OVERALL MATCH</Mono>
            {!showcase && (
              <p className="label-sm text-muted-foreground/80 mt-2 sm:max-w-[150px] leading-snug">
                The average across all {result.evidence.length} requirements, scored on your resume
                alone.
              </p>
            )}
          </div>
        </div>
      </div>

      <div
        ref={tabStripRef}
        className={`flex gap-1 ${showcase ? "mb-5" : "mb-8"} bg-muted p-1 rounded-lg w-full max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]`}
      >
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            data-tab={t.id}
            onClick={() => setTab(t.id)}
            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 label-sm sm:text-sm rounded-md whitespace-nowrap shrink-0 transition-all ${
              tab === t.id
                ? `bg-card text-foreground font-medium shadow-sm ${showcase ? "feature-hot" : ""}`
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={showcase ? SHOWCASE_STAGE_CLASS : undefined}>
      {tab === "match" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <div
            className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
            style={{ boxShadow: CARD_SHADOW }}
          >
            <Display className="text-xl font-bold block mb-1.5 text-foreground">Category breakdown</Display>
            {!showcase && (
              <p className="text-xs text-muted-foreground mb-6 leading-relaxed">
                Requirements grouped by theme. Each bar averages only the requirements inside it, so
                a bar built on one requirement moves further than one built on four.
              </p>
            )}
            {showcase && <div className="mb-4" />}
            <div className="space-y-5">
              {result.categories.map((c) => (
                <div key={c.label}>
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-sm text-foreground min-w-0">
                      {c.label}
                      {c.count > 0 && (
                        <Mono className="label-xs text-muted-foreground ml-2">
                          {c.count} REQ{c.count === 1 ? "" : "S"}
                        </Mono>
                      )}
                    </span>
                    <Mono className="text-sm font-medium text-foreground shrink-0">{c.score}%</Mono>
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
              <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">SUMMARY</Mono>
              <p className="text-sm leading-relaxed text-foreground">{result.summary}</p>
            </div>
            <div className="bg-primary/5 rounded-xl border border-primary/20 p-5 sm:p-6">
              <Mono className="label-xs text-primary tracking-widest block mb-3">RECOMMENDATION</Mono>
              <p className="text-sm leading-relaxed text-foreground">{result.recommendation}</p>
              {setPage && !showcase && (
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
        <EvidenceMap
          evidence={evidence}
          role={result.role}
          company={result.company}
          overall={result.overall}
          compact={showcase}
        />
      )}

      {tab === "gaps" && (
        // Same reason as Evidence Map: a single column of sentences stretched to 1280px
        // is a slog to read. Cap and center so each card is one comfortable line length.
        <div className="max-w-4xl mx-auto">
          {!showcase && (
            <>
              <Display className="text-2xl font-bold block mb-2 text-foreground">Skill gaps by priority</Display>
              <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
                What this resume does not prove yet, ranked by how much it costs you for this role.
                Resume Edits cannot invent these. Add the work in Experience or on the resume, then
                analyze this job again so the score can see it. Each gap has one action and a few
                showcase projects that would close it.
              </p>
            </>
          )}
          <div className="space-y-3">
            {gaps.map((g) => (
              <div
                key={g.skill}
                className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
                style={{ boxShadow: CARD_SHADOW_SOFT }}
              >
                <div className="flex items-start justify-between gap-4 mb-3">
                  <Display className="text-xl font-bold text-foreground">{g.skill}</Display>
                  <span
                    className={`label-xs px-2 py-1 rounded-full font-medium shrink-0 ${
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
                    <Mono className="label-xs text-primary tracking-wide block mb-1">→ ACTION</Mono>
                    <p className="text-sm text-foreground leading-relaxed">{g.action}</p>
                  </div>
                  {g.suggestedProjects.length > 0 && (
                    <div>
                      <Mono className="label-xs tracking-wide block mb-2" style={{ color: "#059669" }}>
                        SUGGESTED PROJECTS / SHOWCASE
                      </Mono>
                      <ul className="space-y-2">
                        {(showcase ? g.suggestedProjects.slice(0, 1) : g.suggestedProjects).map((p) => (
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
          {!showcase && (
            <button
              type="button"
              onClick={() => setTab("agent")}
              className="mt-6 flex items-center gap-2 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              OPEN EVIDENCE AGENT <ChevronRight size={12} />
            </button>
          )}
        </div>
      )}

      {tab === "rewrite" && (
        <RewritePanel
          analysisId={result.id}
          role={result.role}
          partialCount={result.evidence.filter((e) => e.status === "partial").length}
          rewrites={rewrites}
          onRewrites={setRewrites}
          draft={draft}
          onDraft={setDraft}
          showcase={showcase}
          onOpenGaps={() => setTab("gaps")}
          account={account}
        />
      )}

      {tab === "agent" && (
        <EvidenceAgentPanel
          analysisId={result.id}
          openCount={result.evidence.filter((e) => e.status !== "match").length}
          suggestions={shownSuggestions}
          onSuggestions={setSuggestions}
          setPage={showcase ? undefined : setPage}
          compact={showcase}
          account={account}
        />
      )}
      {showcase && tab !== "rewrite" && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent hidden sm:block"
          aria-hidden
        />
      )}
      </div>
    </div>
  );

  if (showcase) {
    const label = TABS.find((item) => item.id === tab)?.label ?? "Sample analysis";
    // Interactive so phones can scroll the stage and reach every tab.
    return (
      <DemoChrome eyebrow={`SAMPLE ANALYSIS · ${label}`} interactive>
        {tree}
      </DemoChrome>
    );
  }
  return tree;
}

/**
 * The evidence agent: the one place Experience enters an analysis.
 *
 * The score above is a fixed reading of the resume. This asks the separate question of
 * whether the candidate already has, somewhere in Experience, the raw material to close what
 * the resume left open. It runs on request rather than with the analysis, because it is a
 * model call per gap and most runs are never followed up on.
 */
function EvidenceAgentPanel({
  analysisId,
  openCount,
  suggestions,
  onSuggestions,
  setPage,
  compact = false,
  account,
}: {
  analysisId: string;
  openCount: number;
  suggestions: GapSuggestion[] | null;
  onSuggestions: (next: GapSuggestion[] | null) => void;
  setPage?: (p: Page) => void;
  compact?: boolean;
  account?: AccountSnapshot | null;
}) {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<QuotaBlock | null>(null);
  const wall = blocked ?? quotaBlockFromAccount(account, "workspace_scan");

  useEffect(() => {
    setBlocked(null);
    setError(null);
  }, [analysisId]);

  async function run() {
    setScanning(true);
    setError(null);
    setBlocked(null);
    try {
      onSuggestions(await scanWorkspace(analysisId));
    } catch (err) {
      const refused = quotaBlockFrom(err);
      if (refused) setBlocked(refused);
      else setError(err instanceof Error ? err.message : "The scan did not finish.");
    } finally {
      setScanning(false);
    }
  }

  if (openCount === 0) {
    return (
      <div className="bg-card rounded-xl border border-dashed border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Your resume already evidences every requirement here. Nothing for the agent to dig up.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {!compact && (
        <>
          <Display className="text-2xl font-bold block mb-2 text-foreground">
            What you already have for the gaps
          </Display>
          <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
            Resume Edits only rewrote lines already on this resume. This scan looks in Experience for
            work that could close what is still missing. It names the closest entry and what it would
            take to turn that into proof on the page. Add it in Experience, then run this job again.
            The score does not change until the new work is on the resume.
          </p>
        </>
      )}

      {suggestions === null && wall && !compact ? (
        <QuotaWall block={wall} action="scan Experience" dense />
      ) : suggestions === null ? (
        <div
          className="bg-card rounded-xl border border-border p-6 sm:p-8 text-center"
          style={{ boxShadow: CARD_SHADOW }}
        >
          <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <FolderSearch size={19} className="text-primary" />
          </div>
          <p className="text-sm text-foreground font-medium mb-1">
            {openCount} {openCount === 1 ? "requirement" : "requirements"} to dig into
          </p>
          <p className="text-sm text-muted-foreground mb-5 max-w-md mx-auto leading-relaxed">
            The agent reads everything in Experience, not just the resume you uploaded, so it can
            surface work you did years ago and never wrote down. Writing it into Experience does
            not raise this score until it is also on the resume and you analyze again.
          </p>
          <button
            type="button"
            disabled={scanning}
            onClick={() => void run()}
            className="bg-primary text-primary-foreground px-5 py-2.5 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
          >
            {scanning ? "Scanning Experience…" : "Scan my workspace"}
          </button>
          {error && <p className="text-sm text-destructive mt-4">{error}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {suggestions.map((s) => (
            <SuggestionCard key={s.requirement} suggestion={s} compact={compact} />
          ))}
        </div>
      )}

      {setPage && (
        <button
          type="button"
          onClick={() => setPage("memory")}
          className="mt-6 flex items-center gap-2 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          OPEN EXPERIENCE <ChevronRight size={12} />
        </button>
      )}
    </div>
  );
}

function SuggestionCard({
  suggestion,
  compact = false,
}: {
  suggestion: GapSuggestion;
  compact?: boolean;
}) {
  const { requirement, status, closest, assessment, actions } = suggestion;
  const shownActions = compact ? actions.slice(0, 1) : actions;

  return (
    <div
      className="bg-card rounded-xl border border-border p-5 sm:p-6 min-w-0"
      style={{ boxShadow: CARD_SHADOW_SOFT }}
    >
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <span
          className={`label-xs px-2 py-0.5 rounded-full font-medium ${
            status === "partial" ? "bg-amber-500/10 text-amber-600" : "bg-destructive/10 text-destructive"
          }`}
          style={{ fontFamily: "var(--font-mono)" }}
        >
          {status === "partial" ? "PARTIAL" : "NO EVIDENCE"}
        </span>
        <span className="text-sm font-medium text-foreground">{requirement}</span>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed mb-4">{assessment}</p>

      {closest ? (
        <div className="bg-muted/50 rounded-lg px-4 py-3 space-y-4">
          <div>
            <Mono className="label-xs text-primary tracking-wide block mb-1.5">
              CLOSEST IN EXPERIENCE · {closest.kind.toUpperCase()}
            </Mono>
            <p className="text-sm font-medium text-foreground mb-1">{closest.name}</p>
            <p className="text-sm text-muted-foreground leading-relaxed">{closest.why}</p>
          </div>
          {shownActions.length > 0 && (
            <div>
              <Mono className="label-xs tracking-wide block mb-2" style={{ color: "#059669" }}>
                TO MAKE IT COUNT
              </Mono>
              <ol className="space-y-2">
                {shownActions.map((a, i) => (
                  <li key={a} className="flex items-start gap-2.5 text-sm text-foreground">
                    <Mono className="label-xs text-muted-foreground mt-0.5 shrink-0">
                      {String.fromCharCode(97 + i)}.
                    </Mono>
                    <span className="leading-relaxed">{a}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-4 py-3">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Nothing in Experience is close enough to build on. This one has to be built from scratch,
            so treat it as a real gap rather than something to reword.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * The audit view: every requirement with the proof behind it.
 *
 * Laid out as the scannable table from the landing page rather than a stack of prose.
 * A row is one line, three columns, and the reasoning behind it is opt in, because a
 * requirement the resume clearly evidences needs confirming, not explaining.
 */
function EvidenceMap({
  evidence,
  role,
  company,
  overall,
  compact = false,
}: {
  evidence: EvidenceRow[];
  role: string;
  company: string;
  overall: number;
  compact?: boolean;
}) {
  const [open, setOpen] = useState<string[]>([]);

  const counts = useMemo(
    () => ({
      evidenced: evidence.filter((e) => e.status === "match").length,
      partial: evidence.filter((e) => e.status === "partial").length,
      gap: evidence.filter((e) => e.status === "gap").length,
    }),
    [evidence],
  );

  // One list, no filters. Each row is now two short phrases, so twelve of them fit on a
  // screen and splitting them across tabs would hide things for no gain. Sorted worst
  // first, which is the order someone reads this in anyway.
  const visible = useMemo(
    () => [...evidence].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
    [evidence],
  );

  const allOpen = visible.length > 0 && visible.every((e) => open.includes(e.requirement));

  return (
    // Capped and centered. The page runs to 1280px, and three columns of four-word
    // phrases stretched across that read as three unrelated lists rather than one row.
    <div className="max-w-4xl mx-auto">
      {!compact && (
        <>
          <Display className="text-2xl font-bold block mb-2 text-foreground">
            Resume → JD evidence map
          </Display>
          <p className="text-sm text-muted-foreground mb-5">
            Every requirement, judged against your resume alone. Click a row for the line that carries
            it.
          </p>
          <div className="flex flex-wrap items-center justify-end gap-3 mb-3">
            <button
              type="button"
              onClick={() => setOpen(allOpen ? [] : visible.map((e) => e.requirement))}
              className="label-sm text-muted-foreground hover:text-foreground transition-colors"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          </div>
        </>
      )}

      <div
        className="bg-card rounded-xl border border-border overflow-hidden min-w-0"
        style={{ boxShadow: CARD_SHADOW }}
      >
        <div className="border-b border-border px-3 sm:px-5 py-3 bg-secondary/60 flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="hidden sm:flex gap-1 shrink-0">
              <div className="w-2.5 h-2.5 rounded-full bg-border" />
              <div className="w-2.5 h-2.5 rounded-full bg-border" />
              <div className="w-2.5 h-2.5 rounded-full bg-border" />
            </div>
            <Mono className="label-sm text-muted-foreground truncate min-w-0 sm:ml-1">
              {company ? `${titleCaseRole(role)} · ${company}` : titleCaseRole(role)}
            </Mono>
          </div>
          <div className="flex items-center gap-1.5 bg-primary/10 px-2 py-0.5 rounded-full shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            <Mono className="label-xs text-primary font-medium">{overall}% match</Mono>
          </div>
        </div>

        <div className="hidden sm:grid gap-4 px-5 py-2.5 border-b border-border bg-muted/30 grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_96px_14px]">
          <Mono className="label-xs text-muted-foreground tracking-widest">REQUIREMENT</Mono>
          <Mono className="label-xs text-muted-foreground tracking-widest">RESUME EVIDENCE</Mono>
          <Mono className="label-xs text-muted-foreground tracking-widest">MATCH</Mono>
        </div>

        {visible.map((e) => (
          <EvidenceRowItem
            key={e.requirement}
            row={e}
            expanded={open.includes(e.requirement)}
            onToggle={() =>
              setOpen((prev) =>
                prev.includes(e.requirement)
                  ? prev.filter((r) => r !== e.requirement)
                  : [...prev, e.requirement],
              )
            }
          />
        ))}

        <div className="border-t border-border px-3 sm:px-5 py-3 bg-secondary/40 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span
            className="flex items-center gap-1.5 label-sm font-medium"
            style={{ color: STRENGTH_CONFIG.strong.color, fontFamily: "var(--font-mono)" }}
          >
            <CheckCircle2 size={12} /> {counts.evidenced} strong
          </span>
          <span className="text-muted-foreground/30">·</span>
          <span
            className="flex items-center gap-1.5 label-sm font-medium"
            style={{ color: STRENGTH_CONFIG.partial.color, fontFamily: "var(--font-mono)" }}
          >
            <AlertTriangle size={12} /> {counts.partial} partial
          </span>
          <span className="text-muted-foreground/30">·</span>
          <span
            className="flex items-center gap-1.5 label-sm text-muted-foreground"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            <XCircle size={12} /> {counts.gap} gaps
          </span>
        </div>
      </div>
    </div>
  );
}
