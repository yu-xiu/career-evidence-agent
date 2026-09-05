import { useEffect, useRef, useState } from "react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Display, Mono } from "./Typography";
import type { AuthUser } from "../lib/auth";
import type { Page } from "../types";
import type { AuthMode } from "./AuthModal";
import { applyAppearance, readAppearance, type Appearance } from "../lib/theme";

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
  "px-2 sm:px-3 py-1.5 label-xs sm:text-xs rounded transition-colors";
const LINK_STYLE = { fontFamily: "var(--font-mono)", letterSpacing: "0.07em" } as const;

/** Menu rows are a touch target first, so they get real height instead of nav density. */
const MENU_ROW = "w-full text-left px-3.5 py-3 label-sm transition-colors";

/** Icon only. The label is the aria text, so it does not take a slot on the bar. */
function AppearanceToggle() {
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  const dark = appearance === "dark";

  return (
    <button
      type="button"
      onClick={() => {
        const next = dark ? "light" : "dark";
        applyAppearance(next);
        setAppearance(next);
      }}
      aria-label={dark ? "Switch to light background" : "Switch to dark background"}
      aria-pressed={dark}
      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
    >
      {dark ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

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

  function menuClass(id: Page) {
    return `${MENU_ROW} ${
      page === id ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
    }`;
  }

  function go(id: Page) {
    setOpen(false);
    setPage(id);
  }

  return (
    <nav
      className="fixed top-0 left-0 right-0 z-50 bg-card border-b border-border pt-[env(safe-area-inset-top,0px)]"
      style={{ boxShadow: "var(--card-shadow)" }}
    >
      <div className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 h-[56px] grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_1fr] items-center gap-2">
        <button
          type="button"
          onClick={() => setPage("landing")}
          className="flex items-center gap-2 shrink-0 min-w-0 justify-self-start h-8"
        >
          <img src="/logo-mark.png" alt="" className="w-8 h-8 shrink-0" />
          <Display className="flex font-bold text-[20px] sm:text-[26px] leading-none tracking-tight text-brand-ink items-center h-8">
            Da<span className="text-brand-accent">Resume</span>
          </Display>
          <Mono className="hidden sm:inline-flex text-[9px] tracking-widest px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-600 shrink-0">
            BETA
          </Mono>
        </button>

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
                className="px-2.5 sm:px-3 py-1.5 label-xs sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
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
                className="px-2.5 sm:px-3 py-1.5 label-xs sm:text-xs text-muted-foreground hover:text-foreground border border-border hover:bg-muted rounded transition-colors"
                style={LINK_STYLE}
              >
                SIGN IN
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("signup")}
                className="px-2.5 sm:px-3 py-1.5 label-xs sm:text-xs bg-brand-accent text-white hover:bg-brand-accent/90 rounded transition-colors font-medium"
                style={LINK_STYLE}
              >
                SIGN UP
              </button>
            </>
          )}
          <AppearanceToggle />
        </div>

        {/* Phone and tablet: sign up stays on the bar, because it is the one thing a first time
            visitor is here to do. Everything else, including the app pages, sits in the menu. */}
        <div
          ref={menuRef}
          className="relative flex lg:hidden items-center gap-1.5 shrink-0 justify-self-end"
        >
          {!user && (
            <button
              type="button"
              onClick={() => onOpenAuth("signup")}
              className="px-3.5 py-2 label-sm rounded-lg bg-brand-accent text-white font-medium active:scale-[0.98] transition-all"
              style={LINK_STYLE}
            >
              SIGN UP
            </button>
          )}
          <AppearanceToggle />
          <button
            type="button"
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((current) => !current)}
            className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
          {open && (
            <div
              className="fixed inset-x-0 bottom-0 top-[var(--nav-offset)] bg-foreground/15"
              onClick={() => setOpen(false)}
              aria-hidden
            />
          )}
          {open && (
            <div
              role="menu"
              className="absolute right-0 top-[calc(100%+8px)] z-50 w-52 max-h-[calc(100dvh-var(--nav-offset)-1.5rem)] overflow-y-auto rounded-xl border border-border bg-card py-1.5"
              style={{ boxShadow: "var(--card-shadow)" }}
            >
              {LINKS.map((item) => (
                <button
                  type="button"
                  role="menuitem"
                  key={item.id}
                  onClick={() => go(item.id)}
                  className={menuClass(item.id)}
                  style={LINK_STYLE}
                >
                  {item.label.toUpperCase()}
                </button>
              ))}
              <div className="my-1.5 border-t border-border" />
              {user ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => go("account")}
                    className={menuClass("account")}
                    style={LINK_STYLE}
                  >
                    ACCOUNT
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={onSignOut}
                    className={`${MENU_ROW} text-muted-foreground hover:bg-muted`}
                    style={LINK_STYLE}
                  >
                    SIGN OUT
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onOpenAuth("signin");
                  }}
                  className={`${MENU_ROW} text-foreground hover:bg-muted`}
                  style={LINK_STYLE}
                >
                  SIGN IN
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
