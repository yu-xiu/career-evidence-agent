import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { PREVIEW_ROWS, STRENGTH_CONFIG } from "../data/sample";
import { Mono } from "./Typography";
import { StrengthBadge } from "./StrengthBadge";

/** Phone first viewport only shows a few rows so the hero CTA stays above the fold. */
const MOBILE_ROW_LIMIT = 3;

export function EvidencePreview() {
  return (
    <div
      className="bg-card rounded-xl overflow-hidden border border-border w-full min-w-0"
      style={{ boxShadow: "0 4px 24px rgba(79,110,158,0.10), 0 1px 4px rgba(26,31,54,0.08)" }}
    >
      <div className="border-b border-border px-3 sm:px-5 py-3 bg-secondary/60 flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="hidden sm:flex gap-1 shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
          </div>
          <Mono className="text-[11px] text-muted-foreground truncate min-w-0 sm:ml-1">
            Senior Engineer, AI Platform · Anthropic
          </Mono>
        </div>
        <div className="flex items-center gap-1.5 bg-primary/10 px-2 py-0.5 rounded-full shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          <Mono className="text-[10px] text-primary font-medium">76% match</Mono>
        </div>
      </div>

      <div className="hidden sm:grid gap-4 px-5 py-2.5 border-b border-border bg-muted/30 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_84px]">
        <Mono className="text-[10px] text-muted-foreground tracking-widest">REQUIREMENT</Mono>
        <Mono className="text-[10px] text-muted-foreground tracking-widest">CAREER EVIDENCE</Mono>
        <Mono className="text-[10px] text-muted-foreground tracking-widest">MATCH</Mono>
      </div>

      {PREVIEW_ROWS.map((row, index) => {
        const cfg = STRENGTH_CONFIG[row.strength];
        const hideOnMobile = index >= MOBILE_ROW_LIMIT;
        return (
          <div
            key={row.req}
            className={`flex items-stretch border-b border-border/60 last:border-0 hover:bg-muted/20 transition-colors min-w-0 ${
              hideOnMobile ? "hidden sm:flex" : ""
            }`}
          >
            <div
              style={{
                width: 3,
                flexShrink: 0,
                backgroundColor: row.strength === "missing" ? "transparent" : cfg.color,
              }}
            />
            <div className="flex-1 min-w-0 grid gap-2 sm:gap-4 px-3 sm:px-5 py-2.5 sm:py-3 items-start sm:items-center grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_84px]">
              <span className="text-sm text-foreground font-medium break-words min-w-0">{row.req}</span>
              <div className="min-w-0">
                {row.evidence ? (
                  <>
                    <div className="text-sm text-foreground leading-tight truncate">{row.evidence}</div>
                    <Mono className="text-[10px] text-muted-foreground">{row.source}</Mono>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground/50 italic">Not found</span>
                )}
              </div>
              <div>
                <StrengthBadge strength={row.strength} />
              </div>
            </div>
          </div>
        );
      })}

      <div className="sm:hidden border-t border-border px-3 py-2.5 bg-muted/20">
        <Mono className="text-[10px] text-muted-foreground tracking-wide">
          +{PREVIEW_ROWS.length - MOBILE_ROW_LIMIT} more requirements on desktop
        </Mono>
      </div>

      <div className="border-t border-border px-3 sm:px-5 py-3 bg-secondary/40 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span
          className="flex items-center gap-1.5 text-[11px] font-medium"
          style={{ color: STRENGTH_CONFIG.strong.color, fontFamily: "var(--font-mono)" }}
        >
          <CheckCircle2 size={12} /> 3 strong
        </span>
        <span className="text-muted-foreground/30">·</span>
        <span
          className="flex items-center gap-1.5 text-[11px] font-medium"
          style={{ color: STRENGTH_CONFIG.partial.color, fontFamily: "var(--font-mono)" }}
        >
          <AlertTriangle size={12} /> 1 partial
        </span>
        <span className="text-muted-foreground/30">·</span>
        <span
          className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <XCircle size={12} /> 2 gaps
        </span>
      </div>
    </div>
  );
}
