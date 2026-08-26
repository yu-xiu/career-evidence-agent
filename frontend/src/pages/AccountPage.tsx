import { useEffect, useState } from "react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { PageShell } from "../components/PageShell";
import { Display, Mono } from "../components/Typography";
import { deleteAccount, formatMemberSince, getAccount, type AccountSnapshot } from "../lib/account";
import { ApiError } from "../lib/api";
import { openBillingPortal, PLANS } from "../lib/billing";
import type { AuthUser } from "../lib/auth";

const CARD_SHADOW = "0 2px 12px rgba(26,31,54,0.05)";

type AccountPageProps = {
  user: AuthUser;
  onSeePlans: () => void;
  onDeleted: () => void;
};

export function AccountPage({ user, onSeePlans, onDeleted }: AccountPageProps) {
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    void getAccount()
      .then((next) => {
        setAccount(next);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load your account.");
      });
  }, []);

  const planId = account?.planId ?? "free";
  // Staff is not a product, so it has no row in the pricing catalog and no quota to draw.
  const staff = planId === "staff";
  const catalog = staff ? null : PLANS[planId];
  const used = account?.usage.analysesUsed ?? 0;
  const limit = account ? account.usage.analysesLimit : (catalog?.analysesPerMonth ?? null);
  const pct = limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const memberSince = formatMemberSince(account?.createdAt ?? null);

  async function manageSubscription() {
    setPortalBusy(true);
    setError(null);
    try {
      await openBillingPortal();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open the billing portal.");
    } finally {
      setPortalBusy(false);
    }
  }

  async function confirmRemove() {
    setConfirmDelete(false);
    setDeleteBusy(true);
    setError(null);
    try {
      await deleteAccount();
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete this account.");
      setDeleteBusy(false);
    }
  }

  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">ACCOUNT</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground break-words">
          Your account
        </Display>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          Plan, usage, and the email on this account. Billing changes go through Stripe.
        </p>
      </div>

      {error && (
        <p className="mb-6 text-sm text-destructive bg-destructive/8 border border-destructive/15 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        <section className="bg-card rounded-xl border border-border p-6 sm:p-7 min-w-0" style={{ boxShadow: CARD_SHADOW }}>
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-4">PLAN</Mono>
          <Display className="text-xl font-bold block text-foreground mb-1">
            {account?.planName ?? "Free"}
          </Display>
          <p className="text-sm text-muted-foreground mb-6">
            {staff
              ? "Maintenance and testing account. Nothing is billed."
              : planId === "free"
                ? "2 analyses each month. Reopen saved runs free."
                : planId === "beta_quarterly"
                  ? "20 analyses each month, billed quarterly."
                  : "20 analyses each month, billed monthly."}
          </p>

          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-2">THIS MONTH</Mono>
          {limit === null ? (
            <p className="text-sm text-foreground mb-5">
              <span className="font-medium">{used}</span> analyses. No limit on this account.
            </p>
          ) : (
            <>
              <p className="text-sm text-foreground mb-3">
                <span className="font-medium">
                  {used} / {limit}
                </span>{" "}
                analyses
              </p>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden mb-5">
                <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
              </div>
            </>
          )}
          <p className="text-sm text-muted-foreground mb-6">
            {staff || catalog?.includedOnDemand
              ? "Resume rewrites, Evidence Agent, interview sets, and answer scoring are included."
              : "Free includes 1 rewrite, 1 Evidence Agent scan, 1 interview set, and 3 answer scores."}
          </p>

          <div className="flex flex-wrap gap-2">
            {!staff && (
              <button
                type="button"
                onClick={() => void manageSubscription()}
                disabled={portalBusy}
                className="px-3 py-1.5 text-[10px] sm:text-xs bg-primary text-white hover:bg-primary/90 rounded transition-colors disabled:opacity-60"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
              >
                {portalBusy ? "OPENING…" : "MANAGE SUBSCRIPTION"}
              </button>
            )}
            <button
              type="button"
              onClick={onSeePlans}
              className="px-3 py-1.5 text-[10px] sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
              style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
            >
              SEE PLANS
            </button>
          </div>
        </section>

        <section className="bg-card rounded-xl border border-border p-6 sm:p-7 min-w-0" style={{ boxShadow: CARD_SHADOW }}>
          <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-4">PROFILE</Mono>
          <dl className="space-y-4">
            <div>
              <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1">NAME</Mono>
              <p className="text-sm text-foreground break-words">{account?.name ?? user.name}</p>
            </div>
            <div>
              <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1">EMAIL</Mono>
              <p className="text-sm text-foreground break-words">{account?.email || user.email}</p>
            </div>
            {memberSince && (
              <div>
                <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-1">MEMBER SINCE</Mono>
                <p className="text-sm text-foreground">{memberSince}</p>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section
        className="mt-5 bg-card rounded-xl border border-border p-6 sm:p-7 min-w-0"
        style={{ boxShadow: CARD_SHADOW }}
      >
        <Mono className="text-[10px] text-destructive tracking-widest block mb-3">DELETE ACCOUNT</Mono>
        <p className="text-sm text-muted-foreground max-w-2xl mb-5">
          This removes your account, Experience, analyses, and Applied records. It cannot be undone.
        </p>
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          disabled={deleteBusy}
          className="px-3 py-1.5 text-[10px] sm:text-xs text-destructive border border-destructive/25 hover:bg-destructive/8 rounded transition-colors disabled:opacity-60"
          style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
        >
          {deleteBusy ? "DELETING…" : "DELETE ACCOUNT"}
        </button>
      </section>

      {confirmDelete && (
        <ConfirmDialog
          eyebrow="DELETE ACCOUNT"
          title="Delete this account?"
          body="Your account, Experience, analyses, and Applied records will be removed. This cannot be undone."
          confirmLabel="Delete account"
          onConfirm={() => void confirmRemove()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </PageShell>
  );
}
