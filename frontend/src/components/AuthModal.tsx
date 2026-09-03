import { useEffect, useId, useState } from "react";
import { AlertTriangle, Eye, EyeOff, Lock, Mail, User, X } from "lucide-react";
import {
  resendVerificationCode,
  signInWithEmail,
  signInWithOAuth,
  startSignup,
  verifySignupCode,
  type AuthUser,
} from "../lib/auth";
import {
  mapAuthError,
  MAX_PASSWORD_LENGTH,
  SIGNUP_PASSWORD_HINT,
  signInBackoffMs,
  signupPasswordIssue,
} from "../lib/password";
import { Display, Mono } from "./Typography";

export type AuthMode = "signin" | "signup";

type Step = "form" | "verify";

type AuthModalProps = {
  mode: AuthMode;
  onClose: () => void;
  onSwitchMode: (mode: AuthMode) => void;
  onSuccess: (user: AuthUser) => void;
  /** Explains why the modal opened, e.g. after a sign in with no account */
  notice?: string | null;
};

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.6h5.1c-.2 1.2-.9 2.2-1.9 2.9l3.1 2.4c1.8-1.7 2.9-4.1 2.9-7 0-.7-.1-1.3-.2-1.9H12z"
      />
      <path
        fill="#34A853"
        d="M6.6 14.3l-.7.5-2.4 1.9C5.2 19.4 8.4 21.2 12 21.2c2.4 0 4.4-.8 5.9-2.1l-3.1-2.4c-.8.6-1.9.9-2.8.9-2.2 0-4-1.5-4.7-3.5z"
      />
      <path
        fill="#4A90E2"
        d="M3.5 7.3C2.9 8.5 2.5 9.9 2.5 11.4s.4 2.9 1 4.1c0 .1 3.1-2.4 3.1-2.4-.2-.5-.3-1.1-.3-1.7 0-.6.1-1.2.3-1.7L3.5 7.3z"
      />
      <path
        fill="#FBBC05"
        d="M12 5.3c1.3 0 2.5.5 3.4 1.3l2.6-2.6C16.4 2.5 14.4 1.6 12 1.6 8.4 1.6 5.2 3.5 3.5 6.5l3.1 2.4C7.3 6.8 9.1 5.3 12 5.3z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.48 0-.24-.01-.87-.01-1.7-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.27 2.75 1.05A9.3 9.3 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.81 0 .27.18.59.69.48A10.05 10.05 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

export function AuthModal({ mode, onClose, onSwitchMode, onSuccess, notice }: AuthModalProps) {
  const titleId = useId();
  const [step, setStep] = useState<Step>("form");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signInFailures, setSignInFailures] = useState(0);

  useEffect(() => {
    setStep("form");
    setError(null);
    setCode("");
    setBanner(null);
    setPassword("");
    setSignInFailures(0);
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const isSignup = mode === "signup";
  const heading =
    step === "verify" ? "Verify your email" : isSignup ? "Create your account" : "Welcome back";
  const sub =
    step === "verify"
      ? `Enter the 6-digit code we sent to ${email}`
      : isSignup
        ? null
        : "Sign in to continue your evidence analysis.";

  async function handleOAuth(provider: "google" | "github") {
    setError(null);
    setLoading(true);
    try {
      await signInWithOAuth(provider, isSignup ? "signup" : "signin");
    } catch (err) {
      setError(
        mapAuthError(
          err,
          provider === "google" ? "Could not start Google sign in." : "Could not start GitHub sign in.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isSignup) {
      const issue = signupPasswordIssue(password, email);
      if (issue) {
        setError(issue);
        return;
      }
    } else {
      const waitMs = signInBackoffMs(signInFailures);
      if (waitMs > 0) {
        setLoading(true);
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      }
    }

    setError(null);
    setLoading(true);
    try {
      if (isSignup) {
        const result = await startSignup(name, email, password);
        if (result.needsVerification) {
          setEmail(result.email);
          setBanner(`We sent a 6-digit code to ${result.email}.`);
          setStep("verify");
        } else {
          onSuccess(result.user);
        }
      } else {
        const user = await signInWithEmail(email, password);
        setSignInFailures(0);
        onSuccess(user);
      }
    } catch (err) {
      if (!isSignup) setSignInFailures((n) => n + 1);
      setError(mapAuthError(err, "Something went wrong. Try again."));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = await verifySignupCode(email, code);
      onSuccess(user);
    } catch (err) {
      setError(mapAuthError(err, "That code did not match. Try again."));
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError(null);
    setLoading(true);
    try {
      await resendVerificationCode(email);
      setBanner(`New code sent to ${email}.`);
      setCode("");
    } catch (err) {
      setError(mapAuthError(err, "Could not resend the code. Try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[420px] min-w-0 max-h-[min(640px,calc(100dvh-2rem))] overflow-y-auto rounded-xl figma-card shadow-[0_16px_48px_rgba(26,31,54,0.14)]">
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Mono className="label-xs text-muted-foreground tracking-widest">
                {step === "verify" ? "EMAIL VERIFICATION" : isSignup ? "SIGN UP" : "SIGN IN"}
              </Mono>
              {isSignup && (
                <Mono className="text-[9px] tracking-widest px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-600">
                  BETA
                </Mono>
              )}
            </div>
            <Display id={titleId} className="text-2xl font-bold text-foreground block">
              {heading}
            </Display>
            {sub && <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors p-1 -mt-1 -mr-1"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 pb-6 pt-4">
          {step === "form" && (
            <>
              {notice && (
                <div className="mb-4 border border-destructive/30 bg-destructive/8 rounded-lg px-3 py-2.5">
                  <p className="text-sm text-destructive leading-relaxed">{notice}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleOAuth("google")}
                  className="flex items-center justify-center gap-2 border border-border rounded-lg px-3 py-2.5 text-sm text-foreground hover:border-foreground/25 hover:bg-muted/30 transition-colors disabled:opacity-50"
                >
                  <GoogleIcon />
                  Google
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleOAuth("github")}
                  className="flex items-center justify-center gap-2 border border-border rounded-lg px-3 py-2.5 text-sm text-foreground hover:border-foreground/25 hover:bg-muted/30 transition-colors disabled:opacity-50"
                >
                  <GitHubIcon />
                  GitHub
                </button>
              </div>

              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px bg-border" />
                <Mono className="label-xs text-muted-foreground tracking-widest">OR</Mono>
                <div className="flex-1 h-px bg-border" />
              </div>

              {isSignup && (
                <div className="mb-4 flex gap-2.5 border border-amber-500/30 bg-amber-500/10 rounded-lg px-3 py-2.5">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-700 leading-relaxed">
                    Beta: password reset is not available yet. Please remember the password
                    you set. For now it cannot be changed or recovered.
                  </p>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                {isSignup && (
                  <label className="block">
                    <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                      NAME
                    </Mono>
                    <div className="relative">
                      <User
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                      />
                      <input
                        type="text"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        className="w-full h-10 bg-muted/40 border border-border rounded-lg pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40"
                        placeholder="Jane Doe"
                      />
                    </div>
                  </label>
                )}

                <label className="block">
                  <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                    EMAIL
                  </Mono>
                  <div className="relative">
                    <Mail
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full h-10 bg-muted/40 border border-border rounded-lg pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40"
                      placeholder="you@company.com"
                    />
                  </div>
                </label>

                <label className="block">
                  <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                    PASSWORD
                  </Mono>
                  <div className="relative">
                    <Lock
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      maxLength={MAX_PASSWORD_LENGTH}
                      className="w-full h-10 bg-muted/40 border border-border rounded-lg pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40"
                      placeholder={isSignup ? "At least 12 characters" : "Your password"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                  {isSignup && (
                    <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                      {SIGNUP_PASSWORD_HINT}
                    </p>
                  )}
                </label>

                {error && <p className="text-sm text-destructive leading-relaxed">{error}</p>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-1 bg-primary text-primary-foreground px-5 py-2.5 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
                  style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
                >
                  {loading ? "Please wait…" : isSignup ? "Continue" : "Sign in"}
                </button>
              </form>

              <p className="text-sm text-muted-foreground text-center mt-5">
                {isSignup ? "Already have an account?" : "New to DaResume?"}{" "}
                <button
                  type="button"
                  onClick={() => onSwitchMode(isSignup ? "signin" : "signup")}
                  className="text-primary hover:text-primary/80 transition-colors"
                  style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
                >
                  {isSignup ? "Sign in" : "Sign up"}
                </button>
              </p>
            </>
          )}

          {step === "verify" && (
            <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
              <label className="block">
                <Mono className="label-xs text-muted-foreground tracking-widest block mb-1.5">
                  VERIFICATION CODE
                </Mono>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  maxLength={6}
                  className="w-full h-12 bg-muted/40 border border-border rounded-lg px-3 text-center text-lg tracking-[0.35em] text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40"
                  style={{ fontFamily: "var(--font-mono)" }}
                  placeholder="••••••"
                />
              </label>

              {banner && (
                <div className="border border-border bg-muted/40 rounded-lg px-3 py-2.5">
                  <p className="text-sm text-foreground">{banner}</p>
                </div>
              )}

              {error && <p className="text-sm text-destructive leading-relaxed">{error}</p>}

              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full bg-primary text-primary-foreground px-5 py-2.5 text-sm rounded-lg font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.04em" }}
              >
                {loading ? "Verifying…" : "Verify & create account"}
              </button>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setStep("form");
                    setError(null);
                    setCode("");
                  }}
                  className="label-sm text-muted-foreground hover:text-foreground transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleResend()}
                  className="label-sm text-primary hover:text-primary/80 transition-colors"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  Resend code
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
