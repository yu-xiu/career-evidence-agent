/** Acronyms that look wrong in title case. "pm" must not become "Pm". */
const ACRONYMS = new Set([
  "ai", "ml", "nlp", "llm", "ux", "ui", "qa", "hr", "it", "pm", "tpm", "em", "seo", "sre",
  "api", "sdk", "saas", "b2b", "b2c", "crm", "erp", "etl", "sql", "css", "html", "aws", "gcp",
  "ceo", "cto", "coo", "cfo", "vp", "swe", "sde", "qa", "rd",
]);

/** Words whose correct form is neither lower, title, nor upper case. */
const MIXED_CASE: Record<string, string> = {
  ios: "iOS",
  macos: "macOS",
  iphone: "iPhone",
  ipad: "iPad",
  javascript: "JavaScript",
  typescript: "TypeScript",
  postgresql: "PostgreSQL",
  devops: "DevOps",
  mlops: "MLOps",
};

/** Words that stay lowercase inside a title, unless they lead it. */
const MINOR = new Set([
  "a", "an", "and", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "per", "the",
  "to", "via", "with",
]);

/**
 * Capitalise a job title the user typed, without overriding capitalisation they chose.
 *
 * A word that already contains an uppercase letter is left exactly as typed, so "iOS",
 * "McKinsey" and a title that was already written properly all survive untouched. Only
 * all-lowercase words are rewritten, which is the case this exists for: someone types
 * "senior product manager, growth" and the result should not shout it back at them in
 * lowercase next to a headline set in 48px.
 */
export function titleCaseRole(input: string): string {
  const cleaned = input.trim().replace(/\s+/g, " ");
  if (!cleaned) return cleaned;

  let seenWord = false;
  return cleaned.replace(/[A-Za-z][A-Za-z'’]*/g, (word) => {
    const leading = !seenWord;
    seenWord = true;

    // The user capitalised this themselves. Their choice wins.
    if (word !== word.toLowerCase()) return word;

    if (MIXED_CASE[word]) return MIXED_CASE[word];
    if (ACRONYMS.has(word)) return word.toUpperCase();
    if (!leading && MINOR.has(word)) return word;
    return word[0].toUpperCase() + word.slice(1);
  });
}

/** Lowercase the first letter, unless the word is an acronym the model capitalised on purpose. */
function openLower(text: string): string {
  const first = text.split(/\s+/)[0] ?? "";
  if (first.length > 1 && first === first.toUpperCase()) return text;
  return text[0].toLowerCase() + text.slice(1);
}

/**
 * Turn a named blank into an instruction: "fallback condition" becomes "Fill in your
 * fallback condition".
 *
 * The model returns each blank as a bare noun phrase, which is right inside the sentence
 * and wrong in a list under it. On its own, "fallback condition" reads like the text to
 * type rather than a question about the person's own work, and someone following it
 * literally ends up with the prompt in their resume.
 */
export function asFillRequest(need: string): string {
  const text = openLower(need.trim().replace(/[.\s]+$/, ""));
  if (!text) return "";
  // These already carry their own determiner or ask a question, so "your" would double up.
  if (/^(what|which|how|who|whom|where|when|why|the|a|an|your|my|these|those)\b/i.test(text)) {
    return `Fill in ${text.replace(/^my\b/i, "your")}`;
  }
  return `Fill in your ${text}`;
}
