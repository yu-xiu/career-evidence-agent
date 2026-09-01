import type { MouseEvent } from "react";
import { pathFor } from "../lib/route";
import type { Page } from "../types";

type FooterProps = {
  page: Page;
  setPage: (p: Page) => void;
};

export function Footer({ page, setPage }: FooterProps) {
  const year = new Date().getFullYear();
  const link =
    "text-muted-foreground hover:text-foreground transition-colors underline underline-offset-4 decoration-border";

  function go(event: MouseEvent<HTMLAnchorElement>, next: Page) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setPage(next);
  }

  return (
    <footer className="w-full min-w-0 border-t border-border bg-card mt-auto">
      <div className="max-w-6xl mx-auto w-full min-w-0 px-5 sm:px-8 py-5 sm:py-6 flex flex-col items-center text-center gap-3 sm:flex-row sm:items-center sm:justify-between sm:text-left">
        <p className="text-xs text-muted-foreground">
          © {year} Darluwin AI Labs LLC. All rights reserved.
        </p>
        <nav className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs" aria-label="Legal">
          <a
            href={pathFor({ page: "terms" })}
            onClick={(event) => go(event, "terms")}
            className={page === "terms" ? "text-foreground" : link}
          >
            Terms
          </a>
          <a
            href={pathFor({ page: "privacy" })}
            onClick={(event) => go(event, "privacy")}
            className={page === "privacy" ? "text-foreground" : link}
          >
            Privacy
          </a>
          <a
            href={pathFor({ page: "contact" })}
            onClick={(event) => go(event, "contact")}
            className={page === "contact" ? "text-foreground" : link}
          >
            Contact
          </a>
        </nav>
        <p
          className="label-xs text-muted-foreground sm:tracking-widest"
          style={{ fontFamily: "var(--font-mono)" }}
        >
          DaResume is operated by Darluwin AI Labs LLC
        </p>
      </div>
    </footer>
  );
}
