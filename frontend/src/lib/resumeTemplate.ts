/**
 * Lays the person's own words onto the Canva resume in `frontend/public/resume-template.pdf`:
 * Inter name, Poppins section titles, gold rules, dates on the right.
 */

export type ResumeLayout = {
  name: string;
  /** Job title under the name, e.g. PROCESS ENGINEER. Empty when the resume never stated one. */
  headline: string;
  contact: string[];
  sections: ResumeSection[];
  /** True when at least one real section heading was found. */
  structured: boolean;
};

export type ResumeSection = {
  title: string;
  blocks: ResumeBlock[];
};

export type ResumeBlock =
  | { kind: "role"; heading: string; dates: string; bullets: string[]; notes: string[] }
  | { kind: "para"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "skillGroups"; groups: SkillGroup[] };

export type SkillGroup = { label: string; items: string[] };

const SECTION_EN = new Set([
  "experience",
  "work experience",
  "professional experience",
  "employment",
  "relevant experience",
  "education",
  "academic background",
  "skills",
  "technical skills",
  "professional skills",
  "core skills",
  "skills and tools",
  "projects",
  "selected projects",
  "selected work",
  "personal projects",
  "summary",
  "profile",
  "objective",
  "professional summary",
  "about",
  "additional information",
  "additional info",
  "certifications",
  "certification",
  "awards",
  "honors",
  "honors and awards",
  "publications",
  "languages",
  "language",
  "links",
  "link",
  "profiles",
  "online",
  "contact",
  "website",
  "websites",
  "interests",
  "volunteer",
  "volunteering",
  "volunteer experience",
  "leadership",
  "activities",
  "coursework",
  "relevant coursework",
  "research",
  "teaching",
]);

const SECTION_CN =
  /^(工作经历|工作经验|实习经历|相关经历|教育背景|教育经历|教育|学历|项目经历|项目经验|项目|专业技能|技能特长|技能|个人简介|自我评价|个人总结|补充信息|其他信息|证书|资格证书|获奖|荣誉|论文|发表|语言|志愿|志愿者经历|校园经历|社团|兴趣)$/;

const SCHOOL =
  /university|college|institute|school|academy|polytechnic|universit|conservatory|colegio|escuela|instituto|universidad|大学|学院|学校|研究所/i;
const DEGREE =
  /\b(?:b\.?a\.?|b\.?s\.?|b\.?eng|m\.?s\.?|m\.?a\.?|m\.?eng|mba|ph\.?d\.?|ed\.?d\.?|j\.?d\.?|bachelor|master|doctor|degree|文凭|学士|硕士|博士)\b/i;

/** Glyphs PDFs and Word actually emit, including the private-use dingbat Word uses for a bullet. */
const BULLET =
  /^\s*(?:[\u2022\u2023\u25E6\u2043\u2219\u00B7\u2024\u25AA\u25AB\u25CF\u25CB\u25A0\uF0B7\uF0A7\uF0D8•●○▪‣·∙■□►▸➢⦿◉*]|[–—-])\s*/;
const NUMBERED = /^\s*\d+[.)]\s+/;
const YEAR = /(?:19|20)\d{2}/;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{4}/;
const URLISH =
  /(?:https?:\/\/|www\.|(?:linkedin|github|gitlab|behance|dribbble|medium|stackoverflow)\.[a-z.]+\/)/i;
const ACTION =
  /^(?:Led|Built|Developed|Designed|Managed|Created|Implemented|Launched|Owned|Drove|Improved|Increased|Reduced|Collaborated|Partnered|Wrote|Defined|Shipped|Ran|Conducted|Analyzed|Architected|Deployed|Maintained|Optimized|Established|Spearheaded|Directed|Coordinated|Supported|Assisted|Worked|Helped|Participated|Delivered|Introduced|Migrated|Scaled|Mentored|Trained|Researched|Presented|Negotiated|Awarded|Responsible)\b/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export type ResumeMarks = {
  /** Original lines that still have an open suggestion. */
  pending: string[];
  /** Rewritten lines already swapped in. */
  kept: string[];
};

function folded(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function sameLine(a: string, b: string): boolean {
  const x = folded(a);
  const y = folded(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length >= 12 && y.includes(x)) return true;
  if (y.length >= 12 && x.includes(y)) return true;
  return false;
}

type PaintCtx = { marks?: ResumeMarks; focused: boolean };

function paint(text: string, ctx: PaintCtx): string {
  const html = escapeHtml(text);
  if (!ctx.marks) return html;
  if (ctx.marks.kept.some((line) => sameLine(line, text))) {
    return `<mark class="resume-kept">${html}</mark>`;
  }
  if (ctx.marks.pending.some((line) => sameLine(line, text))) {
    const id = ctx.focused ? "" : ' id="resume-focus"';
    ctx.focused = true;
    return `<mark class="resume-pending"${id}>${html}</mark>`;
  }
  return html;
}

function sectionKind(title: string): "experience" | "education" | "skills" | "additional" | "other" {
  const t = title.trim().toLowerCase().replace(/[:：]+$/, "");
  if (/education|academic|教育|学历/.test(t)) return "education";
  if (/skill|技能|language|语言/.test(t)) return "skills";
  if (/additional|补充|其他信息/.test(t)) return "additional";
  if (/experience|employment|project|volunteer|leadership|工作|实习|项目|志愿/.test(t)) {
    return "experience";
  }
  return "other";
}

function isSectionTitle(line: string): boolean {
  const t = line.trim().replace(/[:：]+$/, "");
  if (t.length < 2 || t.length > 40) return false;
  if (SECTION_EN.has(t.toLowerCase())) return true;
  if (SECTION_CN.test(t)) return true;
  return false;
}

function isBullet(line: string): boolean {
  return BULLET.test(line) || NUMBERED.test(line);
}

function stripBullet(line: string): string {
  return line
    .replace(NUMBERED, "")
    .replace(BULLET, "")
    .replace(/^[\s\u2212\u2010\u2011\u2012\u2013\u2014\u2015-]+(?:\s+|(?=\p{L}))/u, "")
    .trim();
}

/** Keep Spanish acute accents on the letter. Do not leave a separate apostrophe-like mark. */
function keepSpanishMarks(text: string): string {
  const acute: Record<string, string> = {
    a: "á",
    e: "é",
    i: "í",
    o: "ó",
    u: "ú",
    A: "Á",
    E: "É",
    I: "Í",
    O: "Ó",
    U: "Ú",
  };
  return text
    .normalize("NFC")
    .replace(/([AaEeIiOoUu])[\u00B4\u0301\u02CA]/g, (whole, vowel: string) => acute[vowel] ?? whole)
    .replace(/([Nn])[\u0303\u02DC]/g, (_whole, letter: string) => (letter === "N" ? "Ñ" : "ñ"));
}

/** One extracted line can carry two bullets jammed together. */
function splitInlineBullets(line: string): string[] {
  const t = line.trim();
  if (!t) return [];
  if (/[\u2022•●▪‣]/.test(t.slice(1))) {
    return t
      .split(/\s*[\u2022•●▪‣]\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
  }
  return [t];
}

function isLinkish(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 120) return false;
  if (EMAIL.test(t) || URLISH.test(t)) return true;
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#][^\s]*)?$/i.test(t);
}

function isLocationLine(line: string): boolean {
  const t = line.trim();
  if (t.length < 4 || t.length > 60) return false;
  if (YEAR.test(t) || DEGREE.test(t) || SCHOOL.test(t) || isLinkish(t)) return false;
  return /^[\p{L} .'-]+,\s*[\p{L} .'-]+$/u.test(t);
}

function isContactLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 180) return false;
  if (isLinkish(t)) return true;
  const parts = t.split(/\s*[|·•,，]\s*/);
  if (parts.length >= 2 && parts.some((p) => EMAIL.test(p) || URLISH.test(p) || PHONE.test(p) || isLinkish(p))) {
    return true;
  }
  return PHONE.test(t) && t.length < 40;
}

const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE_POINT = `(?:${MONTH}\\.?\\s+)?(?:19|20)\\d{2}`;
const DATE_SPAN = new RegExp(
  `^(?:${DATE_POINT})\\s*[-–—]\\s*(?:${DATE_POINT}|present|now|current|至今|现在)$`,
  "i",
);

function looksLikeDates(text: string): boolean {
  const t = text.trim();
  if (!YEAR.test(t) || t.length > 42) return false;
  if (DATE_SPAN.test(t)) return true;
  if (/(?:[-–—]|to|until|present|now|current|至今|现在)/i.test(t)) return true;
  return new RegExp(`^(?:${MONTH}\\.?\\s+)?(?:19|20)\\d{2}$`, "i").test(t);
}

function onlyDates(line: string): boolean {
  if (!looksLikeDates(line)) return false;
  const rest = line
    .replace(/(?:19|20)\d{2}/g, "")
    .replace(
      /jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?/gi,
      "",
    )
    .replace(/\b(?:to|until|present|now|current|至今|现在)\b/gi, "")
    .replace(/[-–—().,]/g, " ")
    .trim();
  return rest.length < 8;
}

function splitRoleAndDates(line: string): { heading: string; dates: string } {
  const t = line.trim();
  const byBars = t.split(/\s+[|·]\s+/);
  if (byBars.length >= 2 && looksLikeDates(byBars[byBars.length - 1] ?? "")) {
    return { heading: byBars.slice(0, -1).join(" · "), dates: byBars[byBars.length - 1] ?? "" };
  }
  const spaced = t.match(/^(.*?)(?:\s{2,}|\t+)(\(?\s*(?:19|20)\d{2}.*)$/);
  if (spaced && looksLikeDates(spaced[2] ?? "")) {
    return { heading: spaced[1].trim(), dates: spaced[2].trim() };
  }
  const range = t.match(
    new RegExp(
      `^(.*?)(?:\\s{2,}|\\t+|\\s+[|·]\\s+|[\\s,]+)(${DATE_POINT}\\s*[-–—]\\s*(?:${DATE_POINT}|present|now|current|至今|现在))$`,
      "i",
    ),
  );
  if (range && range[1] && range[1].trim().length > 2) {
    return { heading: range[1].trim().replace(/[|,]$/, ""), dates: range[2].trim() };
  }
  const yearOnly = t.match(
    new RegExp(
      `^(.*?)(?:\\s{2,}|\\t+|\\s+[|·]\\s+)((?:${MONTH}\\.?\\s+)?(?:19|20)\\d{2})$`,
      "i",
    ),
  );
  if (yearOnly && yearOnly[1] && yearOnly[1].trim().length > 2) {
    return { heading: yearOnly[1].trim().replace(/[|,]$/, ""), dates: yearOnly[2].trim() };
  }
  return { heading: t, dates: "" };
}

function isRoleLine(line: string): boolean {
  const t = line.trim();
  if (!t || isBullet(t) || isSectionTitle(t) || isContactLine(t)) return false;
  if (t.length > 120) return false;
  if (looksLikeDates(t)) return true;
  const parts = t.split(/\s+[|·]\s+/);
  return parts.length >= 2 && parts.every((p) => p.length < 50) && t.length < 90;
}

function isSchoolLine(line: string): boolean {
  const t = line.trim();
  if (!t || isBullet(t) || t.length > 110) return false;
  if (SCHOOL.test(t)) return true;
  if (DEGREE.test(t) && YEAR.test(t)) return true;
  return false;
}

function isExperienceBullet(line: string): boolean {
  const t = stripBullet(line);
  if (t.length < 20) return false;
  if (isBullet(line)) return true;
  if (ACTION.test(t)) return true;
  return false;
}

function endsThought(text: string): boolean {
  return /[.!?。！？:：]$/.test(text.trim());
}

function startsLower(text: string): boolean {
  return /^[\p{Ll}]/u.test(text.trim());
}

function isSkillish(line: string): boolean {
  return (line.match(/,/g) ?? []).length >= 2 && line.trim().length < 80;
}

const SKILL_ATOM =
  /^(c\+\+|c#|r|go|sql|python|java|javascript|typescript|matlab|excel|aws|azure|gcp|git|docker|html|css|react|node\.?js|linux|windows|spanish|english|french|german|chinese|mandarin|aspen|autocad|solidworks)$/i;

function looksLikeSkillCategory(line: string): boolean {
  const t = stripBullet(line);
  if (t.length > 42 || /[,;，、]/.test(t) || YEAR.test(t) || SKILL_ATOM.test(t)) return false;
  if (/skills?|tools?|languages?|software|frameworks?|libraries|cloud|databases?|methods?|platforms?/i.test(t)) {
    return true;
  }
  const words = t.split(/\s+/);
  return words.length >= 2 && words.length <= 5;
}

function parseSkillGroup(raw: string): SkillGroup {
  const t = stripBullet(raw);
  const labeled = t.match(/^([^:]{1,40}):\s*(.*)$/);
  if (labeled) {
    const items = labeled[2]
      .split(/[,;，、]/)
      .map((s) => s.trim())
      .filter(Boolean);
    return { label: labeled[1].trim(), items };
  }
  if (looksLikeSkillCategory(t)) return { label: t.replace(/[:：]+$/, ""), items: [] };
  return {
    label: "",
    items: t
      .split(/[,;，、]/)
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

function pushSkillGroup(blocks: ResumeBlock[], group: SkillGroup) {
  if (!group.label && !group.items.length) return;
  const last = blocks[blocks.length - 1];
  if (last?.kind === "skillGroups") {
    const prev = last.groups[last.groups.length - 1];
    if (!group.label && prev && !prev.label) {
      prev.items.push(...group.items);
      return;
    }
    if (!group.label && prev && prev.label && !prev.items.length) {
      prev.items.push(...group.items);
      return;
    }
    last.groups.push(group);
    return;
  }
  blocks.push({ kind: "skillGroups", groups: [group] });
}

/** Join PDF wrap breaks so a bullet that landed on two lines becomes one sentence. */
function coalesce(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\u00a0/g, " ").replace(/[ \t]+$/g, "");
    if (!line.trim()) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    const prev = out[out.length - 1];
    const wrap =
      Boolean(prev) &&
      prev !== "" &&
      !isSectionTitle(line) &&
      !isBullet(line) &&
      !isRoleLine(line) &&
      !isContactLine(line) &&
      !isSchoolLine(line) &&
      !isSectionTitle(prev) &&
      !isRoleLine(prev) &&
      !isContactLine(prev) &&
      !isSchoolLine(prev) &&
      !DEGREE.test(line);
    if (wrap && !isBullet(prev) && startsLower(line) && !isSkillish(prev)) {
      out[out.length - 1] = `${prev.replace(/\s+$/, "")} ${line.trim()}`;
      continue;
    }
    if (wrap && isBullet(prev) && !endsThought(prev) && line.trim().length < 90) {
      out[out.length - 1] = `${prev.replace(/\s+$/, "")} ${line.trim()}`;
      continue;
    }
    out.push(line.trimEnd());
  }
  while (out.length && out[0] === "") out.shift();
  while (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

function pushBullet(blocks: ResumeBlock[], text: string) {
  const t = stripBullet(text);
  if (!t) return;
  const last = blocks[blocks.length - 1];
  if (last?.kind === "role") last.bullets.push(t);
  else if (last?.kind === "list") last.items.push(t);
  else blocks.push({ kind: "list", items: [t] });
}

function openRole(blocks: ResumeBlock[], line: string) {
  const last = blocks[blocks.length - 1];
  if (last?.kind === "role" && !last.dates && onlyDates(line)) {
    last.dates = line.trim();
    return;
  }
  const { heading, dates } = splitRoleAndDates(line);
  blocks.push({ kind: "role", heading, dates, bullets: [], notes: [] });
}

export function layoutResume(text: string): ResumeLayout {
  const lines = coalesce(keepSpanishMarks(text).replace(/\r\n/g, "\n").split("\n"));
  const layout: ResumeLayout = {
    name: "",
    headline: "",
    contact: [],
    sections: [],
    structured: false,
  };

  let i = 0;
  while (i < lines.length && !isSectionTitle(lines[i] ?? "") && !isBullet(lines[i] ?? "")) {
    const line = (lines[i] ?? "").trim();
    if (!line) {
      i += 1;
      continue;
    }
    if (isContactLine(line) || isLinkish(line) || isLocationLine(line)) {
      layout.contact.push(
        ...line
          .split(/\s*[|·•]\s*/)
          .map((p) => p.trim())
          .filter(Boolean),
      );
      i += 1;
      continue;
    }
    if (!layout.name && line.length <= 60 && !YEAR.test(line)) {
      layout.name = line;
      i += 1;
      continue;
    }
    if (
      layout.name &&
      !layout.headline &&
      line.length <= 80 &&
      !YEAR.test(line) &&
      !isContactLine(line) &&
      !isLinkish(line)
    ) {
      layout.headline = line;
      i += 1;
      continue;
    }
    break;
  }

  let current: ResumeSection = { title: "", blocks: [] };

  for (; i < lines.length; i += 1) {
    const raw = (lines[i] ?? "").trim();
    if (!raw) continue;

    if (isSectionTitle(raw)) {
      if (current.title || current.blocks.length) layout.sections.push(current);
      current = { title: raw.replace(/[:：]+$/, "").trim(), blocks: [] };
      layout.structured = true;
      continue;
    }

    const kind = sectionKind(current.title);
    const last = current.blocks[current.blocks.length - 1];

    if (kind === "education") {
      if (onlyDates(raw) && last?.kind === "role") {
        last.dates = last.dates || raw;
        continue;
      }
      if (SCHOOL.test(raw)) {
        if (last?.kind === "role" && DEGREE.test(last.heading) && !SCHOOL.test(last.heading)) {
          last.notes = [last.heading, ...last.notes];
          const next = splitRoleAndDates(raw);
          last.heading = next.heading;
          if (next.dates) last.dates = last.dates || next.dates;
          continue;
        }
        openRole(current.blocks, raw);
        continue;
      }
      if (last?.kind === "role") {
        last.notes.push(stripBullet(raw));
        continue;
      }
      if (raw.length < 90) {
        openRole(current.blocks, raw);
        continue;
      }
      current.blocks.push({ kind: "para", text: raw });
      continue;
    }

    if (kind === "skills") {
      pushSkillGroup(current.blocks, parseSkillGroup(raw));
      continue;
    }

    if (kind === "additional") {
      pushBullet(current.blocks, stripBullet(raw));
      continue;
    }

    const pieces = isBullet(raw) ? splitInlineBullets(stripBullet(raw)) : [raw];
    for (const piece of pieces) {
      const line = piece.trim();
      if (!line) continue;
      const lastBlock = current.blocks[current.blocks.length - 1];

      if (isBullet(raw) || (lastBlock?.kind === "role" && isExperienceBullet(line))) {
        pushBullet(current.blocks, stripBullet(line));
        continue;
      }

      if (isRoleLine(line) || (line.length < 100 && isBullet(lines[i + 1] ?? ""))) {
        openRole(current.blocks, line);
        continue;
      }

      // Inside a job, leftover lines are bullets even when the PDF dropped the glyph.
      if (lastBlock?.kind === "role") {
        pushBullet(current.blocks, stripBullet(line));
        continue;
      }

      current.blocks.push({ kind: "para", text: line });
    }
  }

  if (current.title || current.blocks.length) layout.sections.push(current);
  if (!layout.name) {
    const first = lines.find((l) => l.trim());
    layout.name = first?.trim() ?? "";
  }
  harvestHeaderLinks(layout);
  for (const section of layout.sections) {
    pullDatesRight(section.blocks);
    if (sectionKind(section.title) === "education") normalizeEducation(section.blocks);
    pullDatesRight(section.blocks);
  }
  return layout;
}

function contactKey(text: string): string {
  return text.trim().toLowerCase().replace(/\/+$/, "");
}

function takeLinkItems(blocks: ResumeBlock[]): string[] {
  const found: string[] = [];
  for (const block of blocks) {
    const lines =
      block.kind === "list"
        ? block.items
        : block.kind === "para"
          ? [block.text]
          : block.kind === "skillGroups"
            ? block.groups.flatMap((g) => [g.label, ...g.items])
            : [];
    for (const line of lines) {
      for (const part of line.split(/\s*[|·•]\s*/)) {
        const bit = part.trim();
        if (bit && (isLinkish(bit) || EMAIL.test(bit))) found.push(bit);
      }
    }
  }
  return found;
}

function dropHarvestedLinks(blocks: ResumeBlock[]): ResumeBlock[] {
  const out: ResumeBlock[] = [];
  for (const block of blocks) {
    if (block.kind === "para") {
      if (isLinkish(block.text) || EMAIL.test(block.text)) continue;
      out.push(block);
      continue;
    }
    if (block.kind === "list") {
      const items = block.items.filter((item) => !isLinkish(item) && !EMAIL.test(item));
      if (items.length) out.push({ kind: "list", items });
      continue;
    }
    out.push(block);
  }
  return out;
}

/** Keep URLs in the header even when the PDF parked them in a Links block or leftover lines. */
function harvestHeaderLinks(layout: ResumeLayout) {
  const seen = new Set(layout.contact.map(contactKey));
  const add = (value: string) => {
    const key = contactKey(value);
    if (!key || seen.has(key)) return;
    seen.add(key);
    layout.contact.push(value.trim());
  };

  const kept: ResumeSection[] = [];
  for (const section of layout.sections) {
    const title = section.title.trim().toLowerCase();
    const linkSection = /^(links?|profiles?|online|contact|websites?|网址|链接|联系方式)$/.test(title);
    if (linkSection || !section.title) {
      for (const item of takeLinkItems(section.blocks)) add(item);
      if (linkSection) continue;
      const rest = dropHarvestedLinks(section.blocks);
      if (!rest.length) continue;
      kept.push({ ...section, blocks: rest });
      continue;
    }
    kept.push(section);
  }
  layout.sections = kept;
}

/** Pull every date range onto the right edge of its role row. */
function pullDatesRight(blocks: ResumeBlock[]) {
  for (const block of blocks) {
    if (block.kind !== "role") continue;
    if (!block.dates) {
      const fromHeading = splitRoleAndDates(block.heading);
      if (fromHeading.dates) {
        block.heading = fromHeading.heading;
        block.dates = fromHeading.dates;
      }
    }
    const kept: string[] = [];
    for (const note of block.notes) {
      if (onlyDates(note)) {
        if (!block.dates) block.dates = note.trim();
        continue;
      }
      const split = splitRoleAndDates(note);
      if (split.dates && split.heading && split.heading !== note) {
        if (!block.dates) block.dates = split.dates;
        kept.push(split.heading);
        continue;
      }
      kept.push(note);
    }
    block.notes = kept;
  }
}

/** School on the heading line, major underneath and not bold. */
function normalizeEducation(blocks: ResumeBlock[]) {
  for (const block of blocks) {
    if (block.kind !== "role") continue;
    const schoolNote = block.notes.find((n) => SCHOOL.test(n) && !DEGREE.test(n));
    if (schoolNote && DEGREE.test(block.heading) && !SCHOOL.test(block.heading)) {
      block.notes = [block.heading, ...block.notes.filter((n) => n !== schoolNote)];
      block.heading = schoolNote;
    }
    if (SCHOOL.test(block.heading) && DEGREE.test(block.heading)) {
      const parts = block.heading.split(/\s*,\s*/);
      const schoolPart = parts.find((p) => SCHOOL.test(p));
      const degreePart = parts.find((p) => DEGREE.test(p) && p !== schoolPart);
      if (schoolPart && degreePart) {
        block.heading = schoolPart;
        if (!block.notes.includes(degreePart)) block.notes.unshift(degreePart);
      }
    }
  }
}

export const RESUME_SHEET_CSS = `
@page { size: letter; margin: 0.5in; }
html, body { margin: 0; padding: 0; background: #eee; color: #111; }
.resume-page {
  width: 8.5in;
  min-height: 11in;
  margin: 0 auto;
  padding: 0.5in;
  box-sizing: border-box;
  background: #fff;
  overflow: hidden;
}
@media print {
  html, body { background: #fff; }
  .resume-page { width: auto; min-height: 0; margin: 0; padding: 0; overflow: visible; }
  .fit-note { display: none !important; }
}
.fit-note {
  display: none;
  font-family: Inter, sans-serif;
  font-size: 9pt;
  color: #6b7280;
  margin: 0 0 8pt;
  line-height: 1.35;
}
body.resume-shrunk:not(.resume-over) .fit-note.shrunk { display: block; }
body.resume-over .fit-note.over { display: block; }
.resume-sheet {
  --gold: #c4a35a;
  font-family: Inter, "PingFang SC", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif;
  color: #111;
  font-size: 10pt;
  line-height: 1.32;
  transform-origin: top left;
}
.resume-sheet .name {
  font-family: Inter, sans-serif;
  font-size: 18pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-align: left;
  line-height: 1.15;
  margin: 0;
  text-transform: none;
}
.resume-sheet .headline {
  font-family: Poppins, Inter, sans-serif;
  font-size: 10.5pt;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: none;
  margin: 2pt 0 4pt;
}
.resume-sheet .contact {
  font-size: 9pt;
  color: #222;
  margin: 0 0 6pt;
  line-height: 1.35;
}
.resume-sheet .contact a { color: inherit; text-decoration: underline; }
.resume-sheet .rule {
  height: 0;
  border: 0;
  border-top: 2.5pt solid var(--gold);
  margin: 0 0 10pt;
}
.resume-sheet .sec {
  font-family: Poppins, Inter, sans-serif;
  font-size: 10pt;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  margin: 7pt 0 0;
}
.resume-sheet .sec-rule {
  height: 0;
  border: 0;
  border-top: 1pt solid var(--gold);
  margin: 2pt 0 4pt;
}
.resume-sheet .role {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 16pt;
  width: 100%;
  margin-top: 4pt;
}
.resume-sheet .role-h {
  font-weight: 600;
  font-size: 10pt;
  flex: 1;
  min-width: 0;
}
.resume-sheet .role-d {
  font-weight: 600;
  font-size: 10pt;
  white-space: nowrap;
  margin-left: auto;
  text-align: right;
  flex-shrink: 0;
}
.resume-sheet .note {
  margin: 0;
  font-size: 10pt;
  font-weight: 400;
  color: #222;
}
.resume-sheet ul {
  list-style: none;
  margin: 3pt 0 1pt;
  padding: 0 0 0 12pt;
}
.resume-sheet li {
  position: relative;
  margin: 0 0 2.5pt;
  padding: 0;
  line-height: 1.32;
}
.resume-sheet li:last-child { margin-bottom: 0; }
.resume-sheet li::before {
  content: "•";
  position: absolute;
  left: -11pt;
  top: 0;
  font-size: 10pt;
  line-height: 1.32;
}
.resume-sheet p { margin: 0 0 4pt; }
.resume-sheet .skill-block {
  display: flex;
  flex-direction: column;
  gap: 3pt;
}
.resume-sheet .skill-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0;
  row-gap: 1pt;
  font-size: 9.5pt;
  line-height: 1.35;
}
.resume-sheet .skill-cat {
  font-weight: 700;
  margin-right: 6pt;
}
.resume-sheet .skill-line span:not(.skill-cat):not(:last-child)::after {
  content: "  ·  ";
  font-weight: 400;
}
.resume-sheet .labeled strong { font-weight: 700; }
mark.resume-pending {
  background: #fef3c7;
  color: inherit;
  padding: 0 0.12em;
  box-decoration-break: clone;
}
mark.resume-kept {
  background: #d1fae5;
  color: inherit;
  padding: 0 0.12em;
  box-decoration-break: clone;
}
@media print {
  mark.resume-pending, mark.resume-kept { background: none; padding: 0; }
}
`;

/** Landing demo: fill the preview frame at UI type size, not a shrunken letter page. */
const DEMO_SHEET_CSS = `
html, body { width: 100%; height: 100%; }
body {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
}
.fit-note { display: none !important; }
.resume-page {
  width: 100%;
  max-width: 100%;
  min-height: 0;
  height: auto;
  margin: 0;
  padding: 28px 32px;
  overflow: hidden;
}
.resume-sheet {
  font-size: 15px;
  line-height: 1.45;
  transform: none !important;
  zoom: 1 !important;
}
.resume-sheet .name { font-size: 22px; letter-spacing: 0.01em; }
.resume-sheet .headline { font-size: 15px; margin: 4px 0 8px; }
.resume-sheet .contact { font-size: 13px; margin: 0 0 10px; }
.resume-sheet .rule { margin: 0 0 14px; }
.resume-sheet .sec { font-size: 13px; margin: 12px 0 0; }
.resume-sheet .sec-rule { margin: 4px 0 8px; }
.resume-sheet .role { gap: 12px; margin-top: 8px; }
.resume-sheet .role-h,
.resume-sheet .role-d,
.resume-sheet .note,
.resume-sheet li,
.resume-sheet li::before { font-size: 15px; }
.resume-sheet .note { margin: 2px 0; }
.resume-sheet ul { margin: 6px 0 2px; padding: 0 0 0 16px; }
.resume-sheet li { margin: 0 0 4px; line-height: 1.45; }
.resume-sheet li::before { left: -14px; line-height: 1.45; }
.resume-sheet .skill-line { font-size: 14px; line-height: 1.45; }
`;

const FIT_SCRIPT = `
(function () {
  function innerHeightPx() {
    var probe = document.createElement("div");
    probe.style.cssText = "position:absolute;left:-9999px;height:10in";
    document.body.appendChild(probe);
    var h = probe.offsetHeight;
    probe.remove();
    return h;
  }
  function fit() {
    var sheet = document.querySelector(".resume-sheet");
    var host = document.querySelector(".resume-page");
    if (!sheet || !host) return;
    sheet.style.transform = "none";
    sheet.style.zoom = "1";
    document.body.classList.remove("resume-shrunk", "resume-over");
    var max = innerHeightPx();
    var h = sheet.scrollHeight;
    if (h > max + 1) {
      var scale = Math.max(0.78, max / h);
      sheet.style.zoom = String(scale);
      if (!sheet.style.zoom) {
        sheet.style.transform = "scale(" + scale + ")";
      }
      document.body.classList.add("resume-shrunk");
      if (h * scale > max + 2) {
        document.body.classList.add("resume-over");
        host.style.overflow = "visible";
      }
    }
    var focus = document.getElementById("resume-focus");
    // scrollIntoView also scrolls ancestor frames, so a landing-page demo would yank
    // the window down to this iframe. Skip when the host asked us not to.
    if (focus && document.body.getAttribute("data-scroll-focus") !== "off") {
      focus.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { fit(); setTimeout(fit, 80); });
  } else {
    fit();
  }
  window.addEventListener("load", fit);
})();
`;

function renderLabeledItem(text: string, ctx: PaintCtx): string {
  const match = text.match(/^([^:]{2,40}):\s*(.+)$/);
  if (match) {
    return `<li class="labeled"><strong>${escapeHtml(match[1])}:</strong> ${paint(match[2], ctx)}</li>`;
  }
  return `<li>${paint(text, ctx)}</li>`;
}

function renderSkillGroups(groups: SkillGroup[]): string {
  if (!groups.length) return "";
  const rows = groups
    .filter((g) => g.label || g.items.length)
    .map((g) => {
      const label = g.label ? `<span class="skill-cat">${escapeHtml(g.label)}:</span>` : "";
      const items = g.items.map((s) => `<span>${escapeHtml(s)}</span>`).join("");
      return `<div class="skill-line">${label}${items}</div>`;
    })
    .join("");
  return `<div class="skill-block">${rows}</div>`;
}

function renderSkillLine(blocks: ResumeBlock[]): string {
  const groups = blocks.flatMap((b) => {
    if (b.kind === "skillGroups") return b.groups;
    if (b.kind === "list") return [{ label: "", items: b.items } satisfies SkillGroup];
    if (b.kind === "para") {
      const group = parseSkillGroup(b.text);
      return group.label || group.items.length ? [group] : [];
    }
    return [];
  });
  return renderSkillGroups(groups);
}

function renderSectionHeading(title: string): string {
  if (!title) return "";
  return `<h2 class="sec">${escapeHtml(title)}</h2><hr class="sec-rule" />`;
}

function renderBlocks(blocks: ResumeBlock[], kind: ReturnType<typeof sectionKind>, ctx: PaintCtx): string {
  if (kind === "skills") return renderSkillLine(blocks);
  return blocks
    .map((block) => {
      if (block.kind === "role") {
        const dates = block.dates
          ? `<span class="role-d">${escapeHtml(block.dates)}</span>`
          : "";
        const notes = block.notes
          .map((n) => `<div class="note">${paint(n, ctx)}</div>`)
          .join("");
        const bullets = block.bullets.length
          ? `<ul>${block.bullets.map((b) => `<li>${paint(b, ctx)}</li>`).join("")}</ul>`
          : "";
        return `<div class="role"><span class="role-h">${paint(block.heading, ctx)}</span>${dates}</div>${notes}${bullets}`;
      }
      if (block.kind === "list") {
        const items =
          kind === "additional"
            ? block.items.map((item) => renderLabeledItem(item, ctx)).join("")
            : block.items.map((b) => `<li>${paint(b, ctx)}</li>`).join("");
        return `<ul>${items}</ul>`;
      }
      if (block.kind === "skillGroups") return renderSkillGroups(block.groups);
      return `<p>${paint(block.text, ctx)}</p>`;
    })
    .join("");
}

function renderSections(sections: ResumeSection[], ctx: PaintCtx): string {
  return sections
    .map((section) => {
      const kind = sectionKind(section.title);
      return `${renderSectionHeading(section.title)}${renderBlocks(section.blocks, kind, ctx)}`;
    })
    .join("");
}

function hrefFrom(text: string): string | null {
  const email = text.match(EMAIL);
  if (email) return `mailto:${email[0]}`;
  const urlMatch = text.match(
    /(?:https?:\/\/)?(?:www\.)?(?:linkedin|github|gitlab|behance|dribbble|medium|stackoverflow)\.[^\s|]+|(?:https?:\/\/|www\.)[^\s|]+/i,
  );
  if (!urlMatch) {
    if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}([/?#][^\s]*)?$/i.test(text.trim())) {
      return `https://${text.trim()}`;
    }
    return null;
  }
  let url = urlMatch[0].replace(/[),.;]+$/, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/\//, "")}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function renderContact(parts: string[]): string {
  if (!parts.length) return "";
  const html = parts
    .map((part) => {
      const href = hrefFrom(part);
      const inner = escapeHtml(part);
      return href ? `<a href="${escapeHtml(href)}">${inner}</a>` : inner;
    })
    .join("  |  ");
  return `<p class="contact">${html}</p>`;
}

function displayCaps(text: string): string {
  return keepSpanishMarks(text).toLocaleUpperCase("es-ES");
}

export function resumeToHtml(
  layout: ResumeLayout,
  title: string,
  marks?: ResumeMarks,
  opts?: { scrollFocus?: boolean; demo?: boolean },
): string {
  const ctx: PaintCtx = { marks, focused: false };
  const demo = opts?.demo === true;
  const bodyOpen = opts?.scrollFocus === false ? `<body data-scroll-focus="off">` : "<body>";
  const extraCss = demo ? DEMO_SHEET_CSS : "";
  const script = demo ? "" : `<script>${FIT_SCRIPT}</script>`;
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Poppins:wght@500;600&display=swap" />` +
    `<style>${RESUME_SHEET_CSS}${extraCss}</style></head>${bodyOpen}` +
    `<p class="fit-note shrunk">Type was scaled down so this stays on one letter page.</p>` +
    `<p class="fit-note over">This is still longer than one page after shrinking. Print will use a second page. Cut a few bullets if you need a single sheet.</p>` +
    `<div class="resume-page"><article class="resume-sheet">` +
    (layout.name ? `<h1 class="name">${escapeHtml(displayCaps(layout.name))}</h1>` : "") +
    (layout.headline ? `<p class="headline">${escapeHtml(displayCaps(layout.headline))}</p>` : "") +
    renderContact(layout.contact) +
    `<hr class="rule" />` +
    renderSections(layout.sections, ctx) +
    `</article></div>` +
    script +
    `</body></html>`
  );
}

export function resumeToPlain(layout: ResumeLayout): string {
  const lines: string[] = [];
  if (layout.name) lines.push(layout.name);
  if (layout.headline) lines.push(layout.headline);
  if (layout.contact.length) lines.push(layout.contact.join(" | "));
  if (lines.length) lines.push("");
  for (const section of layout.sections) {
    if (section.title) {
      lines.push(section.title.toUpperCase());
      lines.push("");
    }
    for (const block of section.blocks) {
      if (block.kind === "role") {
        lines.push(block.dates ? `${block.heading}    ${block.dates}` : block.heading);
        for (const n of block.notes) lines.push(n);
        for (const b of block.bullets) lines.push(`• ${b}`);
        lines.push("");
      } else if (block.kind === "skillGroups") {
        for (const group of block.groups) {
          const items = group.items.join(", ");
          lines.push(group.label ? `${group.label}: ${items}` : items);
        }
        lines.push("");
      } else if (block.kind === "list") {
        for (const b of block.items) lines.push(`• ${b}`);
        lines.push("");
      } else {
        lines.push(block.text);
        lines.push("");
      }
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
