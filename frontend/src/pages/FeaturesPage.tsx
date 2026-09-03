import { ArrowRight } from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { FEATURES, type FeatureSlug } from "../data/features";

const CARD_SHADOW = "shadow-[0_2px_12px_rgba(26,31,54,0.05)]";

type FeaturesPageProps = {
  signedIn: boolean;
  onOpenFeature: (slug: FeatureSlug) => void;
  onStart: () => void;
};

function StartButton({ signedIn, onStart }: { signedIn: boolean; onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className="w-full sm:w-auto justify-center bg-brand-accent text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-accent/90 active:scale-[0.98] transition-all inline-flex items-center gap-2"
    >
      {signedIn ? "Try analysis" : "Create account"}
      <ArrowRight size={15} />
    </button>
  );
}

export function FeaturesPage({ signedIn, onOpenFeature, onStart }: FeaturesPageProps) {
  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">FEATURES</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          What DaResume does
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          Map a job description to proof on your resume, then close the gaps. The score uses the resume only. It
          never invents experience.
        </p>
        <div className="mt-5">
          <StartButton signedIn={signedIn} onStart={onStart} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 min-w-0">
        {FEATURES.map((f) => (
          <button
            type="button"
            key={f.slug}
            onClick={() => onOpenFeature(f.slug)}
            className={`bg-card rounded-xl border border-border p-6 sm:p-7 text-left min-w-0 flex flex-col group cursor-pointer ${CARD_SHADOW}`}
          >
            <Mono className="label-sm text-muted-foreground mb-6">{f.num}</Mono>
            <Display className="text-xl font-bold block mb-3 text-foreground group-hover:text-primary transition-colors">
              {f.title}
            </Display>
            <p className="text-sm text-muted-foreground leading-relaxed flex-1">{f.blurb}</p>
            <span className="mt-6 inline-flex items-center gap-1.5 self-start rounded-lg border border-primary/25 bg-primary/8 px-3.5 py-2 text-sm font-semibold text-primary transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
              More details
            </span>
          </button>
        ))}
      </div>

      <div className="mt-10">
        <StartButton signedIn={signedIn} onStart={onStart} />
      </div>
    </PageShell>
  );
}
