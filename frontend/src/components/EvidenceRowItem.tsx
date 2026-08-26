import { ChevronDown, ChevronRight } from "lucide-react";
import { STRENGTH_CONFIG } from "../data/sample";
import type { EvidenceRow, EvidenceStatus, Strength } from "../types";
import { StrengthBadge } from "./StrengthBadge";
import { Mono } from "./Typography";

/** The agent's verdict, in the badge vocabulary the landing page already uses. */
const STATUS_STRENGTH: Record<EvidenceStatus, Strength> = {
  match: "strong",
  partial: "partial",
  gap: "missing",
};

/** The rule behind each verdict, worded for the candidate.
 *
 * These mirror the three definitions the agent is given in EVALUATE_SYSTEM. They are static
 * rather than generated because the rule does not change per row, so paying a model to
 * restate it twelve times a run would buy nothing. Keep them in step with that prompt.
 */
const STATUS_VERDICT: Record<EvidenceStatus, { word: string; reason: string }> = {
  match: {
    word: "THIS IS A MATCH",
    reason:
      "Your resume demonstrates this outright, with something concrete a reader can point to.",
  },
  partial: {
    word: "THIS IS PARTIAL",
    reason:
      "Your resume gets close to this, but it is thin on at least one of scope, ownership, or result. Saying how big it was, that you led it, or what changed because of it is usually what moves this to a match.",
  },
  gap: {
    word: "THIS IS A GAP",
    reason:
      "Nothing in your resume speaks to this. That does not mean you have never done it, only that this resume does not say so, and the resume is all the employer reads.",
  },
};

export function EvidenceRowItem({
  row,
  expanded,
  onToggle,
  highlight = false,
}: {
  row: EvidenceRow;
  expanded: boolean;
  onToggle: () => void;
  highlight?: boolean;
}) {
  const strength = STATUS_STRENGTH[row.status];

  return (
    <div
      className={`flex items-stretch border-b border-border/60 last:border-0 min-w-0 ${
        highlight ? "feature-hot" : ""
      }`}
    >
      <div
        style={{
          width: 3,
          flexShrink: 0,
          backgroundColor: row.status === "gap" ? "transparent" : STRENGTH_CONFIG[strength].color,
        }}
      />
      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="w-full text-left grid gap-2 sm:gap-4 px-3 sm:px-5 py-3 items-start sm:items-center hover:bg-muted/20 transition-colors min-w-0 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_96px_14px]"
        >
          <span className="text-sm text-foreground font-medium break-words min-w-0">
            {row.requirementLabel || row.requirement}
          </span>
          <span className="min-w-0">
            {row.evidenceLabel ? (
              <span className="block text-sm text-foreground truncate">{row.evidenceLabel}</span>
            ) : (
              <span className="block text-sm text-muted-foreground/50 italic">Not found</span>
            )}
          </span>
          {/* Left aligned so the badge starts where the MATCH header does. Right aligning it
              pushed it to the card edge, away from the evidence it belongs to. */}
          <span className="flex items-center gap-1.5 justify-self-start">
            <StrengthBadge strength={strength} />
          </span>
          <span className="text-muted-foreground shrink-0 justify-self-end">
            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </span>
        </button>

        {expanded && (
          <div className="px-3 sm:px-5 pb-4 -mt-0.5">
            <div className="rounded-lg bg-primary/[0.08] border border-primary/15 px-4 py-3 space-y-3">
              {/* The label above is a 4 word stand-in, so the wording the JD actually used
                  has to be readable somewhere. */}
              <div>
                <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1.5">
                  WHAT THE JOB ASKS FOR
                </Mono>
                <p className="text-sm text-foreground leading-relaxed">{row.requirement}</p>
              </div>
              <div>
                <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1.5">
                  WHAT YOUR RESUME SHOWS
                </Mono>
                <p className="text-sm text-foreground/80 italic leading-relaxed">
                  {row.resumeEvidence || "Nothing in the resume speaks to this requirement."}
                </p>
              </div>
              {/* Without this the row shows the two inputs and a verdict, and never says what
                  rule turned one into the other. Confidence used to sit here instead, which read
                  as a second score and explained nothing. It still discounts the number behind
                  the scenes, it just is not something a candidate can act on. */}
              <div className="pt-1 border-t border-border/60">
                <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1.5 mt-2">
                  WHY {STATUS_VERDICT[row.status].word}
                </Mono>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {STATUS_VERDICT[row.status].reason}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
