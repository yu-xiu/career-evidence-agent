import { STRENGTH_CONFIG } from "../data/sample";
import type { Strength } from "../types";

export function StrengthBadge({ strength }: { strength: Strength }) {
  const cfg = STRENGTH_CONFIG[strength];
  return (
    <span
      className="text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap leading-none font-medium"
      style={{ color: cfg.color, backgroundColor: cfg.bg, fontFamily: "var(--font-mono)" }}
    >
      {cfg.label}
    </span>
  );
}
