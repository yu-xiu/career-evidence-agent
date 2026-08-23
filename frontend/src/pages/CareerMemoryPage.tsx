import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import {
  createMemory,
  deleteMemory,
  listMemory,
  meta,
  metaList,
  type MemoryEntry,
  type MemoryKind,
} from "../lib/memory";
import type { MemorySection } from "../types";

const SECTIONS: MemorySection[] = ["projects", "experience", "skills", "evidence"];
const KIND_OF: Record<MemorySection, MemoryKind> = {
  projects: "project",
  experience: "experience",
  skills: "skill",
  evidence: "evidence",
};
const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

export function CareerMemoryPage() {
  const [section, setSection] = useState<MemorySection>("projects");
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    void refresh();
  }, []);

  async function refresh() {
    setLoading(true);
    try {
      setEntries(await listMemory());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Career Memory.");
    } finally {
      setLoading(false);
    }
  }

  const visible = useMemo(
    () => entries.filter((e) => e.kind === KIND_OF[section]),
    [entries, section],
  );

  async function remove(id: string) {
    setEntries((current) => current.filter((e) => e.id !== id));
    await deleteMemory(id).catch(() => void refresh());
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">CAREER MEMORY</Mono>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 min-w-0">
          <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground break-words">
            Your evidence store
          </Display>
          <Mono className="text-[11px] text-muted-foreground hidden md:block">
            {entries.length} entries · embedded for retrieval
          </Mono>
        </div>
      </div>

      <div className="flex gap-1 mb-8 bg-muted p-1 rounded-lg w-fit max-w-full overflow-x-auto">
        {SECTIONS.map((s) => (
          <button
            type="button"
            key={s}
            onClick={() => {
              setSection(s);
              setAdding(false);
            }}
            className={`px-4 sm:px-5 py-2 text-sm rounded-md capitalize transition-all whitespace-nowrap ${
              section === s
                ? "bg-card text-foreground font-medium shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-destructive mb-6">{error}</p>}
      {loading && <Mono className="text-[11px] text-muted-foreground">Loading…</Mono>}

      {!loading && visible.length === 0 && (
        <div className="bg-card rounded-xl border border-dashed border-border p-10 text-center" style={{ boxShadow: CARD_SHADOW }}>
          <p className="text-sm text-foreground font-medium mb-1">Nothing here yet</p>
          <p className="text-sm text-muted-foreground">
            {section === "evidence"
              ? "Evidence appears here when you answer follow-up questions after an analysis."
              : `Add your first ${section === "projects" ? "project" : section === "experience" ? "role" : "skill group"} so the agent has something to search.`}
          </p>
        </div>
      )}

      {section === "projects" && visible.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {visible.map((p) => (
            <div
              key={p.id}
              className="bg-card rounded-xl border border-border p-6 flex flex-col"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="flex items-center justify-between mb-4">
                <Mono className="text-[11px] text-muted-foreground">{meta(p, "year")}</Mono>
                <div className="flex items-center gap-2">
                  {meta(p, "role") && (
                    <span
                      className="text-[10px] bg-[#4361ee]/8 border border-[#4361ee]/20 px-2 py-0.5 rounded-full"
                      style={{ fontFamily: "var(--font-mono)", color: "#4361ee" }}
                    >
                      {meta(p, "role")}
                    </span>
                  )}
                  <DeleteButton onClick={() => void remove(p.id)} />
                </div>
              </div>
              <Display className="text-xl font-bold block mb-2 text-foreground">{p.title}</Display>
              <p className="text-sm text-muted-foreground leading-relaxed flex-1 mb-5">{p.body}</p>
              {meta(p, "impact") && (
                <div className="bg-muted/60 rounded-lg px-4 py-3">
                  <Mono className="text-[10px] block mb-1" style={{ color: "#059669" }}>
                    IMPACT
                  </Mono>
                  <p className="text-sm font-semibold text-foreground">{meta(p, "impact")}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 mt-4">
                {metaList(p, "tags").map((t) => (
                  <span
                    key={t}
                    className="text-[11px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {section === "experience" && visible.length > 0 && (
        <div className="space-y-4">
          {visible.map((e) => (
            <div
              key={e.id}
              className="bg-card rounded-xl border border-border p-4 sm:p-6 grid gap-4 sm:gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] min-w-0"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <Display className="text-xl font-bold block text-foreground">{e.title}</Display>
                  <DeleteButton onClick={() => void remove(e.id)} />
                </div>
                <p className="text-sm text-muted-foreground mt-1">{meta(e, "role")}</p>
                <Mono className="text-[11px] text-muted-foreground/60 block mt-2">{meta(e, "period")}</Mono>
              </div>
              <ul className="space-y-2.5 pt-1">
                {e.body.split("\n").filter(Boolean).map((h) => (
                  <li key={h} className="flex items-start gap-2.5 text-sm">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-primary/50 shrink-0" />
                    <span className="leading-relaxed">{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {section === "skills" && visible.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visible.map((group) => (
            <div
              key={group.id}
              className="bg-card rounded-xl border border-border p-6"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="flex items-center justify-between mb-5">
                <Mono className="text-[10px] text-primary tracking-widest block">
                  {group.title.toUpperCase()}
                </Mono>
                <DeleteButton onClick={() => void remove(group.id)} />
              </div>
              <div className="flex flex-wrap gap-2">
                {group.body
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((s) => (
                    <span
                      key={s}
                      className="text-sm border border-border bg-muted/40 px-3 py-1.5 rounded-lg text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary transition-colors cursor-default"
                    >
                      {s}
                    </span>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {section === "evidence" && visible.length > 0 && (
        <div className="space-y-4">
          {visible.map((e) => (
            <div
              key={e.id}
              className="bg-card rounded-xl border border-border p-5 sm:p-6"
              style={{ boxShadow: CARD_SHADOW }}
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <Display className="text-base font-bold text-foreground">{e.title}</Display>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full"
                    style={{
                      fontFamily: "var(--font-mono)",
                      color: "#059669",
                      backgroundColor: "rgba(5,150,105,0.08)",
                    }}
                  >
                    VERIFIED BY YOU
                  </span>
                  <DeleteButton onClick={() => void remove(e.id)} />
                </div>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">{e.body}</p>
            </div>
          ))}
        </div>
      )}

      {section !== "evidence" && (
        <div className="mt-8">
          {adding ? (
            <AddEntryForm
              section={section}
              onCancel={() => setAdding(false)}
              onCreated={(entry) => {
                setEntries((current) => [entry, ...current]);
                setAdding(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex items-center gap-2 border border-dashed border-border bg-card hover:border-primary/40 hover:bg-primary/5 hover:text-primary px-5 py-2.5 rounded-lg text-sm text-muted-foreground transition-colors"
            >
              <Plus size={14} />
              Add {section === "projects" ? "project" : section === "experience" ? "role" : "skill group"}
            </button>
          )}
        </div>
      )}
    </PageShell>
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

function AddEntryForm({
  section,
  onCancel,
  onCreated,
}: {
  section: MemorySection;
  onCancel: () => void;
  onCreated: (entry: MemoryEntry) => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labels = {
    projects: { title: "Project name", primary: "Your role", secondary: "Year", body: "What you built and why it mattered" },
    experience: { title: "Company", primary: "Job title", secondary: "Period, e.g. 2021 to Present", body: "One highlight per line" },
    skills: { title: "Group name, e.g. Data", primary: "", secondary: "", body: "Comma separated skills" },
    evidence: { title: "", primary: "", secondary: "", body: "" },
  }[section];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const metadata =
        section === "projects"
          ? { role: primary, year: secondary }
          : section === "experience"
            ? { role: primary, period: secondary }
            : {};
      onCreated(await createMemory({ kind: KIND_OF[section], title, body, metadata }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that entry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="bg-card rounded-xl border border-border p-5 sm:p-6 space-y-3 max-w-xl"
      style={{ boxShadow: CARD_SHADOW }}
    >
      <input
        className={INPUT_CLASS}
        placeholder={labels.title}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />
      {labels.primary && (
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
      )}
      <textarea
        className="w-full h-28 bg-muted/40 border border-border rounded-lg p-3 text-sm text-foreground placeholder:text-muted-foreground/40 resize-none focus:outline-none focus:border-primary/40 focus:bg-card leading-relaxed transition-colors"
        placeholder={labels.body}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving}
          className="bg-primary text-primary-foreground px-5 py-2 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save to memory"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg border border-border text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
