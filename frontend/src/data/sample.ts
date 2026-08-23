import type { AnalysisResult, EvidenceStatus, GapPriority, Strength } from "../types";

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
  "Ingesting resume into Career Memory",
  "Extracting job requirements",
  "Searching career memory",
  "Evaluating overall skill gaps",
];

export const STAGE_DELAYS = [350, 900, 720, 840, 740];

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
  role: "Senior PM, Growth",
  company: "Acme Corp",
  overall: 76,
  analyzedAt: "August 19, 2026",
  summary:
    "Assessed against resume + Career Memory. Leadership and 0→1 delivery are strong in both. Data literacy looks thin on the resume, but Memory shows OKR Dashboard and Onboarding Redesign as better proof. Elevate those. Gaps below are overall capability gaps, not resume-only keyword misses.",
  recommendation:
    "Lead with Synthex Automations (0→1) and OKR Dashboard (data/metrics). Rewrite the resume to surface Memory projects before the technical screen. Close SQL and experimentation with a small showcase project, not invented bullets.",
  categories: [
    { label: "Product Leadership", score: 88, color: "bg-[#4361ee]" },
    { label: "Communication", score: 84, color: "bg-[#4361ee]" },
    { label: "Data Literacy", score: 68, color: "bg-chart-3" },
    { label: "Enterprise Experience", score: 62, color: "bg-chart-3" },
    { label: "Technical Tools", score: 48, color: "bg-destructive" },
  ],
  evidence: [
    {
      status: "match" as EvidenceStatus,
      requirement: "5+ years B2B SaaS product management",
      resumeEvidence:
        '"5 years leading product at Synthex, a B2B workflow tool": tenure and segment match.',
      memoryEvidence:
        "Synthex (2021 to Present) + Northwind Analytics (2019 to 2021) cover continuous B2B SaaS ownership.",
      bestPick: {
        kind: "experience",
        name: "Senior Product Manager · Synthex",
        why: "Most recent, highest-scope B2B SaaS role; aligns with growth/monetization seniority.",
        howToUse: "Keep as the top resume role; open the summary with Synthex tenure + ARR/churn outcomes.",
      },
    },
    {
      status: "match" as EvidenceStatus,
      requirement: "Cross-functional leadership",
      resumeEvidence: '"Led 12-person pod across eng, design, and data science teams"',
      memoryEvidence:
        "Memory confirms the 12-person pod highlight and three major launches hitting OKRs.",
      bestPick: {
        kind: "experience",
        name: "Senior Product Manager · Synthex",
        why: "Only role with explicit cross-functional pod leadership at the scale this JD expects.",
        howToUse: "Use as the STAR story for leadership prompts; cite eng / design / data conflict resolution.",
      },
    },
    {
      status: "match" as EvidenceStatus,
      requirement: "0→1 feature shipping",
      resumeEvidence: '"Launched Synthex Automations from concept to GA in 7 months, +22% ARR"',
      memoryEvidence:
        "Career Memory project Synthex Automations (Product Lead, 2024) is the cleanest 0→1 artifact, tagged 0→1 / B2B / Growth.",
      bestPick: {
        kind: "project",
        name: "Synthex Automations",
        why: "Strongest 0→1 proof with GA timeline and +22% ARR; maps directly to growth PM shipping.",
        howToUse: "Make this the first bullet under Synthex; bring the 7-month launch narrative to interviews.",
      },
    },
    {
      status: "partial" as EvidenceStatus,
      requirement: "Data literacy / SQL",
      resumeEvidence:
        '"Built OKR dashboards in Looker" implies analytics fluency, but SQL is not named.',
      memoryEvidence:
        "OKR Dashboard project shows real-time KPIs and −18% churn. Still no explicit SQL in Memory, so capability is adjacent, not proven.",
      bestPick: {
        kind: "project",
        name: "OKR Dashboard",
        why: "Best available data story in Memory; closer to self-serve analytics than anything else on the resume.",
        howToUse:
          "Promote OKR Dashboard higher on the resume; add one line on query/analysis workflow even if SQL was light.",
      },
    },
    {
      status: "partial" as EvidenceStatus,
      requirement: "Enterprise sales experience",
      resumeEvidence: '"Participated in 4 enterprise discovery calls" is exposure, not ownership.',
      memoryEvidence:
        "Synthex reduced enterprise churn 12%→7%; Northwind Analytics owned product to $2M ARR, commercial context beyond discovery calls.",
      bestPick: {
        kind: "experience",
        name: "Product Manager · Northwind Analytics",
        why: "0→$2M ARR ownership is stronger GTM proof than discovery-call participation alone.",
        howToUse:
          "Reframe Northwind as revenue ownership; pair with Synthex enterprise churn work for sales-motion stories.",
      },
    },
    {
      status: "gap" as EvidenceStatus,
      requirement: "Figma proficiency",
      resumeEvidence: "Not evidenced on the resume.",
      memoryEvidence: 'Memory lists "Figma (basic)" under Tools, weak but not zero.',
      bestPick: {
        kind: "project",
        name: "Onboarding Redesign",
        why: "UX-heavy project; best place to honestly show light Figma / design collaboration.",
        howToUse: "Add a collaboration bullet (wireframes reviewed in Figma), but do not claim expert proficiency.",
      },
    },
    {
      status: "gap" as EvidenceStatus,
      requirement: "A/B test result interpretation",
      resumeEvidence: "Metrics outcomes cited, but no experimentation methodology on the resume.",
      memoryEvidence:
        "Onboarding Redesign (+34% D7 activation, funnel analysis) is the closest Memory proof, though methodology is still underspecified.",
      bestPick: {
        kind: "project",
        name: "Onboarding Redesign",
        why: "Only Memory project with funnel + activation outcome that can be rewritten as an experiment story.",
        howToUse: "Document hypothesis, variants, and guardrails from that redesign before the tech screen.",
      },
    },
  ],
  gaps: [
    {
      priority: "critical" as GapPriority,
      skill: "SQL / data querying",
      impact:
        "Overall capability (resume + Memory) is analytics-adjacent via Looker/OKR Dashboard, but not self-serve SQL. This team’s bar is querying, and interviewers will probe it.",
      action:
        "Complete a short SQL course and add one Memory-backed bullet that names the queries or warehouses you touched on OKR Dashboard.",
      suggestedProjects: [
        "Growth funnel SQL notebook: recreate D1/D7 activation queries from Onboarding Redesign using a public dataset",
        "Personal analytics dashboard (Metabase/Looker Studio) over a sample SaaS event table, publish the repo",
      ],
    },
    {
      priority: "critical" as GapPriority,
      skill: "A/B testing methodology",
      impact:
        "Memory has activation outcomes but not sample sizing / guardrails. Overall strength is product judgment; experiment design is the weak layer.",
      action:
        "Write up the Onboarding Redesign as a full experiment case study (hypothesis, primary metric, guardrails, decision).",
      suggestedProjects: [
        "Publish a 1-page experiment teardown of Onboarding Redesign for interview practice",
        "Run a tiny A/B on a personal landing page and document the analysis end-to-end",
      ],
    },
    {
      priority: "important" as GapPriority,
      skill: "Enterprise sales motion",
      impact:
        "Partial on resume; Memory (Northwind ARR + Synthex enterprise churn) is stronger than the resume admits, so amplify, don’t invent.",
      action:
        'Promote Northwind Analytics revenue ownership and reframe Synthex discovery as GTM collaboration: "Partnered with AE team on enterprise evaluations."',
      suggestedProjects: [
        "One-pager: enterprise packaging teardown for a fictional B2B tool (tiers + sales objections)",
        "Mock enterprise discovery notes mapped to a PRD, use as interview leave-behind",
      ],
    },
    {
      priority: "minor" as GapPriority,
      skill: "Figma",
      impact:
        "Preferred only. Memory already notes basic Figma, so overall risk is low if you can navigate a file in screen share.",
      action:
        'Spend 2 hours in Figma; list as "Working proficiency" and attach to Onboarding Redesign collaboration.',
      suggestedProjects: [
        "Redesign one onboarding screen from Memory as a Figma frame and link it from the resume",
      ],
    },
  ],
  followups: [
    {
      id: "fu_sql",
      requirement: "Data literacy / SQL",
      initialStatus: "partial" as EvidenceStatus,
      resumeSummary:
        '"Built OKR dashboards in Looker" implies analytics fluency, but SQL is not named.',
      memorySummary:
        "OKR Dashboard project shows real-time KPIs and −18% churn. Still no explicit SQL in Memory.",
      context:
        "Resume and Career Memory both show Looker / OKR Dashboard, but neither proves you wrote SQL. I will not invent query experience.",
      question:
        "On the OKR Dashboard (or any other project/role), have you written or reviewed SQL / warehouse queries, not just viewed Looker charts?",
      answer: null,
      resolution: null,
    },
    {
      id: "fu_enterprise",
      requirement: "Enterprise sales experience",
      initialStatus: "partial" as EvidenceStatus,
      resumeSummary: '"Participated in 4 enterprise discovery calls" is exposure, not ownership.',
      memorySummary:
        "Synthex reduced enterprise churn 12%→7%; Northwind Analytics owned product to $2M ARR.",
      context:
        "Memory is stronger than the resume: Northwind ARR ownership and Synthex enterprise churn. Still missing a clear sales-motion story.",
      question:
        "Beyond sitting in discovery calls, did you own pricing, packaging, or an AE partnership on Northwind Analytics or Synthex?",
      answer: null,
      resolution: null,
    },
    {
      id: "fu_figma",
      requirement: "Figma proficiency",
      initialStatus: "gap" as EvidenceStatus,
      resumeSummary: "Not evidenced on the resume.",
      memorySummary: 'Memory lists "Figma (basic)" under Tools, weak but not zero.',
      context:
        "Resume has no Figma. Memory only notes basic tool familiarity. That is not enough to claim proficiency.",
      question:
        "Have you created or edited screens in Figma on Onboarding Redesign (or another project), or did you only review files others made?",
      answer: null,
      resolution: null,
    },
    {
      id: "fu_ab",
      requirement: "A/B test result interpretation",
      initialStatus: "gap" as EvidenceStatus,
      resumeSummary: "Metrics outcomes cited, but no experimentation methodology on the resume.",
      memorySummary:
        "Onboarding Redesign (+34% D7 activation, funnel analysis) is the closest Memory proof, though methodology is still underspecified.",
      context:
        "Memory has activation outcomes but not hypothesis / variants / guardrails. I will not write an experiment bullet until you confirm it.",
      question:
        "On Onboarding Redesign or elsewhere, did you design or interpret an A/B test, including a ship / no-ship decision?",
      answer: null,
      resolution: null,
    },
  ],
};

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
  name: "Jordan Martinez",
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
