/** Plan catalog and Stripe checkout entry.

Price copy lives here so the page and the checkout call share one id per product.
When Stripe is live, the API maps the same `planId` to a Price and returns a session URL.
*/
import type { AccountSnapshot } from "./account";
import { apiSend, ApiError } from "./api";
import type { PlanId } from "../types";

export type PaidPlanId = Exclude<PlanId, "free">;

/**
 * The billable actions that carry a number on the pricing page.
 *
 * Same strings the API records and the same strings a 402 names in `kind`, so the wall can
 * say which action ran out without a translation table in the middle.
 */
export type QuotaKind =
  | "analysis"
  | "rewrite"
  | "workspace_scan"
  | "interview_set"
  | "interview_score"
  | "screenshot_read";

/** How to name one of each action in a sentence. */
export const ACTION_LABEL: Record<QuotaKind, { one: string; many: string }> = {
  analysis: { one: "analysis", many: "analyses" },
  rewrite: { one: "resume rewrite", many: "resume rewrites" },
  workspace_scan: { one: "Evidence Agent scan", many: "Evidence Agent scans" },
  interview_set: { one: "interview set", many: "interview sets" },
  interview_score: { one: "answer score", many: "answer scores" },
  screenshot_read: { one: "Experience screenshot read", many: "Experience screenshot reads" },
};

export function actionName(kind: QuotaKind, count: number): string {
  const label = ACTION_LABEL[kind] ?? ACTION_LABEL.analysis;
  return count === 1 ? label.one : label.many;
}

/** The on demand actions, in the order someone meets them in the product. */
export const ON_DEMAND_KINDS: QuotaKind[] = [
  "rewrite",
  "workspace_scan",
  "interview_set",
  "interview_score",
  "screenshot_read",
];

const EVERYTHING_INCLUDED =
  "Resume rewrites, Evidence Agent scans, interview sets, answer scoring, and Experience screenshot reads are included.";

export type PlanDef = {
  id: PlanId;
  name: string;
  eyebrow: string;
  /** Checkout interval. Free has none. */
  interval: "month" | "quarter" | null;
  amountCents: number;
  listAmountCents: number | null;
  /** Cap per action for the period. Null means included with the plan, with no cap. */
  limits: Record<QuotaKind, number | null>;
  model: "luna";
};

/** Included on demand, which is what the paid cards sell. Analyses are still metered. */
const INCLUDED = {
  rewrite: null,
  workspace_scan: null,
  interview_set: null,
  interview_score: null,
  screenshot_read: null,
} as const;

/**
 * Must match `PLANS` in `backend/app/services/entitlements.py`. The API is what refuses, so
 * a number here that is larger than the one there is a promise the product breaks.
 */
export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free",
    name: "Free",
    eyebrow: "TRY IT",
    interval: null,
    amountCents: 0,
    listAmountCents: null,
    limits: {
      analysis: 2,
      rewrite: 2,
      workspace_scan: 2,
      interview_set: 2,
      interview_score: 3,
      screenshot_read: 8,
    },
    model: "luna",
  },
  beta_monthly: {
    id: "beta_monthly",
    name: "Beta Pro",
    eyebrow: "BETA",
    interval: "month",
    amountCents: 1500,
    listAmountCents: 2000,
    limits: { analysis: 200, ...INCLUDED },
    model: "luna",
  },
  beta_quarterly: {
    id: "beta_quarterly",
    name: "Beta Pro",
    eyebrow: "BETA",
    interval: "quarter",
    amountCents: 3900,
    listAmountCents: 4500,
    limits: { analysis: 250, ...INCLUDED },
    model: "luna",
  },
};

/**
 * One sentence for what a plan gives on demand.
 *
 * Read off the catalog so the account page cannot promise a number the API refuses on.
 */
export function onDemandSummary(plan: PlanDef): string {
  const capped = ON_DEMAND_KINDS.filter((kind) => plan.limits[kind] !== null);
  if (capped.length === 0) return EVERYTHING_INCLUDED;

  const parts = capped.map((kind) => {
    const cap = plan.limits[kind] as number;
    return `${cap} ${actionName(kind, cap)}`;
  });
  const listed =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
  return `${plan.name} includes ${listed}.`;
}

/**
 * A plan that has run out, either because a route said so or because the account page
 * already counted down to zero. The wording lives in `QuotaWall`, so the same card serves
 * both and there is only one sentence to keep right.
 */
export type QuotaBlock = {
  planId: PlanId;
  /** Which action ran out, so the wall can name it. */
  kind: QuotaKind;
  used: number;
  limit: number;
};

/**
 * Null unless this failure was the quota wall.
 *
 * Lets the caller keep the person where they are and offer the upgrade there, rather than
 * showing the sentence as one more red error line.
 */
function asPlanId(planId: string | undefined): PlanId {
  return planId === "beta_monthly" || planId === "beta_quarterly" ? planId : "free";
}

export function quotaBlockFrom(err: unknown): QuotaBlock | null {
  if (!(err instanceof ApiError) || err.status !== 402) return null;
  if (!err.detail || typeof err.detail !== "object") return null;

  const { planId, kind, used, limit } = err.detail as Record<string, unknown>;
  if (typeof limit !== "number") return null;
  return {
    // Staff has no cap, so a wall can only come from Free or a paid plan.
    planId: asPlanId(typeof planId === "string" ? planId : undefined),
    kind: typeof kind === "string" && kind in ACTION_LABEL ? (kind as QuotaKind) : "analysis",
    used: typeof used === "number" ? used : limit,
    limit,
  };
}

/**
 * The same wall, from the count the account page already has. Used so a zero left can
 * replace the button before anyone spends a click that will 402.
 */
export function quotaBlockFromAccount(
  account: AccountSnapshot | null | undefined,
  kind: QuotaKind,
): QuotaBlock | null {
  if (!account || account.planId === "staff") return null;
  const row = account.usage.actions?.[kind];
  const used = row?.used ?? (kind === "analysis" ? account.usage.analysesUsed : null);
  const limit = row?.limit ?? (kind === "analysis" ? account.usage.analysesLimit : null);
  const left = row?.left ?? (kind === "analysis" ? account.usage.analysesLeft : null);
  if (limit == null || left !== 0 || used == null) return null;
  return { planId: asPlanId(account.planId), kind, used, limit };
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
