import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, FileText, PenLine, X } from "lucide-react";
import { SAMPLE_RESUME } from "../data/sample";
import { getAnalysisResumeText, suggestRewrites } from "../lib/analysis";
import {
  buildResume,
  downloadTextFile,
  fillLine,
  openBlanks,
  printResume,
  resumeFileStem,
  splitLine,
} from "../lib/resumeBuild";
import { layoutResume, resumeToHtml, resumeToPlain } from "../lib/resumeTemplate";
import type { AccountSnapshot } from "../lib/account";
import { quotaBlockFrom, quotaBlockFromAccount, type QuotaBlock } from "../lib/billing";
import { asFillRequest } from "../lib/text";
import type { BulletRewrite, RewriteDraft } from "../types";
import { Display, Mono } from "./Typography";
import { QuotaWall } from "./QuotaWall";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

/** Milliseconds between one blank's highlight landing and the next one starting. */
const SWEEP_STAGGER = 160;

/** One in-flight (or finished) rewrite fetch per analysis, so React Strict Mode remounts
 *  cannot fire the paid POST twice before the first result is stored. */
const rewriteRequests = new Map<string, Promise<BulletRewrite[]>>();

function requestRewrites(analysisId: string, force = false): Promise<BulletRewrite[]> {
  if (force) rewriteRequests.delete(analysisId);
  const hit = rewriteRequests.get(analysisId);
  if (hit) return hit;
  const pending = suggestRewrites(analysisId).catch((err: unknown) => {
    rewriteRequests.delete(analysisId);
    throw err;
  });
  rewriteRequests.set(analysisId, pending);
  return pending;
}

/**
 * Rewrites for the requirements the resume only half proves.
 *
 * The left column is the resume they will download: the original page, then each Keep
 * swaps that line in place. The right column is the queue. Pass leaves the original wording.
 */
export function RewritePanel({
  analysisId,
  role,
  partialCount,
  rewrites,
  onRewrites,
  draft,
  onDraft,
  showcase = false,
  onOpenGaps,
  account,
}: {
  analysisId: string;
  role: string;
  partialCount: number;
  rewrites: BulletRewrite[] | null;
  onRewrites: (next: BulletRewrite[] | null) => void;
  draft: RewriteDraft;
  onDraft: (next: RewriteDraft) => void;
  showcase?: boolean;
  /** Opens Skill Gaps. Edits only retouch lines already on this resume. */
  onOpenGaps?: () => void;
  account?: AccountSnapshot | null;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<QuotaBlock | null>(null);
  const wall = blocked ?? quotaBlockFromAccount(account, "rewrite");
  const [resumeText, setResumeText] = useState<string | null>(showcase ? SAMPLE_RESUME : null);
  const [resumeError, setResumeError] = useState<string | null>(null);

  useEffect(() => {
    setBlocked(null);
    setError(null);
  }, [analysisId]);

  useEffect(() => {
    if (showcase) {
      setResumeText(SAMPLE_RESUME);
      setResumeError(null);
      return;
    }
    let cancelled = false;
    setResumeText(null);
    setResumeError(null);
    void getAnalysisResumeText(analysisId)
      .then((text) => {
        if (!cancelled) setResumeText(text);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setResumeError(err instanceof Error ? err.message : "Could not read your resume text.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [analysisId, showcase]);

  function run(force = false) {
    setWorking(true);
    setError(null);
    setBlocked(null);
    void requestRewrites(analysisId, force)
      .then((items) => onRewrites(items))
      .catch((err: unknown) => {
        const refused = quotaBlockFrom(err);
        if (refused) setBlocked(refused);
        else setError(err instanceof Error ? err.message : "The rewrite did not finish.");
      })
      .finally(() => setWorking(false));
  }

  function setAnswers(before: string, answers: string[]) {
    onDraft({ ...draft, fills: { ...draft.fills, [before]: answers } });
  }

  function keep(before: string) {
    const keptNow = draft.kept ?? [];
    const passedNow = draft.passed ?? [];
    onDraft({
      ...draft,
      kept: keptNow.includes(before) ? keptNow : [...keptNow, before],
      passed: passedNow.filter((line) => line !== before),
    });
  }

  function pass(before: string) {
    const keptNow = draft.kept ?? [];
    const passedNow = draft.passed ?? [];
    onDraft({
      ...draft,
      kept: keptNow.filter((line) => line !== before),
      passed: passedNow.includes(before) ? passedNow : [...passedNow, before],
    });
  }

  function undo(before: string) {
    onDraft({
      ...draft,
      kept: (draft.kept ?? []).filter((line) => line !== before),
      passed: (draft.passed ?? []).filter((line) => line !== before),
    });
  }

  const keptLines = useMemo(() => {
    if (!rewrites) return [];
    return rewrites
      .filter((item) => (draft.kept ?? []).includes(item.before))
      .map((item) => ({
        before: item.before,
        after: fillLine(item.after, draft.fills[item.before] ?? []),
      }));
  }, [rewrites, draft]);

  const pending = useMemo(() => {
    if (!rewrites) return [];
    const keptNow = draft.kept ?? [];
    const passedNow = draft.passed ?? [];
    return rewrites.filter(
      (item) => !keptNow.includes(item.before) && !passedNow.includes(item.before),
    );
  }, [rewrites, draft.kept, draft.passed]);

  const current = pending[0] ?? null;
  const reviewedCount = (draft.kept ?? []).length + (draft.passed ?? []).length;
  const built = useMemo(
    () => (resumeText ? buildResume(resumeText, keptLines) : null),
    [resumeText, keptLines],
  );
  const sheet = useMemo(() => (built ? layoutResume(built.text) : null), [built]);
  const stem = resumeFileStem(role);
  const previewHtml = sheet
    ? resumeToHtml(
        sheet,
        stem,
        {
          pending: current ? [current.before] : [],
          kept: [],
        },
        { scrollFocus: !showcase, demo: showcase },
      )
    : "";
  const printHtml = sheet ? resumeToHtml(sheet, stem) : "";
  const plain = sheet ? resumeToPlain(sheet) : "";

  if (partialCount === 0) {
    return (
      <div className="bg-card rounded-xl border border-dashed border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">
          Nothing here is half proven. Every requirement either reads clearly off your resume or
          is missing from it entirely. Wording will not fix the missing ones. Skill Gaps and the
          Evidence Agent are the next step: add the work in Experience, then run this job again.
        </p>
        {onOpenGaps && (
          <button
            type="button"
            onClick={onOpenGaps}
            className="mt-4 text-xs text-primary hover:text-primary/80 font-medium"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            OPEN SKILL GAPS
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={showcase ? "h-full min-h-0 flex flex-col" : ""}>
      {!showcase && (
        <>
          <Display className="text-2xl font-bold block mb-2 text-foreground">
            Sharpen what is already on the page
          </Display>
          <p className="text-sm text-muted-foreground mb-6 max-w-3xl">
            These suggestions only retouch bullets this resume already has, so they read closer to
            this job. They do not add work you have not written down. The left page is this version of
            the document, not a final resume. Skill Gaps and the Evidence Agent come next: add
            experience or a project, then analyze this job again. Looking at the page is free.
            Suggestions cost one rewrite from your plan, and only start when you ask.
          </p>
        </>
      )}

      <div
        className={
          showcase
            ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(240px,0.85fr)] gap-4 h-auto lg:h-full min-h-0"
            : "grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)] gap-4 lg:gap-5 items-start"
        }
      >
        <LiveResume
          html={previewHtml}
          printHtml={printHtml}
          plain={plain}
          stem={stem}
          loading={!resumeText && !resumeError}
          error={resumeError}
          missed={built?.missed ?? []}
          step={current ? reviewedCount + 1 : reviewedCount}
          total={rewrites?.length ?? 0}
          focusKey={current?.before ?? "done"}
          compact={showcase}
        />

        <aside
          className={
            showcase
              ? "min-w-0 h-auto lg:h-full overflow-visible lg:overflow-hidden space-y-3"
              : "min-w-0 lg:sticky lg:top-20 space-y-3"
          }
        >
          {working ? (
            <div
              className="bg-card rounded-xl border border-primary/25 p-8 text-center"
              style={{ boxShadow: CARD_SHADOW }}
              aria-live="polite"
              aria-busy="true"
            >
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4 animate-pulse">
                <PenLine size={22} className="text-primary" />
              </div>
              <Display className="text-xl font-bold text-foreground block mb-1">Hang tight.</Display>
              <p className="text-sm text-foreground/80">Rewriting lines on your resume</p>
              <Mono className="label-sm text-muted-foreground block mt-2">
                This usually takes a few seconds
              </Mono>
            </div>
          ) : rewrites === null && wall && !showcase ? (
            <QuotaWall block={wall} action="suggest rewrites" dense />
          ) : rewrites === null ? (
            <div
              className="bg-card rounded-xl border border-border p-6 text-center"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <PenLine size={19} className="text-primary" />
              </div>
              <p className="text-sm text-foreground font-medium mb-1">
                {error ? "Suggestions did not load" : `${partialCount} ${partialCount === 1 ? "line" : "lines"} worth sharpening`}
              </p>
              <p className="text-sm text-muted-foreground mb-5 leading-relaxed">
                {error
                  ? error
                  : "Looking at the resume on the left is free. Asking for suggestions uses one rewrite from your plan. Only lines already on this resume are rewritten."}
              </p>
              {showcase ? (
                <p className="text-xs text-muted-foreground">Sample suggestions are already loaded.</p>
              ) : (
                <button
                  type="button"
                  onClick={() => run(Boolean(error))}
                  className="bg-primary text-primary-foreground px-5 py-2.5 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors"
                >
                  {error ? "Try again" : "Suggest rewrites"}
                </button>
              )}
            </div>
          ) : rewrites.length === 0 ? (
            <div className="bg-card rounded-xl border border-dashed border-border p-6 text-center">
              <p className="text-sm text-muted-foreground">
                Nothing worth changing. What is holding these requirements back is missing from
                the resume, not the wording. Skill Gaps and the Evidence Agent are next.
              </p>
              {onOpenGaps && (
                <button
                  type="button"
                  onClick={onOpenGaps}
                  className="mt-4 text-xs text-primary hover:text-primary/80 font-medium"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  OPEN SKILL GAPS
                </button>
              )}
            </div>
          ) : (
            <>
              {!showcase && (
                <div className="flex items-baseline justify-between gap-3 px-0.5">
                  <Mono className="label-xs text-muted-foreground tracking-widest">
                    {current
                      ? `SUGGESTION ${reviewedCount + 1} OF ${rewrites.length}`
                      : "CAUGHT UP"}
                  </Mono>
                  <p className="label-sm text-muted-foreground">
                    {(draft.kept ?? []).length} kept · {(draft.passed ?? []).length} passed
                  </p>
                </div>
              )}

              {current ? (
                <RewriteCard
                  key={current.before}
                  item={current}
                  answers={draft.fills[current.before] ?? []}
                  onAnswers={(answers) => setAnswers(current.before, answers)}
                  onKeep={() => keep(current.before)}
                  onPass={() => pass(current.before)}
                  compact={showcase}
                />
              ) : (
                <div
                  className="bg-card rounded-xl border border-border p-5 text-center"
                  style={{ boxShadow: CARD_SHADOW }}
                >
                  <p className="text-sm text-foreground font-medium mb-1">All suggestions reviewed</p>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    The left page is this version of the resume, not the last one. Next, Skill Gaps
                    and the Evidence Agent: add the missing work in Experience, then run this job
                    again. Undo a Keep or Pass below if you want it back.
                  </p>
                  {onOpenGaps && (
                    <button
                      type="button"
                      onClick={onOpenGaps}
                      className="mt-4 text-xs text-primary hover:text-primary/80 font-medium"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      OPEN SKILL GAPS
                    </button>
                  )}
                </div>
              )}

              {((draft.kept ?? []).length > 0 || (draft.passed ?? []).length > 0) && rewrites && (
                <ReviewedList
                  rewrites={rewrites}
                  kept={draft.kept ?? []}
                  passed={draft.passed ?? []}
                  onUndo={undo}
                />
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function LiveResume({
  html,
  printHtml,
  plain,
  stem,
  loading,
  error,
  missed,
  step,
  total,
  focusKey,
  compact = false,
}: {
  html: string;
  printHtml: string;
  plain: string;
  stem: string;
  loading: boolean;
  error: string | null;
  missed: string[];
  step: number;
  total: number;
  focusKey: string;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div
        className="bg-card rounded-xl border border-border overflow-hidden h-[13rem] sm:h-[18rem] lg:h-full min-h-0 min-w-0"
        style={{ boxShadow: CARD_SHADOW }}
      >
        {error ? (
          <p className="text-sm text-destructive p-4">{error}</p>
        ) : loading ? (
          <div className="h-full bg-muted/40 animate-pulse" />
        ) : html ? (
          <iframe
            key={focusKey}
            title="Resume preview"
            srcDoc={html}
            className="w-full h-full border-0 bg-[#eee]"
          />
        ) : (
          <p className="text-sm text-muted-foreground p-4">No resume text to show yet.</p>
        )}
      </div>
    );
  }

  return (
    <div
      className="bg-card rounded-xl border border-border p-3 sm:p-4 min-w-0"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
        <div>
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-0.5">
            YOUR RESUME
          </Mono>
          <p className="text-xs text-muted-foreground">
            {total > 0
              ? `Suggestion ${Math.min(step, total)} of ${total}`
              : "This version of the resume. Not a final draft."}
          </p>
        </div>
        {html && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => printResume(stem, printHtml || html)}
              className="flex items-center gap-1.5 label-sm bg-primary text-primary-foreground px-3 py-1.5 rounded-lg font-semibold hover:bg-primary/90 transition-colors"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              <FileText size={12} />
              SAVE AS PDF
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(`${stem}.txt`, plain)}
              className="flex items-center gap-1.5 label-sm border border-border bg-card px-3 py-1.5 rounded-lg text-foreground hover:bg-muted/50 transition-colors"
              style={{ fontFamily: "var(--font-mono)" }}
            >
              <Download size={12} />
              DOWNLOAD .TXT
            </button>
          </div>
        )}
      </div>

      {missed.length > 0 && (
        <p className="text-xs text-muted-foreground mb-2 px-1 leading-relaxed">
          {missed.length} kept {missed.length === 1 ? "line was" : "lines were"} not found in your
          resume text, so {missed.length === 1 ? "it was" : "they were"} left as originally written.
        </p>
      )}

      {error ? (
        <p className="text-sm text-destructive px-1">{error}</p>
      ) : loading ? (
        <div className="h-[720px] rounded-lg bg-muted/40 animate-pulse" />
      ) : html ? (
        <div className="rounded-lg border border-border overflow-auto bg-[#eee] max-h-[min(80vh,1100px)]">
          <iframe
            key={focusKey}
            title="Resume preview"
            srcDoc={html}
            className="w-full h-[1100px] bg-[#eee]"
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground px-1">No resume text to show yet.</p>
      )}
    </div>
  );
}

function RewriteCard({
  item,
  answers,
  onAnswers,
  onKeep,
  onPass,
  compact = false,
}: {
  item: BulletRewrite;
  answers: string[];
  onAnswers: (next: string[]) => void;
  onKeep: () => void;
  onPass: () => void;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const parts = useMemo(() => splitLine(item.after), [item.after]);
  const line = fillLine(item.after, answers);
  const blanksLeft = openBlanks(line);

  async function copy() {
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard is blocked in some browsers without a user gesture chain or over http.
    }
  }

  return (
    <div
      className="bg-card rounded-xl border border-border p-4 min-w-0"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <div className="mb-3 pb-3 border-b border-border/60 min-w-0">
        <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
          WHERE THIS HELPS
        </Mono>
        <Display className="text-base font-bold text-foreground block leading-snug break-words">
          {item.requirementLabel || item.requirement}
        </Display>
      </div>

      <div className="space-y-3">
        <div className="min-w-0">
          <Mono className="label-xs text-muted-foreground/70 block mb-1">NOW</Mono>
          <p className="text-sm text-muted-foreground leading-relaxed break-words">{item.before}</p>
        </div>
        <div className="rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-2.5 min-w-0">
          <Mono className="label-xs text-primary tracking-widest block mb-1.5">NEW</Mono>
          <p className="text-[15px] text-foreground font-medium leading-loose break-words min-w-0">
            {parts.map((part, i) =>
              part.blank ? (
                <Blank
                  key={i}
                  hint={part.hint}
                  need={item.needsInput[part.index] ?? part.hint}
                  value={answers[part.index] ?? ""}
                  delayMs={part.index * SWEEP_STAGGER}
                  onChange={(value) => {
                    const next = [...answers];
                    while (next.length <= part.index) next.push("");
                    next[part.index] = value;
                    onAnswers(next);
                  }}
                />
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </p>
          <p className="mt-2 text-sm text-foreground/80 leading-relaxed">{item.why}</p>
        </div>
      </div>

      {item.needsInput.length > 0 && !compact && (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground mb-2 leading-relaxed">
            Type into the highlighted blanks. Each one wants a real detail from your own work.
          </p>
          <ul className="space-y-1">
            {item.needsInput.map((need) => (
              <li key={need} className="text-xs text-foreground/80 flex gap-2">
                <span className="text-chart-3">·</span>
                {asFillRequest(need)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 pt-3.5 border-t border-border/60 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onKeep}
          className="flex items-center gap-1.5 label-sm px-3 py-1.5 rounded-lg border border-strong/40 bg-strong/10 text-strong hover:bg-strong/15 transition-colors"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Check size={12} />
          KEEP
        </button>
        <button
          type="button"
          onClick={onPass}
          className="flex items-center gap-1.5 label-sm px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted/50 transition-colors"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <X size={12} />
          PASS
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copy this line"
          title="Copy this line"
          className="flex items-center justify-center w-[30px] h-[26px] border border-border bg-card rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
        >
          {copied ? <Check size={12} className="text-strong" /> : <Copy size={12} />}
        </button>
        {blanksLeft > 0 && !compact && (
          <p className="label-sm text-chart-3 leading-snug">
            Empty blanks stay as brackets on the left.
          </p>
        )}
      </div>
    </div>
  );
}

function ReviewedList({
  rewrites,
  kept,
  passed,
  onUndo,
}: {
  rewrites: BulletRewrite[];
  kept: string[];
  passed: string[];
  onUndo: (before: string) => void;
}) {
  const rows = rewrites.filter((item) => kept.includes(item.before) || passed.includes(item.before));
  if (rows.length === 0) return null;
  return (
    <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5">
      <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">REVIEWED</Mono>
      <ul className="space-y-1.5">
        {rows.map((item) => {
          const wasKept = kept.includes(item.before);
          return (
            <li key={item.before} className="flex items-start justify-between gap-2">
              <p className="text-xs text-foreground/80 leading-snug min-w-0">
                <span className={wasKept ? "text-strong" : "text-muted-foreground"}>
                  {wasKept ? "Kept" : "Passed"}
                </span>
                {": "}
                {item.requirementLabel || item.requirement}
              </p>
              <button
                type="button"
                onClick={() => onUndo(item.before)}
                className="label-xs text-muted-foreground hover:text-foreground shrink-0"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                UNDO
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * One blank in a rewrite, as an input that grows with what is typed.
 *
 * The invisible copy of the text is what sets the width: it sits in the same grid cell as
 * the input, so the field is exactly as wide as its own content with no measuring in JS.
 */
function Blank({
  hint,
  need,
  value,
  delayMs,
  onChange,
}: {
  hint: string;
  need: string;
  value: string;
  delayMs: number;
  onChange: (next: string) => void;
}) {
  return (
    <span
      className="blank-sweep inline-grid align-baseline rounded max-w-full mx-0.5"
      style={{ animationDelay: `${delayMs}ms` }}
    >
      <span aria-hidden className="col-start-1 row-start-1 px-1.5 invisible whitespace-pre">
        {value || hint}
      </span>
      <input
        type="text"
        value={value}
        maxLength={70}
        onChange={(event) => onChange(event.target.value)}
        placeholder={hint}
        aria-label={asFillRequest(need)}
        className="col-start-1 row-start-1 w-full min-w-0 px-1.5 bg-transparent font-medium text-foreground border-0 border-b border-dashed border-chart-3/70 rounded-none placeholder:text-chart-3/55 focus:outline-none focus:border-solid focus:border-chart-3"
      />
    </span>
  );
}
