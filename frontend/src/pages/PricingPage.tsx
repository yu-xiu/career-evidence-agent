import { Check } from "lucide-react";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { actionName, dollars, ON_DEMAND_KINDS, PLANS, type PaidPlanId } from "../lib/billing";
import type { PlanId } from "../types";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";
const INDIGO = "#4361ee";

/**
 * Read off the catalog rather than typed out here. These numbers are what the API refuses
 * on, and a hand written "1 resume rewrite" next to a cap of 2 is a promise that drifts
 * the moment either side changes.
 */
function itemsFor(planId: PlanId): string[] {
  const { limits } = PLANS[planId];
  const rows = [
    `${limits.analysis} analyses / month`,
    "Reopen saved runs free",
    // Free on every plan and never metered, so it sits with the other unlimited rows rather
    // than in the loop below. Worded as the document on the page, because Keep and Pass live
    // in browser state and the file is this version of it, not a final resume.
    "Save the resume as PDF or .txt",
    "Unlimited Experience",
    "Unlimited Applied",
  ];
  for (const kind of ON_DEMAND_KINDS) {
    const cap = limits[kind];
    const label = actionName(kind, cap ?? 0);
    // A count leads the capped row, so the label starts the sentence only when included.
    rows.push(cap === null ? `${label[0].toUpperCase()}${label.slice(1)} included` : `${cap} ${label}`);
  }
  return rows;
}

/** Same rows on every card so Free vs Pro lines up for a quick scan. */
const FREE_ITEMS = itemsFor("free");
const MONTHLY_ITEMS = itemsFor("beta_monthly");
const QUARTERLY_ITEMS = itemsFor("beta_quarterly");

type CardProps = {
  eyebrow: string;
  title: string;
  price: string;
  period: string;
  aside?: string;
  items: string[];
  cta: string;
  badge?: string;
  featured?: boolean;
  busy?: boolean;
  onCta: () => void;
};

function PlanCard({
  eyebrow,
  title,
  price,
  period,
  aside,
  items,
  cta,
  badge,
  featured,
  busy,
  onCta,
}: CardProps) {
  return (
    <div
      className={`bg-card rounded-xl border p-6 sm:p-7 min-w-0 flex flex-col ${
        featured ? "border-primary/40" : "border-border"
      }`}
      style={{ boxShadow: featured ? "0 2px 16px rgba(79,110,158,0.14)" : CARD_SHADOW }}
    >
      <div className="flex items-center justify-between gap-3 mb-5 min-h-[22px]">
        <Mono className={`label-xs tracking-widest ${featured ? "text-primary" : "text-muted-foreground"}`}>
          {eyebrow}
        </Mono>
        {badge && (
          <Mono className="label-xs tracking-widest text-white px-2 py-1 rounded" style={{ background: INDIGO }}>
            {badge}
          </Mono>
        )}
      </div>
      <Display className="text-xl font-bold block text-foreground mb-4">{title}</Display>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 mb-2">
        <Display className="text-[2rem] font-bold leading-none text-foreground">{price}</Display>
        <span className="text-sm text-muted-foreground">{period}</span>
      </div>
      {/* The cards only sit in a row at lg, so the height reservations that keep the three
          columns aligned would just be dead space on a stacked phone layout. */}
      <p
        className={`text-xs text-muted-foreground mb-6 lg:min-h-[2.5rem] ${
          aside ? "" : "hidden lg:block"
        }`}
      >
        {aside ?? "\u00a0"}
      </p>
      <ul className="flex-1 mb-8">
        {items.map((item) => (
          <li
            key={item}
            className="flex gap-2.5 text-sm text-foreground leading-snug lg:min-h-[2rem] items-start py-1"
          >
            <Check size={15} className="text-strong shrink-0 mt-0.5" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={onCta}
        className={`w-full py-2.5 rounded-lg text-sm font-semibold transition-all disabled:opacity-60 ${
          featured
            ? "bg-primary text-primary-foreground hover:bg-primary/90"
            : "border border-border text-foreground hover:bg-muted"
        }`}
        style={featured ? { boxShadow: "0 2px 12px rgba(79,110,158,0.30)" } : undefined}
      >
        {busy ? "Opening checkout…" : cta}
      </button>
    </div>
  );
}

type PricingPageProps = {
  signedIn: boolean;
  busyPlan: PaidPlanId | null;
  error: string | null;
  onSelectPlan: (planId: PlanId) => void;
};

export function PricingPage({ signedIn, busyPlan, error, onSelectPlan }: PricingPageProps) {
  const monthly = PLANS.beta_monthly;
  const quarterly = PLANS.beta_quarterly;

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="label-xs text-muted-foreground tracking-widest block mb-3">PRICING</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          Pay for a new run, not a guess
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          Start free, then upgrade for more targeted job analyses, stronger evidence, resume guidance,
          and interview prep.
        </p>
        {/* A price promise has to be readable before the cards, because it is the reason to
            subscribe now rather than wait. */}
        <p className="mt-5 text-sm text-foreground bg-primary/8 border border-primary/20 rounded-lg px-4 py-3 max-w-xl">
          <span className="font-semibold">Founding beta price.</span> The first 50 subscribers keep
          the price they sign up at for as long as their subscription stays active. If the list price
          goes up later, it does not apply to them.
        </p>
      </div>

      {error && (
        <p className="mb-6 text-sm text-destructive bg-destructive/8 border border-destructive/15 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch min-w-0">
        <PlanCard
          eyebrow={PLANS.free.eyebrow}
          title={PLANS.free.name}
          price={dollars(0)}
          period="/ month"
          items={FREE_ITEMS}
          cta={signedIn ? "Go to analysis" : "Start free"}
          onCta={() => onSelectPlan("free")}
        />
        <PlanCard
          eyebrow={monthly.eyebrow}
          title={`${monthly.name} monthly`}
          price={dollars(monthly.amountCents)}
          period="/ month"
          aside={`List ${dollars(monthly.listAmountCents ?? 0)}`}
          items={MONTHLY_ITEMS}
          cta="Subscribe monthly"
          badge="MOST FLEXIBLE"
          featured
          busy={busyPlan === "beta_monthly"}
          onCta={() => onSelectPlan("beta_monthly")}
        />
        <PlanCard
          eyebrow={quarterly.eyebrow}
          title={`${quarterly.name} quarterly`}
          price={dollars(quarterly.amountCents)}
          period="/ quarter"
          aside={`List ${dollars(quarterly.listAmountCents ?? 0)}. About ${dollars(
            Math.round(quarterly.amountCents / 3),
          )} / month.`}
          items={QUARTERLY_ITEMS}
          cta="Subscribe quarterly"
          badge="BEST VALUE"
          busy={busyPlan === "beta_quarterly"}
          onCta={() => onSelectPlan("beta_quarterly")}
        />
      </div>
    </PageShell>
  );
}
