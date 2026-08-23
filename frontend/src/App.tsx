import { useEffect, useState } from "react";
import { AuthModal, type AuthMode } from "./components/AuthModal";
import { Nav } from "./components/Nav";
import { SetupNotice } from "./components/SetupNotice";
import { signOut, startAuthWatcher, type AuthUser } from "./lib/auth";
import { isConfigured } from "./lib/supabase";
import { AnalysisPage } from "./pages/AnalysisPage";
import { AppliedPage } from "./pages/AppliedPage";
import { CareerMemoryPage } from "./pages/CareerMemoryPage";
import { FeaturesPage } from "./pages/FeaturesPage";
import { InterviewPage } from "./pages/InterviewPage";
import { LandingPage } from "./pages/LandingPage";
import type { Page } from "./types";

export default function App() {
  const [page, setPage] = useState<Page>("landing");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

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
    const needsAccount = target !== "landing" && target !== "features";
    if (needsAccount && !user) {
      setAuthNotice(null);
      setAuthMode("signin");
      return;
    }
    setPage(target);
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
          }}
        />
      )}
    </div>
  );
}
