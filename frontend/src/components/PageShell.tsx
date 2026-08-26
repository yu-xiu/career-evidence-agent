import type { ReactNode } from "react";

export function PageShell({
  children,
  wide = true,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-dvh w-full min-w-0 pt-[var(--nav-offset)]">
      <div className={`w-full min-w-0 mx-auto px-5 sm:px-8 pt-10 sm:pt-16 pb-16 sm:pb-24 ${wide ? "max-w-6xl" : "max-w-5xl"}`}>
        {children}
      </div>
    </div>
  );
}
