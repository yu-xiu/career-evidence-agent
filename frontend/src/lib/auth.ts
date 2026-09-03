import type { Session } from "@supabase/supabase-js";
import { apiSend } from "./api";
import { signupPasswordIssue } from "./password";
import { supabase } from "./supabase";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

export type OAuthIntent = "signin" | "signup";

const OAUTH_INTENT_KEY = "daresume_oauth_intent";
const OAUTH_INTENT_PARAM = "auth_intent";
/** A stash older than this belongs to an attempt the person walked away from. */
const OAUTH_INTENT_TTL_MS = 10 * 60 * 1000;

function toUser(session: Session | null): AuthUser | null {
  if (!session?.user) return null;
  const { id, email, user_metadata } = session.user;
  // Same fallback order the backend uses for profiles.display_name.
  const meta = user_metadata ?? {};
  const name = (meta.name as string) || (meta.full_name as string);
  return {
    id,
    email: email ?? "",
    name: name || email?.split("@")[0] || "You",
  };
}

/** Records the signup in our own `profiles` table. Idempotent. */
export async function registerProfile(accessToken: string): Promise<void> {
  await apiSend<{ status: string }>("POST", "/account/register", undefined, accessToken);
}

function isOAuthSession(session: Session): boolean {
  const provider = String(session.user.app_metadata?.provider ?? "email");
  return provider !== "email";
}

function asIntent(value: string | null | undefined): OAuthIntent | null {
  return value === "signin" || value === "signup" ? value : null;
}

/**
 * Second copy of the intent, for the case where the provider strips the query
 * off the callback. localStorage rather than sessionStorage, because the
 * callback can land in a tab that never saw the click.
 */
function stashOAuthIntent(intent: OAuthIntent) {
  localStorage.setItem(OAUTH_INTENT_KEY, JSON.stringify({ intent, at: Date.now() }));
}

function clearStashedIntent() {
  localStorage.removeItem(OAUTH_INTENT_KEY);
}

function readStashedIntent(): OAuthIntent | null {
  const raw = localStorage.getItem(OAUTH_INTENT_KEY);
  if (!raw) return null;
  try {
    const stash = JSON.parse(raw) as { intent?: string; at?: number };
    if (typeof stash.at !== "number" || Date.now() - stash.at > OAUTH_INTENT_TTL_MS) return null;
    return asIntent(stash.intent);
  } catch {
    return null;
  }
}

function takeIntentFromUrl(): OAuthIntent | null {
  const url = new URL(window.location.href);
  const intent = asIntent(url.searchParams.get(OAUTH_INTENT_PARAM));
  if (!intent) return null;
  url.searchParams.delete(OAUTH_INTENT_PARAM);
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  return intent;
}

// Read at module load, which is before supabase-js exchanges the callback URL
// for a session and rewrites the address bar.
let urlIntent = takeIntentFromUrl();

function consumeOAuthIntent(): OAuthIntent | null {
  const intent = urlIntent ?? readStashedIntent();
  urlIntent = null;
  clearStashedIntent();
  return intent;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const { data } = await supabase.auth.getSession();
  return toUser(data.session);
}

// Which sessions must stay hidden, tracked by user id. Module scope on purpose:
// the OAuth intent can only be consumed once, but Supabase emits several events
// per sign in (and React remounts the watcher in StrictMode). Without this, a
// later event would treat the same unverified session as an ordinary one and
// flash the account in the nav bar before we sign it out.
let verifying: string | null = null;
const rejectedUsers = new Set<string>();

/**
 * Watches the session and settles the OAuth flow.
 *
 * This has to react to the listener rather than read the session once at mount:
 * right after the provider redirects back, Supabase has not yet exchanged the URL
 * hash for a session, so an immediate read returns null and everything slips through.
 *
 * An intent is only present on the redirect back from Google / GitHub. "signup"
 * writes the profile row; "signin" requires one to already exist, otherwise the
 * session is thrown away. Losing the intent means neither call is made, so the
 * person ends up signed in with no profile row. That is why it travels on the
 * callback URL and not only in storage.
 */
export function startAuthWatcher(handlers: {
  onUser: (user: AuthUser | null) => void;
  onRejected: (message: string) => void;
}) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      handlers.onUser(null);
      return;
    }

    const userId = session.user.id;
    if (verifying === userId || rejectedUsers.has(userId)) {
      handlers.onUser(null);
      return;
    }

    // Email sign in must not reach the check below, or getSession/signOut inside
    // this callback deadlocks and the modal stays on "Please wait". Reading the
    // provider first also stops an email session from consuming an intent that a
    // Google/GitHub callback still has to read.
    if (!isOAuthSession(session)) {
      handlers.onUser(toUser(session));
      return;
    }

    // No intent means a stored session is being restored rather than a provider
    // sending someone back, so there is nothing to rule on.
    const intent = consumeOAuthIntent();
    if (!intent) {
      handlers.onUser(toUser(session));
      return;
    }

    // Hold the user back until the backend has ruled on this session. Supabase
    // holds a lock for the whole callback, so auth API calls and getSession
    // must wait until the next tick. Use the token already on `session`.
    verifying = userId;
    handlers.onUser(null);
    const accessToken = session.access_token;
    const path = intent === "signup" ? "/account/register" : "/account/signin";
    window.setTimeout(() => {
      void (async () => {
        try {
          await apiSend<{ status: string }>("POST", path, undefined, accessToken);
          verifying = null;
          handlers.onUser(toUser(session));
        } catch (err) {
          rejectedUsers.add(userId);
          verifying = null;
          await supabase.auth.signOut();
          handlers.onRejected(
            err instanceof Error && err.message
              ? err.message
              : "Could not complete sign in.",
          );
        }
      })();
    }, 0);
  });

  return () => data.subscription.unsubscribe();
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(error.message);
  const user = toUser(data.session);
  if (!user || !data.session) throw new Error("Sign in failed.");
  // A password sign in already proves the account exists, so this only backfills
  // a missing profile row and must not block the modal if the request is slow.
  // Pass the token from this call: getSession() right after signInWithPassword
  // can wait forever on the same auth lock.
  void registerProfile(data.session.access_token).catch(() => {});
  return user;
}

/**
 * Google / GitHub OAuth. Supabase always creates the Auth user on first visit and
 * we cannot pass shouldCreateUser:false. Intent is stored so the app can reject
 * a brand-new account that arrived via the Sign In button.
 */
export async function signInWithOAuth(
  provider: "google" | "github",
  intent: OAuthIntent,
): Promise<void> {
  stashOAuthIntent(intent);
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: window.location.origin },
  });
  if (error) {
    sessionStorage.removeItem(OAUTH_INTENT_KEY);
    throw new Error(error.message);
  }
}

export type SignupResult =
  | { needsVerification: true; email: string }
  | { needsVerification: false; user: AuthUser };

export async function startSignup(
  name: string,
  email: string,
  password: string,
): Promise<SignupResult> {
  const trimmed = email.trim().toLowerCase();
  const issue = signupPasswordIssue(password, trimmed);
  if (issue) throw new Error(issue);
  const { data, error } = await supabase.auth.signUp({
    email: trimmed,
    password,
    options: { data: { name: name.trim() } },
  });
  if (error) throw new Error(error.message);

  // With email confirmation off, Supabase signs the user in right away.
  const user = toUser(data.session);
  if (!user || !data.session) return { needsVerification: true, email: trimmed };
  await registerProfile(data.session.access_token);
  return { needsVerification: false, user };
}

export async function verifySignupCode(email: string, code: string): Promise<AuthUser> {
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token: code.trim(),
    type: "signup",
  });
  if (error) throw new Error(error.message);
  const user = toUser(data.session);
  if (!user || !data.session) throw new Error("Verification failed.");
  await registerProfile(data.session.access_token);
  return user;
}

export async function resendVerificationCode(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({ type: "signup", email });
  if (error) throw new Error(error.message);
}
