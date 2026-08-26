import type { ReactNode } from "react";
import { Mono } from "./Typography";

export function DemoChrome({
  eyebrow,
  padded = true,
  interactive = false,
  children,
}: {
  eyebrow: string;
  padded?: boolean;
  interactive?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="relative rounded-2xl border border-dashed border-primary/25 bg-muted/40 px-3 py-4 sm:px-6 sm:py-6"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 55% at 50% -10%, rgba(79,110,158,0.10), transparent 55%)",
      }}
    >
      <Mono className="absolute top-3 right-3 z-10 text-[10px] tracking-widest text-white px-2 py-1 rounded bg-[#4361ee]">
        DEMO
      </Mono>
      <div
        className={`bg-card rounded-xl overflow-hidden border border-border w-full min-w-0 -translate-y-0.5 ${
          interactive ? "" : "pointer-events-none select-none"
        }`}
        style={{
          boxShadow: "0 22px 50px rgba(26,31,54,0.16), 0 6px 16px rgba(26,31,54,0.08)",
        }}
      >
        <div className="border-b border-border px-3 sm:px-5 py-3 bg-secondary/60 flex items-center gap-2 min-w-0 pr-16">
          <div className="hidden sm:flex gap-1 shrink-0">
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
            <div className="w-2.5 h-2.5 rounded-full bg-border" />
          </div>
          <Mono className="text-[11px] text-muted-foreground truncate min-w-0 sm:ml-1">{eyebrow}</Mono>
        </div>
        <div className={padded ? "p-4 sm:p-5 min-h-[280px]" : "min-h-[200px]"}>{children}</div>
      </div>
    </div>
  );
}
