import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Display, Mono } from "./Typography";
import type { AuthUser } from "../lib/auth";
import type { Page } from "../types";
import type { AuthMode } from "./AuthModal";

const PUBLIC_LINKS: { label: string; id: Page }[] = [
  { label: "Features", id: "features" },
  { label: "Pricing", id: "pricing" },
];

const APP_LINKS: { label: string; id: Page }[] = [
  { label: "Analysis", id: "analysis" },
  { label: "Interview", id: "interview" },
  { label: "Experience", id: "memory" },
  { label: "Applied", id: "applied" },
];

const LINKS = [...PUBLIC_LINKS, ...APP_LINKS];

type NavProps = {
  page: Page;
  setPage: (p: Page) => void;
  user: AuthUser | null;
  onOpenAuth: (mode: AuthMode) => void;
  onSignOut: () => void;
};

const LINK_CLASS =
  "px-2 sm:px-3 py-1.5 text-[10px] sm:text-xs rounded transition-colors";
const LINK_STYLE = { fontFamily: "var(--font-mono)", letterSpacing: "0.07em" } as const;

export function Nav({ page, setPage, user, onOpenAuth, onSignOut }: NavProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [page]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: MouseEvent | TouchEvent) => {
      const node = menuRef.current;
      if (node && event.target instanceof Node && !node.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [open]);

  function linkClass(id: Page) {
    return `${LINK_CLASS} ${
      page === id
        ? "bg-primary/10 text-primary"
        : "text-muted-foreground hover:text-foreground hover:bg-muted"
    }`;
  }

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 bg-card border-b border-border pt-[env(safe-area-inset-top,0px)]"
      style={{ boxShadow: "0 1px 3px rgba(26,31,54,0.04)" }}
    >
      <div className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 h-[56px] grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <button
          type="button"
          onClick={() => setPage("landing")}
          className="flex items-center gap-2 shrink-0 min-w-0 justify-self-start h-8"
        >
          <img src="/logo-mark.png" alt="" className="w-8 h-8 shrink-0" />
          <Display className="hidden min-[420px]:flex font-bold text-[20px] sm:text-[26px] leading-none tracking-tight text-brand-ink items-center h-8">
            Da<span className="text-brand-accent">Resume</span>
          </Display>
          <Mono className="hidden sm:inline-flex text-[9px] tracking-widest px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-600 shrink-0">
            BETA
          </Mono>
        </button>

        {/* Mobile / tablet: Features + Pricing stay centered; app links live under More. */}
        <div className="flex lg:hidden items-center justify-center gap-0.5 min-w-0 justify-self-center">
          {PUBLIC_LINKS.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setPage(item.id)}
              className={linkClass(item.id)}
              style={LINK_STYLE}
            >
              {item.label.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="hidden lg:flex items-center justify-center gap-0.5 min-w-0 justify-self-center col-start-2">
          {LINKS.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setPage(item.id)}
              className={linkClass(item.id)}
              style={LINK_STYLE}
            >
              {item.label.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="hidden lg:flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 justify-self-end col-start-3">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => setPage("account")}
                className={`${linkClass("account")} max-w-[140px] truncate`}
                style={LINK_STYLE}
              >
                {user.name}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
                style={LINK_STYLE}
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
                style={LINK_STYLE}
              >
                SIGN IN
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="px-2.5 sm:px-3 py-1.5 text-[10px] sm:text-xs bg-brand-accent text-white hover:bg-brand-accent/90 rounded transition-colors font-medium"
                style={LINK_STYLE}
              >
                SIGN UP
              </button>
            </>
          )}
        </div>

        <div ref={menuRef} className="relative lg:hidden shrink-0 justify-self-end col-start-3">
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((current) => !current)}
            className="inline-flex items-center gap-0.5 px-2 py-1.5 text-[10px] rounded border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            style={LINK_STYLE}
          >
            MORE
            <ChevronDown size={12} className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div
              role="menu"
              className="absolute right-0 top-[calc(100%+6px)] z-50 w-44 rounded-lg border border-border bg-card py-1"
              style={{ boxShadow: "0 10px 28px rgba(26,31,54,0.12)" }}
            >
              {APP_LINKS.map((item) => (
                <button
                  type="button"
                  role="menuitem"
                  key={item.id}
                  onClick={() => setPage(item.id)}
                  className={`${linkClass(item.id)} w-full text-left rounded-none py-2.5 px-3 text-[10px]`}
                  style={LINK_STYLE}
                >
                  {item.label.toUpperCase()}
                </button>
              ))}
              <div className="my-1 border-t border-border" />
              {user ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setPage("account")}
                    className={`${linkClass("account")} w-full text-left rounded-none py-2.5 px-3 text-[10px]`}
                    style={LINK_STYLE}
                  >
                    ACCOUNT
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={onSignOut}
                    className="w-full text-left px-3 py-2.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    style={LINK_STYLE}
                  >
                    SIGN OUT
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onOpenAuth("signin");
                    }}
                    className="w-full text-left px-3 py-2.5 text-[10px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    style={LINK_STYLE}
                  >
                    SIGN IN
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onOpenAuth("signup");
                    }}
                    className="w-full text-left px-3 py-2.5 text-[10px] text-brand-accent hover:bg-muted transition-colors font-medium"
                    style={LINK_STYLE}
                  >
                    SIGN UP
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
