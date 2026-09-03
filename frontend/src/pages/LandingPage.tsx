import { ArrowRight } from "lucide-react";
import { AnalysisResultsView } from "../components/AnalysisResultsView";
import { EvidencePreview } from "../components/EvidencePreview";
import { Mono } from "../components/Typography";
import { ANALYSIS } from "../data/sample";
import type { Page } from "../types";

const SHOWCASE_ID = "showcase";

const SAMPLE_LINK =
  "text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4 decoration-border";

/** The three rules the product will not break, in the order someone doubts them. */
const CLAIMS = [
  {
    title: "Resume only.",
    body: "The score reads the document the employer will read. Nothing else moves it.",
  },
  {
    title: "No invented work.",
    body: "Rewrites only sharpen lines you already wrote. No new employers, tools, or numbers.",
  },
  {
    title: "Your own history.",
    body: "When the resume misses a requirement, the agent searches everything else you have done.",
  },
];

export function LandingPage({
  setPage,
  onStartAnalysis,
}: {
  setPage: (p: Page) => void;
  onStartAnalysis: () => void;
}) {
  const showSample = () => {
    document.getElementById(SHOWCASE_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex-1 w-full min-w-0 pt-[var(--nav-offset)]">
      <section className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 pt-10 sm:pt-16 pb-14">
        {/* One measure for the whole hero. The headline needs room for two unbroken sentences,
            and the evidence table truncates its cells under about 600px, so they stack instead
            of splitting the row between them. */}
        <div className="max-w-4xl mx-auto min-w-0 text-center">
          <div className="inline-flex items-center gap-2 bg-primary/8 border border-primary/15 px-3 py-1.5 rounded-full mb-5 sm:mb-6">
            <Mono className="label-xs text-primary tracking-widest">PROOF, NOT KEYWORDS</Mono>
          </div>

          <h1
            className="text-[clamp(1.8rem,4vw,3rem)] font-bold leading-[1.16] tracking-tight text-balance text-foreground"
            style={{ fontFamily: "var(--font-display)" }}
          >
            <span className="block">
              Build a <span className="hero-stronger">role-matched</span> resume.
            </span>
            <span className="block">
              Become a{" "}
              <span className="hero-stronger" style={{ animationDelay: "0.6s" }}>
                stronger
              </span>{" "}
              candidate.
            </span>
          </h1>

          <p className="text-base sm:text-lg text-muted-foreground leading-relaxed mt-5 sm:mt-6 max-w-xl mx-auto">
            Paste a job description. DaResume matches every requirement to the line of your resume
            that proves it, or marks it as a gap. It never writes experience you do not have.
          </p>

          <div className="mt-7 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={onStartAnalysis}
              className="w-full sm:w-auto justify-center bg-primary text-primary-foreground px-7 py-3.5 rounded-xl text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all flex items-center gap-2"
              style={{ boxShadow: "0 2px 12px rgba(79,110,158,0.30)" }}
            >
              Score my resume, free <ArrowRight size={15} />
            </button>
            <button type="button" onClick={showSample} className={SAMPLE_LINK}>
              See a sample analysis
            </button>
          </div>

          <Mono className="label-sm text-muted-foreground block mt-4">
            No credit card. 2 analyses free every month.
          </Mono>
        </div>

        <figure className="min-w-0 w-full mt-10 sm:mt-12">
          <figcaption className="flex flex-wrap items-center justify-between gap-2 mb-3 min-w-0">
            <Mono className="label-xs text-muted-foreground tracking-widest">SAMPLE EVIDENCE MAP</Mono>
            <Mono className="hidden sm:block label-xs text-muted-foreground">
              sample resume + JD
            </Mono>
          </figcaption>
          <EvidencePreview />
        </figure>
      </section>

      <section className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 border-t border-border py-8 sm:py-10">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 min-w-0">
          {CLAIMS.map((claim) => (
            <div key={claim.title} className="min-w-0">
              <p className="text-sm text-foreground leading-relaxed">
                <span className="font-semibold">{claim.title}</span>{" "}
                <span className="text-muted-foreground">{claim.body}</span>
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        id={SHOWCASE_ID}
        className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 border-t border-border pt-10 sm:pt-14 pb-14 sm:pb-20 scroll-mt-[var(--nav-offset)]"
      >
        <div className="mb-8 min-w-0">
          <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">SHOWCASE</Mono>
          <h2
            className="text-[clamp(1.5rem,3.5vw,2rem)] font-bold text-foreground tracking-tight"
            style={{ fontFamily: "var(--font-display)" }}
          >
            What an analysis looks like
          </h2>
          <p className="text-sm text-muted-foreground mt-2 max-w-xl">
            A match score you can defend, the resume line behind every requirement, sharper wording
            for the lines you already have, and the gaps ranked by what they cost you. Sample data
            below.
          </p>
        </div>
        <div className="min-w-0">
          <AnalysisResultsView data={ANALYSIS} showcase setPage={setPage} />
        </div>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={onStartAnalysis}
            className="w-full sm:w-auto bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all"
            style={{ boxShadow: "0 2px 12px rgba(79,110,158,0.25)" }}
          >
            Run your own analysis
          </button>
        </div>
      </section>
    </div>
  );
}
