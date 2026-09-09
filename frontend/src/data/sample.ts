import type {
  AnalysisResult,
  BulletRewrite,
  EvidenceStatus,
  GapPriority,
  GapSuggestion,
  Strength,
} from "../types";

/**
 * Demo data for the landing showcase, the feature demos, and the sample JD button.
 *
 * Everything here is invented for the demo. No real person, employer, school, or product is
 * named, and nothing should be added that points at one. The hiring side is "Example Corp"
 * and the resume side is described by role only, so the showcase reads as a sample rather
 * than as somebody's history.
 */

export const STRENGTH_CONFIG: Record<
  Strength,
  { label: string; color: string; bg: string }
> = {
  strong: { label: "Strong", color: "#059669", bg: "rgba(5,150,105,0.1)" },
  partial: { label: "Partial", color: "#b45309", bg: "rgba(180,83,9,0.12)" },
  missing: { label: "No evidence", color: "#94a3b8", bg: "rgba(148,163,184,0.12)" },
};

/**
 * The hero map. Only the first three rows show on a phone, so the order leads with one
 * strong, one partial, and one gap: all three states are visible before any scrolling.
 * The footer counts in `EvidencePreview` assume 3 strong, 1 partial, and 2 missing.
 */
export const PREVIEW_ROWS: {
  req: string;
  evidence: string | null;
  source: string | null;
  strength: Strength;
}[] = [
  {
    req: "RAG pipelines",
    evidence: "Support assistant over 40k docs",
    source: "Project · 2024",
    strength: "strong",
  },
  {
    req: "LLM evaluation",
    evidence: "Prompt experiments each release",
    source: "No metric named",
    strength: "partial",
  },
  { req: "Fine-tuning", evidence: null, source: null, strength: "missing" },
  {
    req: "Embeddings & vector search",
    evidence: "pgvector index, tuned top-k",
    source: "Project · 2024",
    strength: "strong",
  },
  {
    req: "Production Python",
    evidence: "Retrieval service",
    source: "Project · 2023",
    strength: "strong",
  },
  { req: "Kubernetes", evidence: null, source: null, strength: "missing" },
];

export const AGENT_STAGES = [
  "Parsing resume",
  "Extracting job requirements",
  "Scoring your resume against each one",
  "Writing the recommendation",
  "Filing your resume into Experience",
];

export const STAGE_DELAYS = [350, 900, 720, 840, 740];

export const SAMPLE_JOB_TITLE = "AI Engineer, LLM Applications";

export const SAMPLE_JD = `AI Engineer, LLM Applications
Example Corp · Remote

We are hiring an AI engineer to own the retrieval and evaluation layer behind our customer facing assistant. You will work with backend, data, and product to ship changes that hold up in production rather than in a notebook.

Requirements:
• 3+ years of production Python
• Experience building retrieval augmented generation systems
• Embeddings and vector search in a shipped product
• Offline evaluation of model output: datasets, metrics, and a bar for shipping
• Deploy and operate services in the cloud
• Fine-tuning or distillation experience
• Kubernetes in production preferred

Responsibilities:
• Own the retrieval pipeline end to end
• Build the evaluation set the team ships against
• Keep answer latency and token cost inside budget
• Review prompt and model changes with product
• Write up what shipped and why it was better`;

export const ANALYSIS: AnalysisResult = {
  id: "sample",
  role: "AI Engineer, LLM Applications",
  company: "Example Corp",
  overall: 76,
  // A timestamp, the same shape a real row carries, so the demo formats it the same way.
  analyzedAt: "2026-08-19T16:20:00Z",
  summary:
    "Scored against this resume as written, because that is the only document the hiring team will read. Retrieval work and shipping speed come through clearly. Evaluation is the weak layer: the resume shows what shipped but never how anyone knew it was good enough.",
  recommendation:
    "Lead with the support assistant and the retrieval service. Before the technical screen, get evaluation onto the page: the cases, the metric, and the bar, taken from work already done rather than from new bullets.",
  categories: [
    { label: "LLM Applications", score: 88, count: 3, color: "bg-[#4361ee]" },
    { label: "Production Python", score: 84, count: 2, color: "bg-[#4361ee]" },
    { label: "Evaluation", score: 62, count: 1, color: "bg-chart-3" },
    { label: "Deploy & Operate", score: 66, count: 1, color: "bg-chart-3" },
    { label: "Model Training", score: 45, count: 2, color: "bg-destructive" },
  ],
  evidence: [
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "Production Python",
      requirement: "3+ years of production Python",
      evidenceLabel: "Retrieval service",
      resumeEvidence:
        '"Built and shipped a Python retrieval service handling 40k documents": language and production scope both match.',
      confidence: 0.92,
    },
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "RAG systems",
      requirement: "Experience building retrieval augmented generation systems",
      evidenceLabel: "Support assistant",
      resumeEvidence:
        '"Shipped a support assistant grounded in 40k help-center articles" names the pattern directly.',
      confidence: 0.9,
    },
    {
      status: "match" as EvidenceStatus,
      requirementLabel: "Embeddings & vector search",
      requirement: "Embeddings and vector search in a shipped product",
      evidenceLabel: "pgvector index",
      resumeEvidence:
        '"Indexed the corpus with pgvector and tuned top-k retrieval": the stack is on the page, in a product that shipped.',
      confidence: 0.88,
    },
    {
      status: "partial" as EvidenceStatus,
      requirementLabel: "Offline evaluation",
      requirement: "Offline evaluation of model output",
      evidenceLabel: "Prompt experiments",
      resumeEvidence:
        '"Ran prompt experiments before each release" shows iteration, but no dataset, metric, or pass bar is named.',
      confidence: 0.7,
    },
    {
      status: "partial" as EvidenceStatus,
      requirementLabel: "Deploy & operate",
      requirement: "Deploy and operate services in the cloud",
      evidenceLabel: "Managed platforms",
      resumeEvidence:
        '"Deployed on managed platforms" covers hosting, but says nothing about containers, CI, or who carried the pager.',
      confidence: 0.72,
    },
    {
      status: "gap" as EvidenceStatus,
      requirementLabel: "Fine-tuning",
      requirement: "Fine-tuning or distillation experience",
      evidenceLabel: "",
      resumeEvidence: "Not mentioned anywhere on the resume.",
      confidence: 0.95,
    },
    {
      status: "gap" as EvidenceStatus,
      requirementLabel: "Kubernetes",
      requirement: "Kubernetes in production",
      evidenceLabel: "",
      resumeEvidence: "No orchestration work appears, in any form.",
      confidence: 0.85,
    },
  ],
  gaps: [
    {
      priority: "critical" as GapPriority,
      skill: "Evaluation method",
      impact:
        "The resume shows prompt iteration, not measurement. This team screens on how you decide one version is better than another, and an interviewer will push on it early.",
      action:
        "Name the cases you scored, the metric, and the bar you shipped against, in one bullet on the assistant work.",
      suggestedProjects: [
        "Build a 100 case eval set over a public QA dataset and publish the scoring script",
        "Write one release decision as a before and after table on that same set",
      ],
    },
    {
      priority: "critical" as GapPriority,
      skill: "Fine-tuning and adaptation",
      impact:
        "Every model change on the page is a prompt change. The role asks for adaptation of the model itself, so this reads as absent rather than thin.",
      action:
        "This one has to be built, not reworded. Nothing on the resume can stand in for it.",
      suggestedProjects: [
        "Fine-tune a small open model on a public instruction set and record the before and after scores",
        "Distill one prompt heavy step into a smaller model and compare cost and latency",
      ],
    },
    {
      priority: "important" as GapPriority,
      skill: "Containers and deploy pipeline",
      impact:
        "Managed hosting is the only operational signal. The role owns services in the cloud, which is what the screen will test.",
      action:
        "Say which part of the deploy path you owned on the retrieval service, and how many services you kept running.",
      suggestedProjects: [
        "Containerise the retrieval service and put a build and deploy workflow in front of it",
        "Add health checks and a rollback step, then write the runbook in one page",
      ],
    },
    {
      priority: "minor" as GapPriority,
      skill: "Kubernetes",
      impact:
        "Preferred only, so the risk is low as long as you can talk through how a deployment and a service relate.",
      action:
        'Run one workload on a local cluster, then list it as "Working knowledge" rather than claiming production use.',
      suggestedProjects: [
        "Deploy the retrieval service to a local cluster and keep the manifests in the repo",
      ],
    },
  ],
};

/**
 * Rewrites for the two partial rows above. Landing page only, so the demo needs no backend.
 *
 * Note what these do not do. The job screens on evaluation and neither rewrite claims a
 * metric, because the resume never named one. They sharpen what is there and leave a blank
 * for the rest, which is the whole contract of the tab. The `before` text has to appear
 * verbatim in `SAMPLE_RESUME`, or the panel reports it as a line it could not place.
 */
export const SAMPLE_REWRITES: BulletRewrite[] = [
  {
    requirement: "Offline evaluation of model output",
    requirementLabel: "Offline evaluation",
    before: "Ran prompt experiments before each release",
    after: "Ran prompt experiments before each release, scoring [which cases] on [which metric]",
    why: "The job screens on evaluation by name. The original shows iteration but not what was measured, or what counted as better.",
    needsInput: ["the cases you scored against", "the metric you scored them on"],
  },
  {
    requirement: "Deploy and operate services in the cloud",
    requirementLabel: "Deploy & operate",
    before: "Deployed on managed platforms",
    after: "Deployed on managed platforms, owning [which part of the deploy path] for [how many services]",
    why: "The job wants operational ownership. The original names where it ran without saying what you ran or maintained.",
    needsInput: ["the part of the deploy path you owned", "how many services you kept running"],
  },
];

/**
 * Landing showcase only. Lets the Resume Edits tab show a real page without an upload.
 * No name, no contact line, and no school or employer brand: this is a sample, and it
 * should read as one.
 */
export const SAMPLE_RESUME = `AI ENGINEER
Sample resume, not a real person

EXPERIENCE
AI Engineer, B2B software team                      2022 to 2025
• Shipped a support assistant grounded in 40k help-center articles
• Built and shipped a Python retrieval service handling 40k documents
• Indexed the corpus with pgvector and tuned top-k retrieval
• Ran prompt experiments before each release
• Deployed on managed platforms

Backend Engineer, analytics team                     2020 to 2022
• Built ingestion jobs in Python for product event data
• Wrote the service behind the daily usage report

EDUCATION
BSc Computer Science
2016 to 2020

SKILLS
Languages: Python, SQL, TypeScript
Tools: FastAPI, Postgres, pgvector, prompt design
`;

/** What the evidence agent finds in Experience. Landing page only, so the demo needs no backend. */
export const AGENT_SUGGESTIONS: GapSuggestion[] = [
  {
    requirement: "Offline evaluation of model output",
    status: "partial" as EvidenceStatus,
    closest: {
      kind: "project",
      name: "Support Assistant",
      why: "It is the only saved work where you compared two versions of an answer and picked one.",
    },
    assessment:
      "Experience has the assistant, the 40k article corpus, and the drop in escalations, so the outcome is covered. What is missing everywhere, resume and Experience both, is the set of cases you judged it on.",
    actions: [
      "Open the Support Assistant entry and write down which questions you kept re-testing by hand.",
      "Turn those questions into a scored eval set, even a small one, and save the script with it.",
      "Add the metric and the pass bar to the entry so the next resume draft can cite them honestly.",
    ],
  },
  {
    requirement: "Fine-tuning or distillation experience",
    status: "gap" as EvidenceStatus,
    closest: null,
    assessment:
      "Nothing in Experience touches training or adapting a model. Every entry works through prompts and retrieval, so this has to be built rather than surfaced.",
    actions: [],
  },
  {
    requirement: "Kubernetes in production",
    status: "gap" as EvidenceStatus,
    closest: {
      kind: "project",
      name: "Retrieval Service",
      why: "It is the only entry with a deploy story, which is the nearest thing you have to orchestration.",
    },
    assessment:
      "The service ran on a managed platform, so scaling and restarts were somebody else's job. That is honest to say in an interview, and it is only a preferred requirement, so it is the last thing to spend time on.",
    actions: [
      "Note in the entry which platform ran it and what you configured yourself.",
      "Run the same service on a local cluster once, so the vocabulary is yours.",
    ],
  },
];
