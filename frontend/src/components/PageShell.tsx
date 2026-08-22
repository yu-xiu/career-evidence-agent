import type { ReactNode } from "react";

export function PageShell({
  children,
  wide = true,
}: {
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-dvh w-full min-w-0 pt-[52px]">
      <div className={`w-full min-w-0 mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 sm:pb-24 ${wide ? "max-w-7xl" : "max-w-5xl"}`}>
        {children}
      </div>
    </div>
  );
}
