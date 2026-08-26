import { ArrowRight, ChevronLeft } from "lucide-react";
import { FeatureDemo } from "../components/FeatureDemo";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { getFeature, type FeatureCopy, type FeaturePart } from "../data/features";

type Props = {
  slug: string;
  signedIn: boolean;
  onBack: () => void;
  onTry: () => void;
};

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

function Captions({ captions }: { captions: string[] }) {
  if (captions.length === 0) return null;
  return (
    <ol className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
      {captions.map((line, i) => (
        <li
          key={line}
          className="bg-card rounded-xl border border-border p-4 min-w-0"
          style={{ boxShadow: CARD_SHADOW }}
        >
          <Mono className="text-[10px] text-primary tracking-widest block mb-2">
            {String(i + 1).padStart(2, "0")}
          </Mono>
          <p className="text-sm text-foreground leading-relaxed">{line}</p>
        </li>
      ))}
    </ol>
  );
}

function PartBlock({ part }: { part: FeaturePart }) {
  return (
    <section className="min-w-0">
      <Mono className="text-[10px] text-primary tracking-widest block mb-2">{part.eyebrow}</Mono>
      <Display className="text-[clamp(1.35rem,3vw,1.75rem)] font-bold block text-foreground">
        {part.title}
      </Display>
      <p className="text-sm text-muted-foreground mt-2 mb-5 max-w-2xl">{part.blurb}</p>
      <FeatureDemo
        feature={{
          slug: "evidence",
          num: "",
          title: part.title,
          blurb: part.blurb,
          body: part.body,
          captions: part.captions,
          tryLabel: "",
          tryPage: "analysis",
        }}
        walkSlug={part.demo}
      />
      <Captions captions={part.captions} />
      <p className="text-sm text-muted-foreground leading-relaxed mt-6 max-w-2xl">{part.body}</p>
    </section>
  );
}

function SingleBlock({ feature }: { feature: FeatureCopy }) {
  return (
    <>
      <FeatureDemo feature={feature} />
      <Captions captions={feature.captions} />
      {feature.body ? (
        <p className="text-sm text-muted-foreground leading-relaxed mt-8 max-w-2xl">{feature.body}</p>
      ) : null}
    </>
  );
}

export function FeatureDetailPage({ slug, signedIn, onBack, onTry }: Props) {
  const feature = getFeature(slug);

  if (!feature) {
    return (
      <PageShell>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-8"
        >
          <ChevronLeft size={16} />
          Features
        </button>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          This feature is not on the list
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          That link does not match a DaResume feature. Head back to the features page and pick a card.
        </p>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-8"
      >
        <ChevronLeft size={16} />
        Features
      </button>

      <div className="mb-8 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">
          FEATURE {feature.num}
        </Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          {feature.title}
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">{feature.blurb}</p>
      </div>

      {feature.parts && feature.parts.length > 0 ? (
        <div className="space-y-14 min-w-0">
          {feature.parts.map((part) => (
            <PartBlock key={part.demo} part={part} />
          ))}
        </div>
      ) : (
        <SingleBlock feature={feature} />
      )}

      <button
        type="button"
        onClick={onTry}
        className="mt-10 w-full sm:w-auto justify-center bg-brand-accent text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-accent/90 active:scale-[0.98] transition-all inline-flex items-center gap-2"
      >
        {signedIn ? feature.tryLabel : "Sign up to try this"}
        <ArrowRight size={15} />
      </button>
    </PageShell>
  );
}
