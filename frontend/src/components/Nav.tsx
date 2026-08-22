import { Display, Mono } from "./Typography";
import type { AuthUser } from "../lib/auth";
import type { Page } from "../types";
import type { AuthMode } from "./AuthModal";

const LINKS: { label: string; id: Page }[] = [
  { label: "Features", id: "features" },
  { label: "Analysis", id: "analysis" },
  { label: "Interview", id: "interview" },
  { label: "Memory", id: "memory" },
  { label: "Applied", id: "applied" },
];

type NavProps = {
  page: Page;
  setPage: (p: Page) => void;
  user: AuthUser | null;
  onOpenAuth: (mode: AuthMode) => void;
  onSignOut: () => void;
};

export function Nav({ page, setPage, user, onOpenAuth, onSignOut }: NavProps) {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-primary" style={{ boxShadow: "0 1px 0 rgba(255,255,255,0.1)" }}>
      <div className="max-w-7xl mx-auto w-full min-w-0 px-4 sm:px-6 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 h-[52px]">
        <button
          type="button"
          onClick={() => setPage("landing")}
          className="flex items-baseline gap-0.5 shrink-0 justify-self-start"
        >
          <Display className="font-bold text-base sm:text-lg tracking-tight text-white">DaResume</Display>
          <span className="text-white/60 text-lg leading-none" style={{ fontFamily: "var(--font-display)" }}>
            .
          </span>
        </button>

        <div className="flex items-center justify-center gap-0.5 min-w-0 justify-self-center">
          {LINKS.map((l) => (
            <button
              type="button"
              key={l.id}
              onClick={() => setPage(l.id)}
              className={`px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs rounded transition-colors ${
                page === l.id ? "bg-white/15 text-white" : "text-white/60 hover:text-white hover:bg-white/10"
              }`}
              style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
            >
              {l.label.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 justify-self-end">
          {user ? (
            <>
              <Mono className="text-[10px] sm:text-xs text-white/55 hidden md:inline max-w-[140px] truncate">
                {user.email}
              </Mono>
              <button
                type="button"
                onClick={onSignOut}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs text-white/70 hover:text-white border border-white/20 hover:bg-white/10 rounded transition-colors"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
              >
                SIGN OUT
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth("signin")}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs text-white/70 hover:text-white border border-white/20 hover:bg-white/10 rounded transition-colors"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
              >
                SIGN IN
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs bg-white text-primary hover:bg-white/90 rounded transition-colors font-medium"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
              >
                SIGN UP
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
