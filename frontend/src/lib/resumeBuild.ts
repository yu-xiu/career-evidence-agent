/**
 * Turning the rewrites a person kept into a resume they can download.
 *
 * Nothing in here writes a sentence. The new resume is the document they uploaded with the
 * kept lines swapped in, so the only words in the file that were not already theirs are
 * the ones they typed into the blanks themselves. That is the whole point: a generated
 * resume would be inventing experience, and a substituted one cannot.
 */

const PLACEHOLDER = /\[[^\]]+\]/g;

export type LinePart =
  | { blank: false; text: string }
  /** `index` counts blanks only, so it indexes the answers for this line. */
  | { blank: true; hint: string; index: number };

/** Split a rewrite into its literal text and its blanks, in reading order. */
export function splitLine(text: string): LinePart[] {
  const parts: LinePart[] = [];
  let cursor = 0;
  let blanks = 0;

  for (const match of text.matchAll(PLACEHOLDER)) {
    const at = match.index ?? 0;
    if (at > cursor) parts.push({ blank: false, text: text.slice(cursor, at) });
    parts.push({ blank: true, hint: match[0].slice(1, -1), index: blanks });
    blanks += 1;
    cursor = at + match[0].length;
  }
  if (cursor < text.length) parts.push({ blank: false, text: text.slice(cursor) });
  return parts;
}

/** The rewrite with the person's answers dropped in. An unanswered blank stays a blank. */
export function fillLine(text: string, answers: string[]): string {
  let index = 0;
  return text.replace(PLACEHOLDER, (bracket) => {
    const answer = (answers[index] ?? "").trim();
    index += 1;
    return answer || bracket;
  });
}

/** How many blanks are still unanswered in a filled line. */
export function openBlanks(text: string): number {
  return (text.match(PLACEHOLDER) ?? []).length;
}

/**
 * Letters and digits, lowercased, single spaced, with a map back to the original offsets.
 *
 * The quoted `before` line comes back through a model, so it can differ from the resume in
 * punctuation, casing, a bullet glyph, or where the line wrapped when the file was parsed.
 * Comparing only letters and digits makes the match survive all of that, and `at` is what
 * lets a hit in the compared string be spliced back into the real one.
 */
function canonical(text: string): { compared: string; at: number[] } {
  const word = /[\p{L}\p{N}]/u;
  let compared = "";
  const at: number[] = [];
  let space = true;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (word.test(char)) {
      compared += char.toLowerCase();
      at.push(i);
      space = false;
    } else if (!space) {
      compared += " ";
      at.push(i);
      space = true;
    }
  }
  if (compared.endsWith(" ")) {
    compared = compared.slice(0, -1);
    at.pop();
  }
  return { compared, at };
}

export type ResumeEdit = { before: string; after: string };

export type BuiltResume = {
  text: string;
  /** Kept lines that were found and replaced. */
  placed: number;
  /** Kept lines the resume text no longer contains, so they were left out. */
  missed: string[];
};

/** The uploaded resume with each kept line replaced by its rewrite. */
export function buildResume(resumeText: string, edits: ResumeEdit[]): BuiltResume {
  const source = canonical(resumeText);
  const spans: { start: number; end: number; after: string }[] = [];
  const missed: string[] = [];

  for (const edit of edits) {
    const needle = canonical(edit.before).compared;
    let span: { start: number; end: number } | null = null;

    // A resume can repeat a sentence, so walk the hits until one lands on text no other
    // kept line has already claimed.
    for (let from = 0; needle.length >= 8; ) {
      const hit = source.compared.indexOf(needle, from);
      if (hit === -1) break;
      const start = source.at[hit];
      let end = source.at[hit + needle.length - 1] + 1;
      // The span stops at the last letter, so a full stop the resume already had survives.
      // Swallow it when the rewrite brings its own, or the line ends in two.
      if (edit.after.endsWith(".") && resumeText[end] === ".") end += 1;
      if (!spans.some((other) => start < other.end && other.start < end)) {
        span = { start, end };
        break;
      }
      from = hit + 1;
    }

    if (!span) {
      missed.push(edit.before);
      continue;
    }
    spans.push({ ...span, after: edit.after });
  }

  // Back to front, so an earlier splice cannot move a later one's offsets.
  let text = resumeText;
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    text = text.slice(0, span.start) + span.after + text.slice(span.end);
  }
  return { text, placed: spans.length, missed };
}

/** A filename stem from the job title, e.g. "resume-senior-product-manager". */
export function resumeFileStem(role: string): string {
  const slug = role
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug ? `resume-${slug}` : "resume";
}

export function downloadTextFile(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Hand the resume to the browser's own print box, where Save as PDF lives.
 *
 * `html` is the templated page from `resumeToHtml`. A PDF library would be a truer download
 * button and a worse file: the fonts it ships cannot draw Chinese, and every line break
 * would be ours to guess. The print pipeline already has the fonts and the pagination.
 */
export function printResume(stem: string, html: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  // Chrome names the saved file after the top document, not the frame, so the tab title
  // is the only handle on it. Put it back as soon as the dialog closes.
  const pageTitle = document.title;
  document.title = stem;

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = pageTitle;
    frame.remove();
  };

  win.onafterprint = cleanup;
  const print = () => {
    win.focus();
    win.print();
  };
  // Wait for fonts and the one-page scale script, otherwise the print box sees the tall layout.
  const fonts = doc.fonts?.ready ?? Promise.resolve();
  void fonts.then(() => window.setTimeout(print, 160));
  window.setTimeout(cleanup, 60_000);
}
