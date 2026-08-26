import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, History, Trash2 } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  deleteAnalysis,
  listAnalyses,
  type AnalysisSummary,
} from "../lib/analysis";
import { titleCaseRole } from "../lib/text";
import { Display, Mono } from "./Typography";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

export function AnalysisHistory({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<AnalysisSummary[] | null>(null);
  const [open, setOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<AnalysisSummary | null>(null);

  useEffect(() => {
    // A missing history is not worth an error banner on the start screen.
    void listAnalyses()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  async function remove(id: string) {
    setPendingDelete(null);
    setItems((current) => (current ? current.filter((item) => item.id !== id) : current));
    try {
      await deleteAnalysis(id);
    } catch {
      // Roll back the optimistic remove if the server refused.
      setItems(await listAnalyses().catch(() => []));
    }
  }

  if (!items || items.length === 0) return null;

  return (
    <div className="mb-8 min-w-0">
      {/* Closed by default, but built as a real card rather than a caption. As small grey
          label text it read as a heading, so nobody tried clicking it. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="past-analyses"
        className={`w-full flex items-center gap-3 bg-card border border-border rounded-xl px-4 sm:px-5 py-3 hover:bg-muted/30 hover:border-primary/30 transition-colors min-w-0 ${
          open ? "mb-3" : ""
        }`}
        style={{ boxShadow: CARD_SHADOW }}
      >
        <span className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
          <History size={14} className="text-primary" />
        </span>

        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm text-foreground font-medium">Past analyses</span>
          <span className="block text-xs text-muted-foreground mt-0.5">
            {items.length} saved {items.length === 1 ? "run" : "runs"}, open one to revisit it
          </span>
        </span>

        {open ? (
          <ChevronDown size={16} className="text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight size={16} className="text-muted-foreground shrink-0" />
        )}
      </button>

      <div
        id="past-analyses"
        hidden={!open}
        // Capped rather than paginated: a long history should scroll inside its own box
        // instead of pushing the resume and JD fields off the screen.
        className="bg-card rounded-xl border border-border overflow-x-hidden overflow-y-auto max-h-[22rem] min-w-0"
        style={{ boxShadow: CARD_SHADOW }}
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3.5 border-b border-border last:border-0 min-w-0 hover:bg-muted/25 transition-colors"
          >
            <button
              type="button"
              onClick={() => onOpen(item.id)}
              className="flex-1 min-w-0 text-left flex items-center gap-3 sm:gap-4"
            >
              <ScoreBadge score={item.overall} />

              <span className="min-w-0 flex-1">
                <span className="block text-sm text-foreground font-medium truncate">
                  {item.company
                    ? `${titleCaseRole(item.role)} · ${item.company}`
                    : titleCaseRole(item.role)}
                </span>
                <span className="block text-xs text-muted-foreground truncate mt-0.5">
                  {item.topGap ? `Top gap: ${item.topGap}` : "No blocking gaps"}
                </span>
              </span>

              <Mono className="text-[10px] text-muted-foreground hidden sm:inline shrink-0">
                {formatDate(item.analyzedAt)}
              </Mono>
              <ChevronRight size={14} className="text-muted-foreground shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setPendingDelete(item)}
              className="p-2 rounded-lg text-muted-foreground/60 hover:text-destructive hover:bg-destructive/5 transition-colors shrink-0"
              aria-label={`Delete analysis for ${item.role}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          eyebrow="DELETE ANALYSIS"
          title={
            pendingDelete.company
              ? `${titleCaseRole(pendingDelete.role)} · ${pendingDelete.company}`
              : titleCaseRole(pendingDelete.role)
          }
          body="This removes the saved result and its evidence map. Experience is not touched. You can run the same resume and job again later."
          confirmLabel="Delete"
          onConfirm={() => void remove(pendingDelete.id)}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 70 ? "#4361ee" : score >= 40 ? "#b45309" : "#dc2626";
  return (
    <span
      className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
      style={{ backgroundColor: `${color}14`, color }}
    >
      <Display className="text-sm font-bold">{score}</Display>
    </span>
  );
}

/** Recent runs read better as "3d ago"; older ones need the actual date. */
function formatDate(iso: string): string {
  const then = new Date(iso);
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return then.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
