import { ArrowRight, ChevronRight } from "lucide-react";
import { AnalysisResultsView } from "../components/AnalysisResultsView";
import { EvidencePreview } from "../components/EvidencePreview";
import { Mono } from "../components/Typography";
import { ANALYSIS } from "../data/sample";
import type { Page } from "../types";

const MODULES: { id: Page; num: string; label: string; desc: string }[] = [
  {
    id: "features",
    num: "01",
    label: "FEATURES",
    desc: "See how DaResume maps evidence, closes gaps, and prepares you for interviews, in one product surface.",
  },
  {
    id: "analysis",
    num: "02",
    label: "RUN ANALYSIS",
    desc: "Upload your resume and paste a job description. The agent scores your resume against every requirement, one by one.",
  },
  {
    id: "interview",
    num: "03",
    label: "MOCK INTERVIEW",
    desc: "Practice with questions derived from the job description. Real-time follow-ups and structured feedback.",
  },
  {
    id: "memory",
    num: "04",
    label: "MY WORK",
    desc: "Your projects and experience indexed and searchable, so the agent can find what closes a gap.",
  },
];

export function LandingPage({ setPage }: { setPage: (p: Page) => void }) {
  return (
    <div className="min-h-dvh w-full min-w-0 pt-[56px]">
      <section className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 pt-10 sm:pt-16 pb-14">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,46%)_minmax(0,54%)] gap-10 xl:gap-16 items-start min-w-0">
          <div className="xl:pt-3 min-w-0">
            <div className="inline-flex items-center gap-2 bg-primary/8 border border-primary/15 px-3 py-1.5 rounded-full mb-8">
              {/* <span className="w-1.5 h-1.5 rounded-full bg-primary" /> */}
              <Mono className="text-[10px] text-primary tracking-widest">CAREER INTELLIGENCE</Mono>
            </div>

            <h1
              className="text-[clamp(2rem,6vw,3.5rem)] font-bold leading-[1.0] tracking-tight mb-6 break-words"
              style={{ fontFamily: "var(--font-display)" }}
            >
              <span className="text-foreground">Map your evidence.</span>
              <br />
              <span style={{ color: "#4361ee" }}>Close your gaps.</span>
            </h1>

            <p className="text-base text-muted-foreground leading-relaxed mb-8 max-w-sm">
              Upload your resume and job description. DaResume maps every requirement to what you can prove, surfaces
              what&apos;s missing, and trains you under real interview conditions.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setPage("analysis")}
                className="bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all flex items-center gap-2"
                style={{ boxShadow: "0 2px 12px rgba(79,110,158,0.30)" }}
              >
                Analyze a role <ArrowRight size={15} />
              </button>
              <button
                type="button"
                onClick={() => setPage("features")}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4 decoration-border"
              >
                Explore features
              </button>
              <button
                type="button"
                onClick={() => setPage("pricing")}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4 decoration-border"
              >
                See pricing
              </button>
            </div>

            <div className="mt-10 pt-8 border-t border-border flex flex-wrap items-center gap-6 sm:gap-8">
              {[
                { value: "5 modules", label: "fully interactive" },
                { value: "Free", label: "to try right now" },
                { value: "No account", label: "needed to start" },
              ].map((s) => (
                <div key={s.value}>
                  <div className="text-sm font-semibold text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                    {s.value}
                  </div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 w-full">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 min-w-0">
              <Mono className="text-[10px] text-muted-foreground tracking-widest">LIVE EVIDENCE MAP</Mono>
              <Mono className="text-[10px] text-muted-foreground">auto-generated · your resume + JD</Mono>
            </div>
            <EvidencePreview />
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 border-t border-border">
        <div className="py-3">
          <Mono className="text-[10px] text-muted-foreground tracking-widest">WHAT YOU GET</Mono>
        </div>
        <div className="divide-y divide-border">
          {MODULES.map((m) => (
            <button
              type="button"
              key={m.id + m.num}
              onClick={() => setPage(m.id)}
              className="w-full min-w-0 flex items-center gap-4 sm:gap-8 py-5 text-left group hover:bg-card transition-colors sm:-mx-2 sm:px-2 rounded-lg"
            >
              <Mono className="text-[11px] text-muted-foreground/50 w-5 shrink-0 tabular-nums">{m.num}</Mono>
              <div className="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-1 md:gap-6 items-baseline">
                <Mono className="text-[10px] text-primary tracking-widest">{m.label}</Mono>
                <p className="text-sm text-muted-foreground group-hover:text-foreground transition-colors leading-relaxed break-words">
                  {m.desc}
                </p>
              </div>
              <ChevronRight
                size={14}
                className="text-muted-foreground/30 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0"
              />
            </button>
          ))}
        </div>
      </section>

      <section className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 border-t border-border pt-14 pb-20">
        <div className="mb-8 min-w-0">
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">SHOWCASE</Mono>
          <h2
            className="text-[clamp(1.5rem,3.5vw,2rem)] font-bold text-foreground tracking-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            What an analysis looks like
          </h2>
          <p className="text-sm text-muted-foreground mt-2 max-w-xl">
            A walkthrough of the result layout (job match, evidence map, skill gaps, and the
            evidence agent), filled with sample data.
          </p>
        </div>
        <div className="min-w-0">
          <AnalysisResultsView data={ANALYSIS} showcase setPage={setPage} />
        </div>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setPage("analysis")}
            className="bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all"
            style={{ boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }}
          >
            Run your own analysis
          </button>
        </div>
      </section>
    </div>
  );
}
