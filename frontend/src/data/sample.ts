import type {
  AnalysisResult,
  BulletRewrite,
  EvidenceStatus,
  GapPriority,
  GapSuggestion,
  Strength,
} from "../types";

export const STRENGTH_CONFIG: Record<
  Strength,
  { label: string; color: string; bg: string }
> = {
  strong: { label: "Strong", color: "#059669", bg: "rgba(5,150,105,0.1)" },
  partial: { label: "Partial", color: "#b45309", bg: "rgba(180,83,9,0.12)" },
  missing: { label: "No evidence", color: "#94a3b8", bg: "rgba(148,163,184,0.12)" },
};

export const PREVIEW_ROWS: {
  req: string;
  evidence: string | null;
  source: string | null;
  strength: Strength;
}[] = [
  { req: "RAG Pipelines", evidence: "AI Tutoring Platform", source: "Project · 2024", strength: "strong" },
  { req: "LLM Evaluation", evidence: "Prompt Experiment Suite", source: "Project · 2023", strength: "strong" },
  { req: "Deployment & DevOps", evidence: "Render + Vercel", source: "Multiple projects", strength: "partial" },
  { req: "Docker / Containers", evidence: null, source: null, strength: "missing" },
  { req: "Team Leadership", evidence: "Led 4-person eng pod", source: "Synthex · 2022 to 2023", strength: "strong" },
  { req: "System Design", evidence: null, source: null, strength: "missing" },
];

export const AGENT_STAGES = [
  "Parsing resume",
  "Extracting job requirements",
  "Scoring your resume against each one",
  "Writing the recommendation",
  "Filing your resume into Experience",
];

export const STAGE_DELAYS = [350, 900, 720, 840, 740];

export const SAMPLE_JOB_TITLE = "Senior Product Manager, Growth & Monetization";

export const SAMPLE_JD = `Senior Product Manager, Growth & Monetization
Acme Corp · San Francisco, CA (Hybrid)

We're looking for a strategic Senior PM to own our growth and monetization surface. You'll work closely with engineering, design, and data science to define and ship features that move our core revenue metrics.

Requirements:
• 5+ years of product management experience at a B2B SaaS company
• Proven track record of shipping 0→1 features and iterating on metrics
• Strong data literacy: you can write SQL and interpret A/B test results
• Experience with pricing, packaging, or enterprise sales motions
• Cross-functional leadership across engineering, design, and GTM teams
• Excellent written and verbal communication skills
• Figma proficiency preferred

Responsibilities:
• Own the roadmap for growth and monetization
• Partner with sales and customer success on enterprise customer needs
• Define and track KPIs for your product area
• Conduct user research and synthesize insights into product decisions
• Write crisp PRDs and lead sprint planning`;

export const ANALYSIS: AnalysisResult = {
  id: "sample",
  role: "Senior PM, Growth",
  company: "Acme Corp",
  overall: 76,
  analyzedAt: "August 19, 2026",
  summary:
    "Scored against your resume as written, because that is the only document Acme will read. Leadership and 0→1 delivery come through clearly. Data literacy and experimentation are the weak layer: the resume shows outcomes but never the method behind them.",
  recommendation:
    "Lead with Synthex Automations and the +22% ARR launch. Before the technical screen, get SQL and experiment design onto the page, backed by work you actually did rather than new bullets.",
  categories: [
    { label: "Product Leadership", score: 88, count: 3, color: "bg-[#4361ee]" },
    { label: "Communication", score: 84, count: 1, color: "bg-[#4361ee]" },
    { label: "Data Literacy", score: 68, count: 2, color: "bg-chart-3" },
    { label: "Enterprise Experience", score: 62, count: 2, color: "bg-chart-3" },
    { label: "Technical Tools", score: 48, count: 1, color: "bg-destructive" },
  ],
  evidence: [
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "B2B SaaS tenure",
      requirement: "5+ years B2B SaaS product management",
      evidenceLabel: "Synthex",
      resumeEvidence:
        '"5 years leading product at Synthex, a B2B workflow tool": tenure and segment both match.',
      confidence: 0.92,
    },
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "Cross-functional leadership",
      requirement: "Cross-functional leadership",
      evidenceLabel: "12-person pod",
      resumeEvidence:
        '"Led 12-person pod across eng, design, and data science teams" names the scope directly.',
      confidence: 0.88,
    },
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "0→1 shipping",
      requirement: "0→1 feature shipping",
      evidenceLabel: "Synthex Automations",
      resumeEvidence:
        '"Launched Synthex Automations from concept to GA in 7 months, +22% ARR": timeline and outcome.',
      confidence: 0.9,
    },
    {
      status: "partial" as EvidenceStatus,
      requirementLabel: "Data literacy / SQL",
      requirement: "Data literacy / SQL",
      evidenceLabel: "OKR dashboards",
      resumeEvidence:
        '"Built OKR dashboards in Looker" implies analytics fluency, but SQL is never named.',
      confidence: 0.7,
    },
    {
      status: "partial" as EvidenceStatus,
      requirementLabel: "Enterprise sales",
      requirement: "Enterprise sales experience",
      evidenceLabel: "Discovery calls",
      resumeEvidence: '"Participated in 4 enterprise discovery calls" is exposure, not ownership.',
      confidence: 0.75,
    },
    {
      status: "gap" as EvidenceStatus,
      requirementLabel: "Figma proficiency",
      requirement: "Figma proficiency",
      evidenceLabel: "",
      resumeEvidence: "Not mentioned anywhere on the resume.",
      confidence: 0.95,
    },
    {
      status: "gap" as EvidenceStatus,
      requirementLabel: "A/B testing",
      requirement: "A/B test result interpretation",
      evidenceLabel: "",
      resumeEvidence:
        "Metrics outcomes are cited, but no experiment, hypothesis, or decision appears.",
      confidence: 0.8,
    },
  ],
  gaps: [
    {
      priority: "critical" as GapPriority,
      skill: "SQL / data querying",
      impact:
        "The resume reads as analytics-adjacent through Looker, not self-serve SQL. This team's bar is querying, and interviewers will probe it.",
      action:
        "Name the queries or warehouses you actually touched on the OKR dashboard work, in one bullet.",
      suggestedProjects: [
        "Growth funnel SQL notebook: recreate D1/D7 activation queries from Onboarding Redesign using a public dataset",
        "Personal analytics dashboard (Metabase/Looker Studio) over a sample SaaS event table, publish the repo",
      ],
    },
    {
      priority: "critical" as GapPriority,
      skill: "A/B testing methodology",
      impact:
        "The resume states activation outcomes without sample sizing or guardrails, so product judgment reads strong while experiment design reads absent.",
      action:
        "Write up the onboarding redesign as a full experiment case study: hypothesis, primary metric, guardrails, decision.",
      suggestedProjects: [
        "Publish a 1-page experiment teardown of Onboarding Redesign for interview practice",
        "Run a tiny A/B on a personal landing page and document the analysis end-to-end",
      ],
    },
    {
      priority: "important" as GapPriority,
      skill: "Enterprise sales motion",
      impact:
        "Discovery-call attendance is the only signal on the page. Revenue ownership is what this JD screens for.",
      action:
        'Promote the Northwind revenue ownership and reframe Synthex discovery as GTM collaboration: "Partnered with AE team on enterprise evaluations."',
      suggestedProjects: [
        "One-pager: enterprise packaging teardown for a fictional B2B tool (tiers + sales objections)",
        "Mock enterprise discovery notes mapped to a PRD, use as interview leave-behind",
      ],
    },
    {
      priority: "minor" as GapPriority,
      skill: "Figma",
      impact:
        "Preferred only, so the risk is low as long as you can navigate a file on a screen share.",
      action:
        'Spend 2 hours in Figma, then list it as "Working proficiency" against the onboarding work.',
      suggestedProjects: [
        "Redesign one onboarding screen as a Figma frame and link it from the resume",
      ],
    },
  ],
};

/**
 * Rewrites for the two partial rows above. Landing page only, so the demo needs no backend.
 *
 * Note what these do not do. The job screens on SQL and neither rewrite claims SQL, because
 * the resume never said it. They sharpen what is there and leave a blank for the rest, which
 * is the whole contract of the tab.
 */
export const SAMPLE_REWRITES: BulletRewrite[] = [
  {
    requirement: "Data literacy / SQL",
    requirementLabel: "Data literacy / SQL",
    before: "Built OKR dashboards in Looker",
    after: "Built OKR dashboards in Looker, modelling [which metrics] from [which data source]",
    why: "The job screens on data modelling by name. The original shows the tool but not the work behind the charts.",
    needsInput: ["the metrics the dashboards tracked", "where the data came from"],
  },
  {
    requirement: "Enterprise sales experience",
    requirementLabel: "Enterprise sales",
    before: "Participated in 4 enterprise discovery calls",
    after: "Participated in 4 enterprise discovery calls, owning [what you ran in them]",
    why: "The job wants ownership in enterprise deals. The original shows attendance without saying what you did there.",
    needsInput: ["what you owned in those calls"],
  },
];

/** Landing showcase only. Lets the Resume Edits tab show a real page without an upload. */
export const SAMPLE_RESUME = `JANE DOE
Product Manager
jane@example.com | San Francisco, CA | linkedin.com/in/jane

EXPERIENCE
Product Manager, Acme Corp                          2021 to 2024
• Built OKR dashboards in Looker
• Participated in 4 enterprise discovery calls
• Ran the weekly release review.

EDUCATION
Stanford University
B.A. Economics
2017 to 2021

SKILLS
Languages: SQL, Looker, Figma
Tools: product strategy, A/B testing
`;

/** What the evidence agent finds in Experience. Landing page only, so the demo needs no backend. */
export const AGENT_SUGGESTIONS: GapSuggestion[] = [
  {
    requirement: "Data literacy / SQL",
    status: "partial" as EvidenceStatus,
    closest: {
      kind: "project",
      name: "OKR Dashboard",
      why: "It is the only saved work where you owned the metric definitions rather than reading someone else's chart.",
    },
    assessment:
      "Experience has the dashboard, the real-time KPIs, and the 18% churn drop, so the outcome is covered. What is missing everywhere, resume and Experience both, is any trace of you writing a query.",
    actions: [
      "Open the OKR Dashboard entry and write down which tables and warehouses it read from.",
      "Rebuild one of its metrics as a SQL notebook against a public dataset, and publish it.",
      "Add the query workflow to the entry so the next resume draft can cite it honestly.",
    ],
  },
  {
    requirement: "A/B test result interpretation",
    status: "gap" as EvidenceStatus,
    closest: {
      kind: "project",
      name: "Onboarding Redesign",
      why: "It already has a funnel analysis and a 34% activation lift, which is an experiment in everything but the write-up.",
    },
    assessment:
      "You have the result but not the method. Nothing in Experience records a hypothesis, a variant, or a ship decision, which is exactly what an interviewer will ask for.",
    actions: [
      "Write the redesign up as a one-page teardown: hypothesis, primary metric, guardrails, decision.",
      "Note the sample size and how long it ran, if you can still find it.",
    ],
  },
  {
    requirement: "Figma proficiency",
    status: "gap" as EvidenceStatus,
    closest: null,
    assessment:
      "Nothing in Experience touches design tooling. This one has to be built rather than surfaced, and it is only a preferred requirement, so it is the last thing to spend time on.",
    actions: [],
  },
];

export const INTERVIEW_Q = {
  question:
    "Walk me through how you'd prioritize a roadmap with three competing demands: the CEO wants a new enterprise feature, sales wants a discount tier, and data shows users churning on onboarding.",
  followup:
    "You mentioned using a scoring framework. In practice, how do you handle it when the CEO overrides the framework and pushes for their feature anyway, especially if you believe it's the wrong call?",
  feedback: {
    score: 74,
    verdict:
      "Strong foundation, with a clear framework applied and tradeoffs named. The answer needs a stakeholder communication plan and a validation step before execution to be interview-ready.",
    strengths: [
      "Structured framework applied before jumping to a decision",
      "Named specific stakeholders and their incentives accurately",
      "Quantified the churn problem before choosing a direction",
    ],
    improve: [
      "Missing: how you'd communicate the decision back to the CEO with supporting data",
      "No mention of validating the prioritization with the team or users before committing",
    ],
  },
};

export const MEMORY = {
  name: "Jane Doe",
  title: "Senior Product Manager · 7 yrs experience",
  projects: [
    {
      name: "Synthex Automations",
      role: "Product Lead",
      year: "2024",
      tags: ["0→1", "B2B", "Growth"],
      impact: "+22% ARR, 7-month launch cycle",
      desc: "Designed and shipped a no-code workflow automation suite. GA with a 12-person cross-functional pod.",
    },
    {
      name: "OKR Dashboard",
      role: "PM / Analytics",
      year: "2023",
      tags: ["Analytics", "Looker", "KPIs"],
      impact: "−18% churn, adopted by 400+ teams",
      desc: "Real-time OKR tracking product built from scratch, used by all internal teams and key enterprise accounts.",
    },
    {
      name: "Onboarding Redesign",
      role: "Product Manager",
      year: "2022",
      tags: ["UX", "Activation", "Research"],
      impact: "+34% D7 activation rate",
      desc: "Full redesign based on 60 user interviews and funnel analysis. Reduced time-to-value from 11 days to 4.",
    },
  ],
  experience: [
    {
      company: "Synthex",
      title: "Senior Product Manager",
      period: "2021 to Present",
      highlights: [
        "Led cross-functional pod of 12 across eng, design, and data science",
        "Launched 3 major features, all hitting OKR targets within 2 quarters",
        "Reduced enterprise churn from 12% to 7% annually",
      ],
    },
    {
      company: "Northwind Analytics",
      title: "Product Manager",
      period: "2019 to 2021",
      highlights: [
        "Owned analytics product from 0 to $2M ARR",
        "Managed roadmap across 4 engineering squads",
        "Shipped 14 releases in 24 months",
      ],
    },
    {
      company: "Launchpad Ventures",
      title: "Associate PM / Strategy",
      period: "2017 to 2019",
      highlights: [
        "Supported portfolio companies on product-market fit",
        "Conducted 200+ customer discovery interviews",
        "Built internal tools reducing PM admin load by 40%",
      ],
    },
  ],
  skills: {
    Product: ["Roadmapping", "PRDs", "User Research", "Sprint Planning", "OKR Design", "Pricing Strategy"],
    Data: ["Looker", "Amplitude", "Mixpanel", "A/B Testing", "Funnel Analysis", "Cohort Analysis"],
    Leadership: ["Cross-functional pods", "Stakeholder management", "Executive alignment", "Hiring & onboarding"],
    Tools: ["Notion", "Linear", "Figma (basic)", "Confluence", "Productboard", "Jira"],
  },
};
