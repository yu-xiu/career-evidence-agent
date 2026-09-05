import { apiGet, apiSend } from "./api";
import type { PlanId } from "../types";

/** `staff` is not for sale, so it is not in the pricing catalog. */
export type AccountPlanId = PlanId | "staff";

export type ActionUsage = {
  used: number;
  /** Null means no quota. */
  limit: number | null;
  /** Null means nothing is stopping the next one. */
  left: number | null;
};

export type AccountSnapshot = {
  email: string;
  name: string;
  createdAt: string | null;
  planId: AccountPlanId;
  planName: string;
  usage: {
    analysesUsed: number;
    /** Null means no quota. */
    analysesLimit: number | null;
    /** Null means nothing is stopping the next run: no cap, or no Stripe keys to sell one. */
    analysesLeft: number | null;
    periodStart: string;
    /** Per kind counts for rewrite, scan, interview set, and score. */
    actions?: Record<string, ActionUsage>;
  };
};

export function getAccount(): Promise<AccountSnapshot> {
  return apiGet<AccountSnapshot>("/account");
}

export function deleteAccount(): Promise<void> {
  return apiSend<void>("DELETE", "/account");
}

export function formatMemberSince(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}
