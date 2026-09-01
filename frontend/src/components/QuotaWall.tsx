import { useState } from "react";
import { Lock } from "lucide-react";
import { Display, Mono } from "./Typography";
import { ApiError } from "../lib/api";
import {
  dollars,
  openBillingPortal,
  PLANS,
  startCheckout,
  type PaidPlanId,
  type QuotaBlock,
} from "../lib/billing";

/**
 * The upgrade offer for work the current plan does not cover.
 *
 * Rendered where the person was stopped, with their inputs still on the page, because the
 * moment they want it is the moment it was refused. Sending them to Pricing instead drops
 * the job they were about to run and asks them to compare three plans, one of which is the
 * plan they just ran out of.
 */
export function QuotaWall({
  block,
  action,
  onLeave,
}: {
  block: QuotaBlock;
  action: string;
  /** Last chance to save anything the Stripe round trip would otherwise throw away. */
  onLeave?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthly = PLANS.beta_monthly;
  const quarterly = PLANS.beta_quarterly;
  const onFree = block.planId === "free";
  const headline = onFree
    ? `You have used all ${block.limit} free analyses this month.`
    : `You have used all ${block.limit} analyses in this billing period.`;

  /** Both paths hand off to Stripe, so a success never comes back to this component. */
  const leave = async (to: PaidPlanId | "portal") => {
    setBusy(true);
    setError(null);
    onLeave?.();
    try {
      if (to === "portal") await openBillingPortal();
      else await startCheckout(to);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach Stripe. Try again.");
      setBusy(false);
    }
  };

  return (
    <div
      className="mt-6 bg-card rounded-xl border border-primary/40 p-5 sm:p-6 min-w-0"
      style={{ boxShadow: "0 2px 16px rgba(79,110,158,0.14)" }}
      role="status"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2 min-w-0">
          <Lock size={13} className="text-primary shrink-0" />
          <Mono className="text-[10px] text-primary tracking-widest">PLAN LIMIT</Mono>
        </div>
        <Mono className="text-[10px] text-muted-foreground tracking-widest shrink-0">
          {block.used} / {block.limit} USED
        </Mono>
      </div>

      <Display className="text-lg font-bold block text-foreground mb-2 break-words">
        {headline}
      </Display>

      <p className="text-sm text-muted-foreground leading-relaxed mb-5">
        {onFree
          ? `Subscribe and ${action} now. What you typed is kept, so nothing has to be pasted again after checkout.`
          : "Saved runs still open for free, and Experience and Applied stay unlimited. Your cap resets at the start of the next billing period."}
      </p>

      {error && <p className="text-sm text-destructive leading-relaxed mb-4">{error}</p>}

      {onFree ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave("beta_monthly")}
            className="bg-primary text-primary-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-primary/90 active:scale-[0.98] transition-all disabled:opacity-60"
            style={{ boxShadow: "0 2px 12px rgba(79,110,158,0.30)" }}
          >
            {busy ? "Opening checkout…" : `Subscribe monthly for ${dollars(monthly.amountCents)}`}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave("beta_quarterly")}
            className="text-sm text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4 decoration-border disabled:opacity-60 text-left"
          >
            Or {dollars(quarterly.amountCents)} / quarter, about{" "}
            {dollars(Math.round(quarterly.amountCents / 3))} / month
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void leave("portal")}
          className="px-4 py-2 text-sm rounded-lg border border-border text-foreground hover:bg-muted/50 transition-colors disabled:opacity-60"
        >
          {busy ? "Opening…" : "Manage subscription"}
        </button>
      )}
    </div>
  );
}
