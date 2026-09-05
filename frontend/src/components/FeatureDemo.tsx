import { useEffect, useRef, useState, type ReactNode } from "react";
import { Brain, CheckCircle2, FolderSearch, ImagePlus } from "lucide-react";
import { AGENT_STAGES, ANALYSIS, SAMPLE_REWRITES } from "../data/sample";
import type { EvidenceStatus } from "../types";
import type { FeatureCopy, WalkSlug } from "../data/features";
import { StrengthBadge } from "./StrengthBadge";
import { DemoChrome } from "./DemoChrome";
import { EvidenceRowItem } from "./EvidenceRowItem";
import { Display, Mono } from "./Typography";

const STEP_MS = 1100;
const STAGE_MS = 360;

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduce;
}

function useCycle(length: number, ms: number, pause: boolean) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (pause || length <= 1) return;
    const id = window.setInterval(() => setIndex((n) => (n + 1) % length), ms);
    return () => window.clearInterval(id);
  }, [length, ms, pause]);
  return pause ? length - 1 : index;
}

function Hot({ on, className = "", children }: { on: boolean; className?: string; children: ReactNode }) {
  return <div className={`${className} rounded-lg ${on ? "feature-hot" : ""}`}>{children}</div>;
}

function AnalysisWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);
  const stage = useCycle(AGENT_STAGES.length, STAGE_MS, pause || step !== 1);

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-stretch min-h-[260px]">
      <Hot on={step === 0} className="h-full">
        <div className="rounded-lg border border-border bg-muted/30 p-4 h-full">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">INPUT</Mono>
          <div className="rounded-md border border-border bg-card px-3 py-2 mb-3 flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-primary/10 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate">resume.pdf</p>
              <Mono className="label-xs text-muted-foreground">Resume · 2 pages</Mono>
            </div>
          </div>
          <div className="rounded-md border border-border bg-card px-3 py-2 h-[88px]">
            <Mono className="label-xs text-muted-foreground tracking-widest block mb-1">JOB DESCRIPTION</Mono>
            <p className="text-xs text-foreground leading-relaxed">
              AI Engineer, LLM Applications. RAG pipelines, LLM evaluation, and production deploys.
            </p>
          </div>
        </div>
      </Hot>

      <Hot on={step >= 1} className="h-full">
        <div className="rounded-lg border border-border bg-card p-4 min-w-0 h-full">
          {step < 2 ? (
            <div>
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 bg-primary/10 rounded-lg flex items-center justify-center shrink-0">
                  <Brain size={14} className="text-primary" />
                </div>
                <Mono className="label-xs text-primary tracking-widest">ANALYSIS IN PROGRESS</Mono>
              </div>
              <div className="space-y-2">
                {AGENT_STAGES.map((label, i) => {
                  const current = step === 0 ? -1 : stage;
                  const done = i < current;
                  const active = i === current;
                  return (
                    <div key={label} className="flex items-center gap-3">
                      <div className="w-5 h-5 flex items-center justify-center shrink-0">
                        {done ? (
                          <CheckCircle2 size={14} style={{ color: "#059669" }} />
                        ) : active ? (
                          <div className="w-3 h-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                        ) : (
                          <div className="w-2 h-2 rounded-full bg-muted-foreground/30" />
                        )}
                      </div>
                      <span className={`text-xs ${active ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col justify-center">
              <Mono className="label-xs text-muted-foreground tracking-widest block mb-2">JOB MATCH</Mono>
              <Display className="text-[2.5rem] font-bold leading-none text-foreground">76%</Display>
              <p className="text-xs text-muted-foreground mt-2 mb-4">Resume only. Nothing invented.</p>
              {ANALYSIS.categories.slice(0, 3).map((row) => (
                <div key={row.label} className="mb-2">
                  <div className="flex justify-between gap-2 mb-1">
                    <span className="label-sm text-foreground">{row.label}</span>
                    <Mono className="label-xs text-muted-foreground">{row.score}%</Mono>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary origin-left feature-bar"
                      style={{ width: `${row.score}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Hot>
    </div>
  );
}

const MAP_EXPAND_MS = 2800;

function demoEvidenceRows() {
  const by = (status: EvidenceStatus) => ANALYSIS.evidence.filter((row) => row.status === status);
  return [...by("gap").slice(0, 1), ...by("partial").slice(0, 1), ...by("match").slice(0, 2)];
}

function EvidenceWalkthrough({ pause }: { pause: boolean }) {
  const rows = demoEvidenceRows();
  const heldRef = useRef(false);
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const auto = useCycle(rows.length, MAP_EXPAND_MS, pause || held);

  return (
    <div className="min-w-0">
      <div className="hidden sm:grid gap-4 px-3 sm:px-5 py-2.5 border-b border-border bg-muted/30 grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_96px_14px]">
        <Mono className="label-xs text-muted-foreground tracking-widest">REQUIREMENT</Mono>
        <Mono className="label-xs text-muted-foreground tracking-widest">RESUME EVIDENCE</Mono>
        <Mono className="label-xs text-muted-foreground tracking-widest">MATCH</Mono>
      </div>
      {rows.map((row, i) => {
        const expanded = held ? open.includes(row.requirement) : i === auto;
        return (
          <EvidenceRowItem
            key={row.requirement}
            row={row}
            expanded={expanded}
            highlight={expanded}
            onToggle={() => {
              const wasHeld = heldRef.current;
              heldRef.current = true;
              setHeld(true);
              setOpen((prev) => {
                if (!wasHeld) return [row.requirement];
                return prev.includes(row.requirement)
                  ? prev.filter((req) => req !== row.requirement)
                  : [...prev, row.requirement];
              });
            }}
          />
        );
      })}
    </div>
  );
}

function EditsWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);
  const item = SAMPLE_REWRITES[0];
  const kept = step === 2;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,280px)] items-start">
      <Hot on={step === 0 || step === 2}>
        <div className="rounded-lg border border-border bg-card p-4">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">THIS VERSION OF THE PAGE</Mono>
          <p className="text-sm text-foreground leading-relaxed mb-2">AI Engineer, B2B software team</p>
          <p className="text-sm leading-relaxed rounded px-1.5 py-1">{kept ? item.after : item.before}</p>
          <p className="text-sm text-muted-foreground/70 mt-2">{SAMPLE_REWRITES[1].before}</p>
        </div>
      </Hot>
      <Hot on={step === 1}>
        <div className="rounded-lg border border-border bg-card p-4">
          <Mono className="label-xs text-primary tracking-widest block mb-2">SUGGESTION 1 OF 2</Mono>
          <p className="text-sm text-foreground leading-relaxed mb-3">{item.after}</p>
          <div className="flex gap-2">
            <span
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                step === 1 ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"
              }`}
            >
              Keep
            </span>
            <span className="px-3 py-1.5 rounded-md text-xs text-muted-foreground border border-border">Pass</span>
          </div>
        </div>
      </Hot>
    </div>
  );
}

function AppliedWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);
  const statuses = ["Saved", "Applied", "Phone screen"] as const;
  const rows = [
    { company: "Example Corp", role: "AI Engineer, LLM Applications", live: true },
    { company: "Sample Labs", role: "ML Engineer, Retrieval", live: false },
    { company: "Demo Systems", role: "Backend Engineer, AI Platform", live: false },
  ];

  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <Hot on={row.live} key={row.live ? `live-${step}` : row.company}>
          <div className="rounded-lg border border-border bg-card px-4 py-3 flex items-center gap-3 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground truncate">{row.company}</p>
              <p className="text-xs text-muted-foreground truncate">{row.role}</p>
            </div>
            <Mono
              className={`label-xs tracking-widest px-2 py-1 rounded shrink-0 ${
                row.live ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              }`}
            >
              {row.live ? statuses[step] : "Applied"}
            </Mono>
          </div>
        </Hot>
      ))}
    </div>
  );
}

function FakeScreenshot() {
  return (
    <div className="h-24 w-32 p-2 rounded-md border border-border bg-[#f6f4ef] text-left overflow-hidden shrink-0">
      <p className="font-semibold text-foreground leading-tight text-[9px]">Example Corp</p>
      <p className="text-muted-foreground text-[8px] mt-0.5">AI Engineer · 2025 to Present</p>
      <p className="text-foreground/80 leading-snug mt-1 text-[8px] line-clamp-3">
        Shipped the retrieval layer behind the support assistant.
      </p>
    </div>
  );
}

function ExperienceWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);
  const existing = [
    { title: "B2B software team", role: "AI Engineer", dates: "2022 to 2025" },
    { title: "Analytics team", role: "Backend Engineer", dates: "2020 to 2022" },
  ];
  const entry = {
    company: "Example Corp",
    title: "AI Engineer",
    period: "2025 to Present",
    highlight: "Shipped the retrieval layer behind the support assistant.",
  };

  return (
    <div className="space-y-2">
      {step === 2 && (
        <Hot on>
          <div className="rounded-lg border border-border bg-card px-4 py-3">
            <p className="text-sm font-medium text-foreground">{entry.company}</p>
            <p className="text-xs text-muted-foreground">
              {entry.title} · {entry.period}
            </p>
            <p className="text-xs text-foreground mt-1.5">{entry.highlight}</p>
          </div>
        </Hot>
      )}
      {existing.map((card) => (
        <div key={card.title} className="rounded-lg border border-border bg-card px-4 py-3">
          <p className="text-sm font-medium text-foreground">{card.title}</p>
          <p className="text-xs text-muted-foreground">
            {card.role} · {card.dates}
          </p>
        </div>
      ))}
      {step === 0 && (
        <Hot on>
          <div className="rounded-lg border-2 border-dashed border-primary/40 bg-card px-4 py-6 text-center">
            <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-2">
              <ImagePlus size={16} className="text-primary" />
            </div>
            <p className="text-sm text-foreground font-medium">Paste or drop a screenshot</p>
            <Mono className="label-sm text-muted-foreground block mt-1">or click to browse images</Mono>
          </div>
        </Hot>
      )}
      {step === 1 && (
        <Hot on>
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-3">
              <FakeScreenshot />
              <div className="min-w-0">
                <Mono className="label-xs text-primary tracking-widest block mb-1">READ FROM YOUR SCREENSHOT</Mono>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Nothing is saved yet. Check the draft, then file it.
                </p>
              </div>
            </div>
            <div className="h-9 bg-muted/40 border border-border rounded-lg px-3 flex items-center text-sm">
              {entry.company}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-9 bg-muted/40 border border-border rounded-lg px-3 flex items-center text-sm">
                {entry.title}
              </div>
              <div className="h-9 bg-muted/40 border border-border rounded-lg px-3 flex items-center text-sm">
                {entry.period}
              </div>
            </div>
            <div className="h-14 bg-muted/40 border border-border rounded-lg px-3 py-2 text-sm leading-relaxed">
              {entry.highlight}
            </div>
            <span className="inline-flex bg-primary text-primary-foreground px-4 py-1.5 rounded-lg text-xs font-semibold">
              Save to Experience
            </span>
          </div>
        </Hot>
      )}
    </div>
  );
}

function InterviewWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5 min-h-[240px]">
      <Mono className="label-xs text-primary tracking-widest block mb-2">TECHNICAL · 1 OF 8</Mono>
      <p className="text-sm font-medium text-foreground leading-relaxed mb-4">
        Walk through how you would evaluate a RAG pipeline before it ships.
      </p>
      <Hot on={step === 0 || step === 1} className="mb-3">
        {step === 0 ? (
          <p className="text-sm text-muted-foreground italic px-2 py-2">Your answer appears here as you type.</p>
        ) : (
          <p className="text-sm text-foreground leading-relaxed px-2 py-2">
            I would start with retrieval quality on a labeled set, then measure groundedness of the final answer,
            then a production shadow run.
          </p>
        )}
      </Hot>
      {step === 2 && (
        <Hot on>
          <div className="rounded-md px-3 py-3">
            <div className="flex items-baseline gap-2 mb-2">
              <Display className="text-2xl font-bold text-foreground">8</Display>
              <span className="text-sm text-muted-foreground">/ 10</span>
            </div>
            <p className="text-xs text-foreground">
              <span className="font-medium">What worked:</span> You named retrieval, groundedness, and a shadow run.
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              What to fix: say how you would catch a silent retrieval regression.
            </p>
          </div>
        </Hot>
      )}
    </div>
  );
}

function AgentWalkthrough({ pause }: { pause: boolean }) {
  const step = useCycle(3, STEP_MS, pause);

  return (
    <div className="space-y-3">
      <Hot on={step === 0}>
        <div className="rounded-lg border border-border bg-card px-3 py-2.5 flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-foreground">Docker / Containers</span>
          <span className="text-sm text-muted-foreground/50 italic">Not found on this resume</span>
          <span className="ml-auto">
            <StrengthBadge strength="missing" />
          </span>
        </div>
      </Hot>
      <Hot on={step === 1}>
        <div className="rounded-lg border border-border bg-card p-4 text-center">
          <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-2">
            <FolderSearch size={16} className="text-primary" />
          </div>
          <p className="text-sm text-foreground font-medium">Scan Experience for hidden matches</p>
          <span
            className={`inline-flex mt-3 px-4 py-1.5 rounded-lg text-xs font-semibold ${
              step === 1 ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"
            }`}
          >
            Scan my workspace
          </span>
        </div>
      </Hot>
      {step === 2 && (
        <Hot on>
          <div className="rounded-lg border border-border bg-card p-4">
            <Mono className="label-xs text-primary tracking-widest block mb-1.5">
              CLOSEST IN EXPERIENCE · PROJECT
            </Mono>
            <p className="text-sm font-medium text-foreground">Support Assistant</p>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              Experience already has the assistant and its corpus. The resume never named the cases you
              judged it on.
            </p>
          </div>
        </Hot>
      )}
    </div>
  );
}

const WALKS: Record<WalkSlug, (props: { pause: boolean }) => ReactNode> = {
  "resume-analysis": (p) => <AnalysisWalkthrough {...p} />,
  "evidence-map": (p) => <EvidenceWalkthrough {...p} />,
  "evidence-agent": (p) => <AgentWalkthrough {...p} />,
  "resume-edits": (p) => <EditsWalkthrough {...p} />,
  applied: (p) => <AppliedWalkthrough {...p} />,
  experience: (p) => <ExperienceWalkthrough {...p} />,
  interview: (p) => <InterviewWalkthrough {...p} />,
};

export function FeatureDemo({
  feature,
  walkSlug,
}: {
  feature: FeatureCopy;
  walkSlug?: WalkSlug;
}) {
  const pause = usePrefersReducedMotion();
  const slug = walkSlug ?? (feature.slug as WalkSlug);
  const fallbackSrc = `/features/${slug}.gif`;
  const [gifSrc, setGifSrc] = useState<string | null>(feature.gif ?? null);
  const [gifFailed, setGifFailed] = useState(false);

  useEffect(() => {
    if (feature.gif) {
      setGifSrc(feature.gif);
      setGifFailed(false);
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      setGifSrc(fallbackSrc);
      setGifFailed(false);
    };
    probe.onerror = () => {
      setGifSrc(null);
    };
    probe.src = fallbackSrc;
  }, [feature.gif, fallbackSrc]);

  const showGif = Boolean(gifSrc) && !gifFailed;
  const walk = WALKS[slug];

  if (showGif && gifSrc) {
    return (
      <DemoChrome eyebrow={feature.title} padded={false}>
        <img
          src={gifSrc}
          alt={`${feature.title} walkthrough`}
          className="w-full h-auto block"
          onError={() => setGifFailed(true)}
        />
      </DemoChrome>
    );
  }

  if (!walk) return null;

  return (
    <DemoChrome eyebrow={feature.title} padded={slug !== "evidence-map"} interactive={slug === "evidence-map"}>
      {walk({ pause })}
    </DemoChrome>
  );
}
