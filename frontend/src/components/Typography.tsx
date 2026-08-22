import type { CSSProperties, ReactNode } from "react";

type TextProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
};

export function Display({ children, className = "", style, id }: TextProps) {
  return (
    <span id={id} style={{ fontFamily: "var(--font-display)", ...style }} className={className}>
      {children}
    </span>
  );
}

export function Mono({ children, className = "", style, id }: TextProps) {
  return (
    <span id={id} style={{ fontFamily: "var(--font-mono)", ...style }} className={className}>
      {children}
    </span>
  );
}
