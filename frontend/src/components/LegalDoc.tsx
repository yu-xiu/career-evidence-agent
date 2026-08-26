import type { MouseEvent, ReactNode } from "react";
import { pathFor } from "../lib/route";
import type { Page } from "../types";
import { Display, Mono } from "./Typography";
import { PageShell } from "./PageShell";

export function LegalDoc({
  eyebrow,
  title,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <PageShell>
      <div className="mb-10 min-w-0">
        <Mono className="text-[10px] text-muted-foreground tracking-widest block mb-3">{eyebrow}</Mono>
        <Display className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold block text-foreground">
          {title}
        </Display>
        <p className="text-sm text-muted-foreground mt-2">{updated}</p>
      </div>
      <div className="space-y-8 min-w-0 max-w-2xl">{children}</div>
    </PageShell>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2
        className="text-base font-semibold text-foreground mb-2"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {title}
      </h2>
      <div className="text-sm text-muted-foreground leading-relaxed space-y-3">{children}</div>
    </section>
  );
}

export function LegalLink({
  page,
  setPage,
  children,
}: {
  page: Page;
  setPage: (p: Page) => void;
  children: ReactNode;
}) {
  function go(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setPage(page);
  }

  return (
    <a
      href={pathFor({ page })}
      onClick={go}
      className="text-foreground underline underline-offset-4 decoration-border hover:text-primary"
    >
      {children}
    </a>
  );
}
