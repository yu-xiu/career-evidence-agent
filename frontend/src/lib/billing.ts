/** Plan catalog and Stripe checkout entry.

Price copy lives here so the page and the checkout call share one id per product.
When Stripe is live, the API maps the same `planId` to a Price and returns a session URL.
*/
import { apiSend, ApiError } from "./api";
import type { PlanId } from "../types";

export type PaidPlanId = Exclude<PlanId, "free">;

export type PlanDef = {
  id: PlanId;
  name: string;
  eyebrow: string;
  /** Checkout interval. Free has none. */
  interval: "month" | "quarter" | null;
  amountCents: number;
  listAmountCents: number | null;
  analysesPerMonth: number;
  interviewSetsPerMonth: number;
  interviewScoresPerMonth: number;
  rewritesPerMonth: number;
  scansPerMonth: number;
  includedOnDemand: boolean;
  model: "luna";
};

export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free",
    name: "Free",
    eyebrow: "TRY IT",
    interval: null,
    amountCents: 0,
    listAmountCents: null,
    analysesPerMonth: 2,
    interviewSetsPerMonth: 1,
    interviewScoresPerMonth: 3,
    rewritesPerMonth: 1,
    scansPerMonth: 1,
    includedOnDemand: false,
    model: "luna",
  },
  beta_monthly: {
    id: "beta_monthly",
    name: "Beta Pro",
    eyebrow: "BETA",
    interval: "month",
    amountCents: 1500,
    listAmountCents: 2900,
    analysesPerMonth: 20,
    interviewSetsPerMonth: 0,
    interviewScoresPerMonth: 0,
    rewritesPerMonth: 0,
    scansPerMonth: 0,
    includedOnDemand: true,
    model: "luna",
  },
  beta_quarterly: {
    id: "beta_quarterly",
    name: "Beta Pro",
    eyebrow: "BETA",
    interval: "quarter",
    amountCents: 3900,
    listAmountCents: null,
    analysesPerMonth: 20,
    interviewSetsPerMonth: 0,
    interviewScoresPerMonth: 0,
    rewritesPerMonth: 0,
    scansPerMonth: 0,
    includedOnDemand: true,
    model: "luna",
  },
};

/**
 * A plan that has run out, either because a route said so or because the account page
 * already counted down to zero. The wording lives in `QuotaWall`, so the same card serves
 * both and there is only one sentence to keep right.
 */
export type QuotaBlock = {
  planId: PlanId;
  used: number;
  limit: number;
};

/**
 * Null unless this failure was the quota wall.
 *
 * Lets the caller keep the person where they are and offer the upgrade there, rather than
 * showing the sentence as one more red error line.
 */
export function quotaBlockFrom(err: unknown): QuotaBlock | null {
  if (!(err instanceof ApiError) || err.status !== 402) return null;
  if (!err.detail || typeof err.detail !== "object") return null;

  const { planId, used, limit } = err.detail as Record<string, unknown>;
  if (typeof limit !== "number") return null;
  return {
    // Staff has no cap, so a wall can only come from Free or a paid plan.
    planId: planId === "beta_monthly" || planId === "beta_quarterly" ? planId : "free",
    used: typeof used === "number" ? used : limit,
    limit,
  };
}

const PENDING_KEY = "daresume.checkoutPlan";

export function rememberCheckoutPlan(planId: PaidPlanId): void {
  sessionStorage.setItem(PENDING_KEY, planId);
}

export function takeCheckoutPlan(): PaidPlanId | null {
  const raw = sessionStorage.getItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  if (raw === "beta_monthly" || raw === "beta_quarterly") return raw;
  return null;
}

export async function startCheckout(planId: PaidPlanId): Promise<void> {
  const { url } = await apiSend<{ url: string }>("POST", "/billing/checkout", { planId });
  if (!url) throw new ApiError("Checkout did not return a session URL.", 502);
  window.location.assign(url);
}

export async function openBillingPortal(): Promise<void> {
  const { url } = await apiSend<{ url: string }>("POST", "/billing/portal");
  if (!url) throw new ApiError("The billing portal did not return a URL.", 502);
  window.location.assign(url);
}

export function dollars(cents: number): string {
  return `$${cents / 100}`;
}
