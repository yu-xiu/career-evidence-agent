import { BookOpen, Brain, FolderSearch, Mic, PenLine, Target } from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { FEATURES, type FeatureSlug } from "../data/features";

const ICONS: Record<FeatureSlug, typeof Brain> = {
  "resume-analysis": Brain,
  evidence: Target,
  "resume-edits": PenLine,
  applied: FolderSearch,
  experience: BookOpen,
  interview: Mic,
};

const CARD_SHADOW =
  "shadow-[0_2px_12px_rgba(26,31,54,0.05)] hover:shadow-[0_14px_32px_rgba(26,31,54,0.12)]";

export function FeaturesPage({ onOpenFeature }: { onOpenFeature: (slug: FeatureSlug) => void }) {
  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">FEATURES</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          What DaResume does
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          Map a job description to proof on your resume, then close the gaps. The score uses the resume only. It
          never invents experience.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 min-w-0">
        {FEATURES.map((f) => {
          const Icon = ICONS[f.slug];
          return (
            <button
              type="button"
              key={f.slug}
              onClick={() => onOpenFeature(f.slug)}
              className={`bg-card rounded-xl border border-border p-6 sm:p-7 text-left min-w-0 flex flex-col group cursor-pointer ${CARD_SHADOW} hover:border-primary/25 hover:-translate-y-1.5 transition-[transform,box-shadow,border-color] duration-200 ease-out motion-reduce:transition-colors motion-reduce:hover:translate-y-0 motion-reduce:hover:shadow-[0_2px_12px_rgba(26,31,54,0.05)]`}
            >
              <div className="flex items-center justify-between mb-6">
                <Mono className="text-[11px] text-muted-foreground">{f.num}</Mono>
                <div className="w-8 h-8 bg-primary/10 rounded-lg flex items-center justify-center">
                  <Icon size={15} className="text-primary" />
                </div>
              </div>
              <Display className="text-xl font-bold block mb-3 text-foreground group-hover:text-primary transition-colors">
                {f.title}
              </Display>
              <p className="text-sm text-muted-foreground leading-relaxed flex-1">{f.blurb}</p>
              <Mono className="text-[10px] text-primary tracking-widest mt-6 opacity-0 group-hover:opacity-100 transition-opacity">
                OPEN →
              </Mono>
            </button>
          );
        })}
      </div>
    </PageShell>
  );
}
