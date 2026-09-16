import { useEffect, useRef, useState } from "react";
import { AuthModal, type AuthMode } from "./components/AuthModal";
import { Footer } from "./components/Footer";
import { Nav } from "./components/Nav";
import { SetupNotice } from "./components/SetupNotice";
import { signOut, startAuthWatcher, type AuthUser } from "./lib/auth";
import { isConfigured } from "./lib/supabase";
import { ApiError } from "./lib/api";
import { rememberCheckoutPlan, startCheckout, takeCheckoutPlan } from "./lib/billing";
import {
  clearPendingRoute,
  isPublicPage,
  pathFor,
  readRoute,
  rememberPendingRoute,
  takePendingRoute,
  type AppRoute,
} from "./lib/route";
import { AccountPage } from "./pages/AccountPage";
import { AnalysisPage } from "./pages/AnalysisPage";
import { AppliedPage } from "./pages/AppliedPage";
import { CareerMemoryPage } from "./pages/CareerMemoryPage";
import { FeatureDetailPage } from "./pages/FeatureDetailPage";
import { FeaturesPage } from "./pages/FeaturesPage";
import { InterviewPage } from "./pages/InterviewPage";
import { LandingPage } from "./pages/LandingPage";
import { PricingPage } from "./pages/PricingPage";
import { ContactPage } from "./pages/ContactPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { TermsPage } from "./pages/TermsPage";
import { SupportWidget } from "./components/SupportWidget";
import { getFeature } from "./data/features";
import type { Page, PlanId } from "./types";
import type { PaidPlanId } from "./lib/billing";

function publicBoot(): AppRoute {
  const route = readRoute();
  return isPublicPage(route.page) ? route : { page: "landing" };
}

export default function App() {
  const [page, setPage] = useState<Page>(() => publicBoot().page);
  const [analysisId, setAnalysisId] = useState<string | undefined>(() => publicBoot().analysisId);
  const [featureSlug, setFeatureSlug] = useState<string | undefined>(() => publicBoot().featureSlug);
  const [applicationId, setApplicationId] = useState<string | undefined>(
    () => publicBoot().applicationId,
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | null>(null);

  const userRef = useRef(user);
  userRef.current = user;
  const pendingRoute = useRef<AppRoute | null>(null);
  const bootApplied = useRef(false);
  const didPush = useRef(false);

  const applyRoute = (route: AppRoute) => {
    setPage(route.page);
    setAnalysisId(route.page === "analysis" ? route.analysisId : undefined);
    setFeatureSlug(route.page === "features" ? route.featureSlug : undefined);
    setApplicationId(route.page === "interview" ? route.applicationId : undefined);
  };

  const writeUrl = (route: AppRoute, mode: "push" | "replace") => {
    const url = pathFor(route);
    // Leave the path alone when it already matches, so an OAuth ?code= is not wiped.
    if (url === window.location.pathname) return;
    if (mode === "push") {
      history.pushState(route, "", url);
      didPush.current = true;
      window.scrollTo(0, 0);
    } else {
      history.replaceState(route, "", url);
    }
  };

  const go = (route: AppRoute, mode: "push" | "replace" = "push", authed: AuthUser | null = user) => {
    if (!isPublicPage(route.page) && !authed) {
      pendingRoute.current = route;
      rememberPendingRoute(route);
      setAuthNotice(null);
      // Guest has no session yet, so the default ask is to create an account.
      setAuthMode("signup");
      return;
    }
    applyRoute(route);
    writeUrl(route, mode);
  };

  const takePending = (): AppRoute | null => {
    const fromRef = pendingRoute.current;
    pendingRoute.current = null;
    return fromRef ?? takePendingRoute();
  };

  const dropPending = () => {
    pendingRoute.current = null;
    clearPendingRoute();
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

  const continueAfterAuth = (next: AuthUser): boolean => {
    const checkout = takeCheckoutPlan();
    if (checkout) {
      dropPending();
      go({ page: "pricing" }, "replace", next);
      void runCheckout(checkout);
      return true;
    }
    const pending = takePending();
    if (pending) {
      go(pending, "replace", next);
      return true;
    }
    return false;
  };

  useEffect(() => {
    const onPop = () => {
      const route = readRoute();
      if (!isPublicPage(route.page) && !userRef.current) {
        pendingRoute.current = route;
        rememberPendingRoute(route);
        setAuthNotice(null);
        setAuthMode("signup");
        setPage("landing");
        setAnalysisId(undefined);
        setFeatureSlug(undefined);
        setApplicationId(undefined);
        return;
      }
      applyRoute(route);
      window.scrollTo(0, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    return startAuthWatcher({
      onUser: (next) => {
        setUser(next);
        if (!bootApplied.current) {
          bootApplied.current = true;
          const oauthReturn =
            window.location.search.includes("code=") ||
            window.location.hash.includes("access_token");
          if (next && (pendingRoute.current || oauthReturn) && continueAfterAuth(next)) {
            setAuthMode(null);
            return;
          }
          const route = readRoute();
          if (isPublicPage(route.page)) {
            applyRoute(route);
            return;
          }
          if (next) {
            applyRoute(route);
          } else {
            pendingRoute.current = route;
            rememberPendingRoute(route);
            setAuthNotice(null);
            setAuthMode("signup");
          }
          return;
        }
        if (next && continueAfterAuth(next)) {
          setAuthMode(null);
        }
      },
      onRejected: (message) => {
        setAuthNotice(message);
        setAuthMode("signup");
        go({ page: "landing" }, "replace", null);
      },
    });
  }, []);

  if (!isConfigured) return <SetupNotice />;

  const requireAuth = (target: Page) => {
    go({ page: target });
  };

  const tryFeature = (target: Page) => {
    if (!user) {
      const route: AppRoute = { page: target };
      pendingRoute.current = route;
      rememberPendingRoute(route);
      setAuthNotice(null);
      setAuthMode("signup");
      return;
    }
    go({ page: target });
  };

  const closeAnalysisResult = (mode: "back" | "replace" = "back") => {
    if (mode === "back" && didPush.current) {
      history.back();
      return;
    }
    go({ page: "analysis" }, "replace");
  };

  const selectPlan = (planId: PlanId) => {
    setCheckoutError(null);
    if (planId === "free") {
      if (!user) {
        setAuthNotice(null);
        setAuthMode("signup");
        return;
      }
      go({ page: "analysis" });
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
    <div className="min-h-dvh w-full min-w-0 overflow-x-clip bg-background text-foreground flex flex-col">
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
          go({ page: "landing" }, "replace", null);
        }}
      />
      <div className="flex-1 flex flex-col min-w-0">
        {page === "landing" && (
          <LandingPage setPage={requireAuth} onStartAnalysis={() => tryFeature("analysis")} />
        )}
        {page === "features" && !featureSlug && (
          <FeaturesPage
            signedIn={Boolean(user)}
            onOpenFeature={(slug) => go({ page: "features", featureSlug: slug })}
            onStart={() => tryFeature("analysis")}
          />
        )}
        {page === "features" && featureSlug && (
          <FeatureDetailPage
            slug={featureSlug}
            signedIn={Boolean(user)}
            onBack={() => go({ page: "features" })}
            onTry={() => tryFeature(getFeature(featureSlug)?.tryPage ?? "analysis")}
          />
        )}
        {page === "pricing" && (
          <PricingPage
            signedIn={Boolean(user)}
            busyPlan={busyPlan}
            error={checkoutError}
            onSelectPlan={selectPlan}
          />
        )}
        {page === "terms" && <TermsPage setPage={requireAuth} />}
        {page === "privacy" && <PrivacyPage setPage={requireAuth} />}
        {page === "contact" && <ContactPage setPage={requireAuth} />}
        {page === "account" && user && (
          <AccountPage
            user={user}
            onSeePlans={() => go({ page: "pricing" })}
            onDeleted={() => {
              void signOut();
              go({ page: "landing" }, "replace", null);
            }}
          />
        )}
        {page === "analysis" && user && (
          <AnalysisPage
            setPage={requireAuth}
            analysisId={analysisId}
            onOpenResult={(id) => go({ page: "analysis", analysisId: id })}
            onCloseResult={closeAnalysisResult}
          />
        )}
        {page === "interview" && user && <InterviewPage applicationId={applicationId} />}
        {page === "memory" && user && <CareerMemoryPage />}
        {page === "applied" && user && (
          <AppliedPage onPrepareInterview={(id) => go({ page: "interview", applicationId: id })} />
        )}
      </div>

      <Footer page={page} setPage={requireAuth} />

      <SupportWidget
        signedIn={Boolean(user)}
        pageLabel={
          page === "features" && featureSlug
            ? `features/${featureSlug}`
            : page === "analysis" && analysisId
              ? `analysis/${analysisId}`
              : page === "interview" && applicationId
                ? `interview/${applicationId}`
                : page
        }
        replyEmail={user?.email}
      />

      {authMode && (
        <AuthModal
          mode={authMode}
          notice={authNotice}
          onClose={() => {
            setAuthMode(null);
            setAuthNotice(null);
            dropPending();
          }}
          onSwitchMode={(mode) => {
            setAuthNotice(null);
            setAuthMode(mode);
          }}
          onSuccess={(next) => {
            setUser(next);
            setAuthMode(null);
            setAuthNotice(null);
            continueAfterAuth(next);
          }}
        />
      )}
    </div>
  );
}
