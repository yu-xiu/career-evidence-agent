import { Display, Mono } from "./Typography";
import type { AuthUser } from "../lib/auth";
import type { Page } from "../types";
import type { AuthMode } from "./AuthModal";

const LINKS: { label: string; id: Page }[] = [
  { label: "Features", id: "features" },
  { label: "Pricing", id: "pricing" },
  { label: "Analysis", id: "analysis" },
  { label: "Interview", id: "interview" },
  { label: "My Work", id: "memory" },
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
    <nav
      className="fixed top-0 left-0 right-0 z-50 bg-card border-b border-border"
      style={{ boxShadow: "0 1px 3px rgba(26,31,54,0.04)" }}
    >
      <div className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3 h-[56px]">
        <button
          type="button"
          onClick={() => setPage("landing")}
          className="flex items-center gap-2 shrink-0 justify-self-start h-8"
        >
          <img src="/logo-mark.png" alt="" className="w-8 h-8 shrink-0" />
          <Display className="font-bold text-[22px] sm:text-[26px] leading-none tracking-tight text-brand-ink flex items-center h-8">
            Da<span className="text-brand-accent">Resume</span>
          </Display>
        </button>

        <div className="flex items-center justify-center gap-0.5 min-w-0 justify-self-center overflow-x-auto">
          {LINKS.map((l) => (
            <button
              type="button"
              key={l.id}
              onClick={() => setPage(l.id)}
              className={`px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs rounded transition-colors ${
                page === l.id
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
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
              <Mono className="text-[10px] sm:text-xs text-muted-foreground hidden md:inline max-w-[140px] truncate">
                {user.name}
              </Mono>
              <button
                type="button"
                onClick={onSignOut}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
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
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
                style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.07em" }}
              >
                SIGN IN
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs bg-brand-accent text-white hover:bg-brand-accent/90 rounded transition-colors font-medium"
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
