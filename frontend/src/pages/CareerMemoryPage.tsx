import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DuplicateReview } from "../components/DuplicateReview";
import { PageShell } from "../components/PageShell";
import { ScreenshotImport } from "../components/ScreenshotImport";
import { Display, Mono } from "../components/Typography";
import {
  createMemory,
  deleteMemory,
  listDuplicates,
  listMemory,
  meta,
  metaList,
  updateMemory,
  resolveDuplicate,
  type DuplicateAction,
  type DuplicateCandidate,
  type MemoryDraft,
  type MemoryEntry,
  type MemoryKind,
} from "../lib/memory";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

/**
 * One card per resume entry, in one list.
 *
 * There used to be a Projects tab and an Experience tab. That split only makes sense if
 * the resume made it, and most do not: a Projects section is largely a student and new
 * grad convention, so for everyone else the Projects tab sat empty. Filling it meant
 * inventing projects out of role bullets, which stored the same text twice and named it
 * differently every run. A resume entry is a heading plus bullets whichever section it
 * came from, so it gets one card either way.
 */
export function CareerMemoryPage() {
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // The entry the user is being asked about. Holding the entry rather than the id lets the
  // dialog name what it is about to delete.
  const [pendingDelete, setPendingDelete] = useState<MemoryEntry | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  // Read off a screenshot and not saved. They sit in a form until the user says so, the
  // same reason ingest parks a lookalike instead of filing it.
  const [importing, setImporting] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const addFormRef = useRef<HTMLDivElement>(null);
  const draftsRef = useRef<HTMLDivElement>(null);
  // Keys, not positions. Saving one draft must not remount the form next to it and throw
  // away whatever the user had already typed into it.
  const nextDraftKey = useRef(0);

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!adding) return;
    addFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [adding]);

  useEffect(() => {
    if (drafts.length === 0) return;
    draftsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [drafts.length]);

  async function refresh() {
    setLoading(true);
    try {
      setEntries(await listMemory());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your work.");
    } finally {
      setLoading(false);
    }
    // Separate call, and a failure here is not worth an error banner: the page is still
    // usable without the review panel, and the questions keep until next time.
    setDuplicates(await listDuplicates().catch(() => []));
  }

  async function resolve(id: string, action: DuplicateAction) {
    setDuplicates((current) => current.filter((d) => d.id !== id));
    try {
      await resolveDuplicate(id, action);
    } finally {
      // Merge rewrites an entry and keep adds one, so the list below is stale either way.
      await refresh();
    }
  }

  // Oldest first, which is the order ingest read them off the resume. Anything added by
  // hand lands at the bottom, where the user just put it.
  const visible = useMemo(
    () => [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [entries],
  );

  async function remove(id: string) {
    setPendingDelete(null);
    setEntries((current) => current.filter((e) => e.id !== id));
    await deleteMemory(id).catch(() => void refresh());
  }

  function addDrafts(read: MemoryDraft[]) {
    setImporting(false);
    setAdding(false);
    setEditingId(null);
    setDrafts((current) => [
      ...current,
      ...read.map((entry) => ({ key: `draft-${++nextDraftKey.current}`, entry })),
    ]);
  }

  function dropDraft(key: string) {
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">EXPERIENCE</Mono>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 min-w-0">
          <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground break-words">
            Everything you have done
          </Display>
          <Mono className="label-sm text-muted-foreground hidden md:block">
            {entries.length} entries
          </Mono>
        </div>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          Every entry from your resume, exactly as you wrote it, plus anything you add by hand.
          Analyses score your resume on its own, so nothing here can inflate a match. This is what
          the evidence agent searches when you ask how to close a gap.
        </p>
      </div>

      {error && <p className="text-sm text-destructive mb-6">{error}</p>}
      {loading && <Mono className="label-sm text-muted-foreground">Loading…</Mono>}

      {visible.length > 0 && <OutcomeSummary entries={visible} />}

      <DuplicateReview items={duplicates} onResolve={(id, action) => void resolve(id, action)} />

      {!loading && visible.length === 0 && (
        <div className="bg-card rounded-xl border border-dashed border-border p-10 text-center" style={{ boxShadow: CARD_SHADOW }}>
          <p className="text-sm text-foreground font-medium mb-1">Nothing here yet</p>
          <p className="text-sm text-muted-foreground">
            Run an analysis and the agent files your resume here. You can also add an entry by
            hand, or read one off a screenshot.
          </p>
        </div>
      )}

      {visible.length > 0 && (
        <div className="space-y-4">
          {visible.map((entry) =>
            editingId === entry.id ? (
              <EntryForm
                key={entry.id}
                initial={entry}
                onCancel={() => setEditingId(null)}
                onSaved={(updated) => {
                  setEntries((current) => current.map((e) => (e.id === updated.id ? updated : e)));
                  setEditingId(null);
                }}
              />
            ) : (
              <EntryCard
                key={entry.id}
                entry={entry}
                onEdit={() => {
                  setAdding(false);
                  setEditingId(entry.id);
                }}
                onDelete={() => setPendingDelete(entry)}
              />
            ),
          )}
        </div>
      )}

      <div className="mt-8">
        {drafts.length > 0 && (
          <div ref={draftsRef} className="scroll-mt-[var(--nav-offset)] mb-4">
            <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">
              READ FROM YOUR SCREENSHOT
            </Mono>
            <p className="text-sm text-muted-foreground mb-4 max-w-2xl">
              Nothing is saved yet. A screenshot can crop a line or misread a number, so check
              each one and fix what is wrong before you save it.
            </p>
            <div className="space-y-4">
              {drafts.map(({ key, entry }) => (
                <EntryForm
                  key={key}
                  initial={entry}
                  saveLabel="Save to Experience"
                  cancelLabel="Discard"
                  onCancel={() => dropDraft(key)}
                  onSaved={(saved) => {
                    setEntries((current) => [saved, ...current]);
                    dropDraft(key);
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {importing && (
          <ScreenshotImport onDrafts={addDrafts} onCancel={() => setImporting(false)} />
        )}

        {adding ? (
          <div
            ref={addFormRef}
            className="scroll-mt-[var(--nav-offset)]"
            style={{ minHeight: "calc(100dvh - var(--nav-offset) - 2.5rem)" }}
          >
            <EntryForm
              onCancel={() => setAdding(false)}
              onSaved={(entry) => {
                setEntries((current) => [entry, ...current]);
                setAdding(false);
              }}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setImporting(false);
                setAdding(true);
              }}
              className="flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-primary/90 transition-colors"
            >
              <Plus size={14} />
              Add new
            </button>
            {!importing && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setImporting(true);
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg border border-border text-sm font-semibold text-foreground hover:border-primary/40 hover:bg-muted/40 transition-colors"
              >
                <ImagePlus size={14} />
                From a screenshot
              </button>
            )}
          </div>
        )}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          eyebrow="DELETE ENTRY"
          title={pendingDelete.title}
          body="This removes the entry from Experience for good, and the evidence agent will stop being able to draw on it. Analyses you have already run keep their results."
          confirmLabel="Delete"
          onConfirm={() => void remove(pendingDelete.id)}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </PageShell>
  );
}

/** Drop leading hyphen/bullet glyphs. The card draws its own marker. */
function bulletLines(body: string): string[] {
  return body
    .split("\n")
    .map((line) => line.trim().replace(/^[-•*·—–]+\s*/, ""))
    .filter(Boolean);
}

/** A resume entry: heading on the left, its bullets and outcome on the right. */
function EntryCard({
  entry,
  onEdit,
  onDelete,
}: {
  entry: MemoryEntry;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const tags = metaList(entry, "tags");
  // Projects carry `year`, roles carry `period`. Same line either way.
  const dates = meta(entry, "period") || meta(entry, "year");

  return (
    <div
      className="bg-card rounded-xl border border-border p-4 sm:p-6 grid gap-4 sm:gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] min-w-0"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-3">
          <Display className="text-xl font-bold block text-foreground">{entry.title}</Display>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEdit}
              className="text-muted-foreground/60 hover:text-primary transition-colors"
              aria-label="Edit entry"
            >
              <Pencil size={13} />
            </button>
            <DeleteButton onClick={onDelete} />
          </div>
        </div>
        {meta(entry, "role") && (
          <p className="text-sm text-muted-foreground mt-1">{meta(entry, "role")}</p>
        )}
        {dates && (
          <Mono className="label-sm text-muted-foreground/60 block mt-2">{dates}</Mono>
        )}
        {entry.kind === "project" && (
          <Mono className="label-xs text-primary tracking-wide block mt-2">PROJECT</Mono>
        )}
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {tags.map((t) => (
              <span
                key={t}
                className="label-sm text-muted-foreground bg-muted px-2 py-0.5 rounded-full"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0">
        <ul className="space-y-2.5 pt-1">
          {bulletLines(entry.body).map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-sm">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/50 shrink-0" />
              <span className="leading-relaxed">{line}</span>
            </li>
          ))}
        </ul>
        <Outcome value={meta(entry, "impact")} />
      </div>
    </div>
  );
}

/** A result makes an entry usable as proof, so say plainly when there is not one. */
function Outcome({ value }: { value: string }) {
  if (value) {
    return (
      <div className="bg-muted/60 rounded-lg px-4 py-3 mt-4">
        <Mono className="label-xs block mb-1" style={{ color: "#059669" }}>
          MEASURED OUTCOME
        </Mono>
        <p className="text-sm font-semibold text-foreground">{value}</p>
      </div>
    );
  }
  return (
    <div className="border border-dashed border-border rounded-lg px-4 py-3 mt-4">
      <Mono className="label-xs text-muted-foreground block mb-1">NO MEASURED OUTCOME</Mono>
      <p className="text-sm text-muted-foreground leading-relaxed">
        What changed because of this work? A rate, a time saved, a number of users. Without one,
        this reads as a task rather than a result.
      </p>
    </div>
  );
}

/** Numbers are what turn an entry into proof, so make the ratio impossible to miss. */
function OutcomeSummary({ entries }: { entries: MemoryEntry[] }) {
  const measured = entries.filter((e) => meta(e, "impact")).length;
  if (measured === entries.length) return null;

  return (
    <p className="text-sm text-muted-foreground mb-4">
      {measured} of {entries.length} entries show a measured outcome. Those are the ones the agent
      can offer as hard proof, so the rest are worth revisiting.
    </p>
  );
}

function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-muted-foreground/60 hover:text-destructive transition-colors"
      aria-label="Delete entry"
    >
      <Trash2 size={13} />
    </button>
  );
}

const INPUT_CLASS =
  "w-full h-10 bg-muted/40 border border-border rounded-lg px-3 text-sm text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40 focus:bg-card transition-colors";

const LABELS: Record<MemoryKind, { title: string; primary: string; secondary: string; body: string }> = {
  project: {
    title: "Project name",
    primary: "Your role",
    secondary: "Year",
    body: "What you built and why it mattered, one line each",
  },
  experience: {
    title: "Company",
    primary: "Job title",
    secondary: "Period, e.g. 2021 to Present",
    body: "One highlight per line",
  },
  skill: { title: "", primary: "", secondary: "", body: "" },
  evidence: { title: "", primary: "", secondary: "", body: "" },
};

function metadataFor(
  kind: MemoryKind,
  primary: string,
  secondary: string,
  impact: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...extra, role: primary };
  if (kind === "project") {
    next.year = secondary;
    delete next.period;
  } else {
    next.period = secondary;
    delete next.year;
  }
  if (impact.trim()) next.impact = impact.trim();
  else delete next.impact;
  return next;
}

/**
 * What a form can start from: an entry already on file, or a draft that has no id yet
 * because nothing has been saved. The id is what decides create against update.
 */
type EntrySeed = {
  id?: string;
  kind: MemoryKind;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
};

/** A draft awaiting review, held with a stable key of its own. */
type Draft = { key: string; entry: MemoryDraft };

function EntryForm({
  initial,
  saveLabel,
  cancelLabel,
  onCancel,
  onSaved,
}: {
  initial?: EntrySeed;
  saveLabel?: string;
  cancelLabel?: string;
  onCancel: () => void;
  onSaved: (entry: MemoryEntry) => void;
}) {
  const editing = Boolean(initial?.id);
  const startKind: MemoryKind =
    initial?.kind === "project" || initial?.kind === "experience" ? initial.kind : "experience";
  const [kind, setKind] = useState<MemoryKind>(startKind);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [primary, setPrimary] = useState(initial ? meta(initial, "role") : "");
  const [secondary, setSecondary] = useState(
    initial ? meta(initial, "period") || meta(initial, "year") : "",
  );
  const [impact, setImpact] = useState(initial ? meta(initial, "impact") : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labels = LABELS[kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const metadata = metadataFor(kind, primary, secondary, impact, initial?.metadata ?? {});
      if (initial?.id) {
        onSaved(await updateMemory(initial.id, { kind, title, body, metadata }));
      } else {
        onSaved(await createMemory({ kind, title, body, metadata }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that entry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="bg-card rounded-xl border border-border p-5 sm:p-6 space-y-3"
      style={{ boxShadow: CARD_SHADOW }}
    >
      {editing && (
        <Mono className="label-xs text-muted-foreground tracking-widest block">EDIT ENTRY</Mono>
      )}
      <div className="flex gap-1 bg-muted p-1 rounded-lg w-fit">
        {(["experience", "project"] as MemoryKind[]).map((k) => (
          <button
            type="button"
            key={k}
            onClick={() => setKind(k)}
            className={`px-3.5 py-1.5 text-xs rounded-md transition-all ${
              kind === k
                ? "bg-card text-foreground font-medium shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {k === "experience" ? "Role" : "Project"}
          </button>
        ))}
      </div>
      <input
        className={INPUT_CLASS}
        placeholder={labels.title}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />
      <div className="grid grid-cols-2 gap-3">
        <input
          className={INPUT_CLASS}
          placeholder={labels.primary}
          value={primary}
          onChange={(e) => setPrimary(e.target.value)}
        />
        <input
          className={INPUT_CLASS}
          placeholder={labels.secondary}
          value={secondary}
          onChange={(e) => setSecondary(e.target.value)}
        />
      </div>
      <textarea
        className="w-full h-28 bg-muted/40 border border-border rounded-lg p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
        placeholder={labels.body}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      <input
        className={INPUT_CLASS}
        placeholder="Measured outcome (optional)"
        value={impact}
        onChange={(e) => setImpact(e.target.value)}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-primary-foreground px-5 py-2 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
        >
          {saving ? "Saving…" : saveLabel || (editing ? "Save changes" : "Save to Experience")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg border border-border text-muted-foreground hover:text-foreground transition-colors"
        >
          {cancelLabel || "Cancel"}
        </button>
      </div>
    </form>
  );
}
