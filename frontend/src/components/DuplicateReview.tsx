import { useMemo, useState } from "react";
import { GitMerge, Layers, Trash2 } from "lucide-react";
import type { DuplicateAction, DuplicateCandidate } from "../lib/memory";
import { Display, Mono } from "./Typography";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

function normalize(line: string): string {
  return line.trim().replace(/^[-•*·—–]+/, "").toLowerCase().replace(/\s+/g, " ");
}

function lines(body: string): string[] {
  return body
    .split("\n")
    .map((line) => line.trim().replace(/^[-•*·—–]\s*/, ""))
    .filter(Boolean);
}

/**
 * Suspected duplicates, shown side by side so the user can settle them.
 *
 * The machine can tell that two write-ups resemble each other. It cannot tell whether they
 * are one job described twice or two real jobs, and getting that wrong deletes something
 * the user cannot get back, so it is a question rather than a decision.
 */
export function DuplicateReview({
  items,
  onResolve,
}: {
  items: DuplicateCandidate[];
  onResolve: (id: string, action: DuplicateAction) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div
      className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-5 sm:p-6 mb-6"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <Layers size={13} className="text-amber-600 shrink-0" />
        <Mono className="text-[10px] text-amber-700 tracking-widest">NEEDS YOUR CALL</Mono>
      </div>
      <Display className="text-xl font-bold block text-foreground">
        {items.length === 1
          ? "One entry looks like work you already have"
          : `${items.length} entries look like work you already have`}
      </Display>
      <p className="text-sm text-muted-foreground mt-1.5 mb-5 max-w-2xl">
        Tailoring a resume rewrites the same work for each job, so these were held back rather
        than filed twice. Nothing has been added or changed yet.
      </p>

      <div className="space-y-4">
        {items.map((item) => (
          <DuplicateCard key={item.id} item={item} onResolve={onResolve} />
        ))}
      </div>
    </div>
  );
}

function DuplicateCard({
  item,
  onResolve,
}: {
  item: DuplicateCandidate;
  onResolve: (id: string, action: DuplicateAction) => void;
}) {
  const [busy, setBusy] = useState(false);

  // What merging would actually add. Usually a tailored rewrite says the same things in
  // different words, and this is the part that is genuinely new.
  const fresh = useMemo(() => {
    const known = new Set(lines(item.existing.body).map(normalize));
    return lines(item.body).filter((line) => !known.has(normalize(line)));
  }, [item]);

  function act(action: DuplicateAction) {
    setBusy(true);
    onResolve(item.id, action);
  }

  return (
    <div className="bg-card rounded-lg border border-border p-4 sm:p-5 min-w-0">
      <div className="grid gap-4 sm:gap-6 md:grid-cols-2 min-w-0">
        <Side
          eyebrow="ALREADY IN EXPERIENCE"
          title={item.existing.title}
          subtitle={sub(item.existing.metadata)}
          body={lines(item.existing.body)}
        />
        <Side
          eyebrow="FROM THIS RESUME"
          title={item.title}
          subtitle={sub(item.metadata)}
          body={lines(item.body)}
          fresh={new Set(fresh.map(normalize))}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-border">
        <button
          type="button"
          disabled={busy}
          onClick={() => act("merge")}
          className="flex items-center gap-1.5 text-[11px] bg-primary text-primary-foreground px-3.5 py-2 rounded-lg font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <GitMerge size={12} />
          MERGE
          {fresh.length > 0 && <span className="font-normal">· adds {fresh.length}</span>}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act("keep")}
          className="flex items-center gap-1.5 text-[11px] border border-border bg-card px-3.5 py-2 rounded-lg text-foreground hover:bg-muted/50 transition-colors disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Layers size={12} />
          KEEP BOTH
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act("discard")}
          className="flex items-center gap-1.5 text-[11px] px-3.5 py-2 rounded-lg text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          <Trash2 size={12} />
          DISCARD
        </button>
        <Mono className="text-[10px] text-muted-foreground ml-auto hidden sm:block">
          {Math.round(item.similarity * 100)}% similar
        </Mono>
      </div>
    </div>
  );
}

function Side({
  eyebrow,
  title,
  subtitle,
  body,
  fresh,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  body: string[];
  fresh?: Set<string>;
}) {
  return (
    <div className="min-w-0">
      <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">
        {eyebrow}
      </Mono>
      <p className="text-sm text-foreground font-medium break-words">{title}</p>
      {subtitle && (
        <Mono className="text-[10px] text-muted-foreground/70 block mt-1">{subtitle}</Mono>
      )}
      <ul className="mt-2.5 space-y-1.5">
        {body.map((line, i) => {
          const isNew = fresh?.has(normalize(line));
          return (
            <li
              key={i}
              className={`text-xs leading-relaxed break-words ${
                isNew
                  ? "text-foreground bg-chart-3/15 rounded px-1.5 py-0.5 -mx-1.5"
                  : "text-muted-foreground"
              }`}
            >
              {line}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The dates and role sitting in metadata, on one line. */
function sub(metadata: Record<string, unknown>): string {
  const parts = ["role", "period", "year"]
    .map((key) => metadata?.[key])
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  return parts.join(" · ");
}
