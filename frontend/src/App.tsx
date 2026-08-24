import { useEffect, useState } from "react";
import { AuthModal, type AuthMode } from "./components/AuthModal";
import { Nav } from "./components/Nav";
import { SetupNotice } from "./components/SetupNotice";
import { signOut, startAuthWatcher, type AuthUser } from "./lib/auth";
import { isConfigured } from "./lib/supabase";
import { ApiError } from "./lib/api";
import { rememberCheckoutPlan, startCheckout, takeCheckoutPlan } from "./lib/billing";
import { AnalysisPage } from "./pages/AnalysisPage";
import { AppliedPage } from "./pages/AppliedPage";
import { CareerMemoryPage } from "./pages/CareerMemoryPage";
import { FeaturesPage } from "./pages/FeaturesPage";
import { InterviewPage } from "./pages/InterviewPage";
import { LandingPage } from "./pages/LandingPage";
import { PricingPage } from "./pages/PricingPage";
import type { Page, PlanId } from "./types";
import type { PaidPlanId } from "./lib/billing";

export default function App() {
  const [page, setPage] = useState<Page>("landing");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | null>(null);

  useEffect(() => {
    if (!isConfigured) return;
    return startAuthWatcher({
      onUser: setUser,
      // Signing in without an account: send them straight to sign up.
      onRejected: (message) => {
        setAuthNotice(message);
        setAuthMode("signup");
        setPage("landing");
      },
    });
  }, []);

  if (!isConfigured) return <SetupNotice />;

  const requireAuth = (target: Page) => {
    const publicPage = target === "landing" || target === "features" || target === "pricing";
    if (!publicPage && !user) {
      setAuthNotice(null);
      setAuthMode("signin");
      return;
    }
    setPage(target);
  };

  const runCheckout = async (planId: PaidPlanId) => {
    setCheckoutError(null);
    setBusyPlan(planId);
    try {
      await startCheckout(planId);
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Could not start checkout. Try again.";
      setCheckoutError(message);
    } finally {
      setBusyPlan(null);
    }
  };

  const selectPlan = (planId: PlanId) => {
    setCheckoutError(null);
    if (planId === "free") {
      if (!user) {
        setAuthNotice(null);
        setAuthMode("signup");
        return;
      }
      setPage("analysis");
      return;
    }
    if (!user) {
      rememberCheckoutPlan(planId);
      setAuthNotice(null);
      setAuthMode("signup");
      return;
    }
    void runCheckout(planId);
  };

  return (
    <div className="min-h-dvh w-full min-w-0 overflow-x-clip bg-background text-foreground">
      <Nav
        page={page}
        setPage={requireAuth}
        user={user}
        onOpenAuth={(mode) => {
          setAuthNotice(null);
          setAuthMode(mode);
        }}
        onSignOut={() => {
          void signOut();
          setPage("landing");
        }}
      />
      {page === "landing" && <LandingPage setPage={requireAuth} />}
      {page === "features" && <FeaturesPage setPage={requireAuth} />}
      {page === "pricing" && (
        <PricingPage
          signedIn={Boolean(user)}
          busyPlan={busyPlan}
          error={checkoutError}
          onSelectPlan={selectPlan}
        />
      )}
      {page === "analysis" && <AnalysisPage setPage={requireAuth} />}
      {page === "interview" && <InterviewPage />}
      {page === "memory" && <CareerMemoryPage />}
      {page === "applied" && <AppliedPage />}

      {authMode && (
        <AuthModal
          mode={authMode}
          notice={authNotice}
          onClose={() => {
            setAuthMode(null);
            setAuthNotice(null);
          }}
          onSwitchMode={(mode) => {
            setAuthNotice(null);
            setAuthMode(mode);
          }}
          onSuccess={(next) => {
            setUser(next);
            setAuthMode(null);
            setAuthNotice(null);
            const pending = takeCheckoutPlan();
            if (pending) {
              setPage("pricing");
              void runCheckout(pending);
            }
          }}
        />
      )}
    </div>
  );
}
