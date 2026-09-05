/** Light or dark background. Stored on this browser, not on the account. */

export const APPEARANCE_KEY = "daresume.appearance";

export type Appearance = "light" | "dark";

export function readAppearance(): Appearance {
  try {
    const stored = localStorage.getItem(APPEARANCE_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // Private mode can throw. Stay on light.
  }
  return "light";
}

export function applyAppearance(next: Appearance): void {
  const root = document.documentElement;
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;
  try {
    localStorage.setItem(APPEARANCE_KEY, next);
  } catch {
    // Same as the read: a throw here must not block the class change.
  }
}
