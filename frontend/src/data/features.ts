import type { Page } from "../types";

export type FeatureSlug =
  | "resume-analysis"
  | "evidence"
  | "resume-edits"
  | "applied"
  | "experience"
  | "interview";

export type WalkSlug = Exclude<FeatureSlug, "evidence"> | "evidence-map" | "evidence-agent";

export type FeaturePart = {
  demo: WalkSlug;
  eyebrow: string;
  title: string;
  blurb: string;
  body: string;
  captions: string[];
};

export type FeatureCopy = {
  slug: FeatureSlug;
  num: string;
  title: string;
  blurb: string;
  body: string;
  captions: string[];
  tryLabel: string;
  tryPage: Page;
  parts?: FeaturePart[];
  /** Optional override. Otherwise the page looks for `/features/{slug}.gif`. */
  gif?: string;
};

export const FEATURES: FeatureCopy[] = [
  {
    slug: "resume-analysis",
    num: "01",
    title: "AI Resume Analysis",
    blurb:
      "Upload a resume and paste a job description. The agent scores how well the resume fits the job, one requirement at a time.",
    body: "The score is the average of every requirement pulled from the job description. It reads the resume only. Experience, interview notes, and later edits do not change that number until the proof is on the page and you analyze again.",
    captions: [
      "Upload a resume and paste the job description.",
      "The agent scores the resume against each requirement.",
      "You get a match score, gaps, and a recommendation.",
    ],
    tryLabel: "Try analysis",
    tryPage: "analysis",
  },
  {
    slug: "evidence",
    num: "02",
    title: "AI Evidence Map and Agent",
    blurb:
      "The map scores this resume against the job. The agent then searches Experience for matches you may not have put on the page.",
    body: "",
    captions: [],
    tryLabel: "Try evidence",
    tryPage: "analysis",
    parts: [
      {
        demo: "evidence-map",
        eyebrow: "MAP",
        title: "Evidence Map",
        blurb:
          "See how the agent matched this resume to the job description. Each row is proof, a weak line, or a gap.",
        body: "Each row is match, partial, or gap. A rewrite is allowed only on partial, because a gap has no source line and a match is already good. The map reads the resume only.",
        captions: [
          "Each JD line becomes a requirement.",
          "The resume line that carries it sits next to it.",
          "Open a row for the JD wording, the resume line, and why it scored that way.",
        ],
      },
      {
        demo: "evidence-agent",
        eyebrow: "AGENT",
        title: "Evidence Agent",
        blurb:
          "Scan Experience for work that could close gaps this resume left open. It surfaces matches you may not have noticed.",
        body: "On request, the agent searches Experience for each non-match. It names the closest entry and what it would take to put that proof on the page. It does not invent work. Writing it into Experience does not raise the score until it is also on the resume and you analyze again.",
        captions: [
          "Gaps on the map stay open until you ask.",
          "Scan Experience, not just this resume.",
          "A closest entry appears, so you can put it on the page.",
        ],
      },
    ],
  },
  {
    slug: "resume-edits",
    num: "03",
    title: "AI Resume Edits",
    blurb:
      "Sharpen bullets already on this resume so they read closer to the job. It does not invent work.",
    body: "Suggest rewrites is the paid step. Keep applies a line to this version of the uploaded resume. Pass skips it. Download is this version, not a final resume. Missing proof lives in Skill Gaps and the Evidence Agent. Add the work, then analyze again.",
    captions: [
      "Yellow mark is the line this card is about.",
      "Keep applies it to this version of the page.",
      "Pass skips. Missing work is a later tab, not an invented bullet.",
    ],
    tryLabel: "Try resume edits",
    tryPage: "analysis",
  },
  {
    slug: "applied",
    num: "04",
    title: "Application Tracker",
    blurb:
      "Save the applications you have sent. You will not lose which company, which role, and where you are in the process.",
    body: "Each card is a company, title, status, and date. Add interview rounds as you go: who you met, what they asked, and how it went. Plan Next is a reminder computed from those notes.",
    captions: [
      "Save company, role, and date.",
      "Update status as the process moves.",
      "Log rounds so the next interview is not a blank.",
    ],
    tryLabel: "Open Applied",
    tryPage: "applied",
  },
  {
    slug: "experience",
    num: "05",
    title: "Experience",
    blurb:
      "Paste a screenshot of a role, add one by hand, or let an analysis file your resume. The agent and interview tools read this store on request.",
    body: "Cards are roles and projects as you wrote them. Paste a screenshot of a resume, a profile, or a review, and the text comes back as drafts you correct before saving. The image itself is not stored. Add by hand when something is still missing. Near copies are parked for you to merge, keep, or discard. Nothing here raises a match score until it is also on the resume.",
    captions: [
      "Paste or drop a screenshot of a role or a review.",
      "Check the draft. A crop can miss a line, so you file it, not the machine.",
      "Save it to Experience. The agent can search it later.",
    ],
    tryLabel: "Open Experience",
    tryPage: "memory",
  },
  {
    slug: "interview",
    num: "06",
    title: "AI Interview Prep",
    blurb:
      "Technical and behavioral questions from the job and your saved work. Answer one at a time and get a score.",
    body: "Generate writes questions from the JD and nearby Experience. Practice is one question, then a follow-up, then a score with what worked and what to fix.",
    captions: [
      "Questions come from the JD and your saved work.",
      "Answer one at a time.",
      "Get a score, what worked, and what to fix.",
    ],
    tryLabel: "Try interview prep",
    tryPage: "interview",
  },
];

const ALIASES: Record<string, FeatureSlug> = {
  "evidence-map": "evidence",
  "evidence-agent": "evidence",
};

export function getFeature(slug: string | undefined): FeatureCopy | undefined {
  if (!slug) return undefined;
  const resolved = ALIASES[slug] ?? slug;
  return FEATURES.find((f) => f.slug === resolved);
}
