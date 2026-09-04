export type Page =
  | "landing"
  | "features"
  | "pricing"
  | "terms"
  | "privacy"
  | "contact"
  | "account"
  | "analysis"
  | "interview"
  | "memory"
  | "applied";

export type PlanId = "free" | "beta_monthly" | "beta_quarterly";
export type AnalysisTab = "match" | "evidence" | "gaps" | "rewrite" | "agent";
export type InterviewPhase = "idle" | "answering" | "followup" | "feedback";
export type InterviewQuestionKind = "technical" | "behavioral" | "custom";
export type Strength = "strong" | "partial" | "missing";
export type EvidenceStatus = "match" | "partial" | "gap";
export type GapPriority = "critical" | "important" | "minor";

export type ApplicationStatus =
  | "applied"
  | "interviewing"
  | "offer"
  | "rejected"
  | "withdrawn";

export type InterviewRound = {
  id: string;
  roundNumber: number;
  /** Who you spoke with */
  withWhom: string;
  /** Questions you were asked */
  questionsAsked: string;
  /** Reflection / takeaways */
  reflection: string;
  date: string;
};

export type JobApplication = {
  id: string;
  company: string;
  title: string;
  status: ApplicationStatus;
  appliedDate: string;
  /** Optional posting URL */
  link: string;
  rounds: InterviewRound[];
  /** Written by the server when the user asks for a plan. Null until then. */
  prepPlan?: PrepPlan | null;
  prepPlanAt?: string | null;
};

export type PrepPlan = {
  encouragement: string;
  focusAreas: string[];
  practiceQuestions: string[];
  nextActions: string[];
};

/**
 * One requirement judged against the resume alone. Experience is deliberately absent: the
 * score has to describe the document the employer will actually read.
 */
export type EvidenceRow = {
  status: EvidenceStatus;
  requirement: string;
  /** At most 4 words, e.g. "RAG pipelines". The collapsed row shows this. */
  requirementLabel: string;
  /** What the resume currently shows (may be weak or empty) */
  resumeEvidence: string;
  /** What in the resume carries it, e.g. "Onboarding redesign". Empty when nothing does. */
  evidenceLabel: string;
  confidence: number | null;
};

export type WorkspaceMatch = {
  kind: "project" | "experience";
  /** Title of the Experience entry */
  name: string;
  /** What makes this the closest thing they have */
  why: string;
};

/** The evidence agent's read on one requirement the resume did not prove. */
export type GapSuggestion = {
  requirement: string;
  status: EvidenceStatus;
  closest: WorkspaceMatch | null;
  assessment: string;
  /** Concrete steps that would turn `closest` into real proof */
  actions: string[];
};

/**
 * One resume line said better, for a requirement the resume only half proves.
 *
 * The backend checks every one of these against the stored resume before sending it, so
 * `after` states no fact and no number that `before` did not already carry.
 */
export type BulletRewrite = {
  requirement: string;
  /** Short card title, e.g. "LLM API experience". Falls back to `requirement`. */
  requirementLabel: string;
  /** The line as it stands in the resume, quoted exactly. */
  before: string;
  after: string;
  /** What the job asked for that the original did not say. */
  why: string;
  /** What each square bracket placeholder in `after` wants, e.g. "team size". */
  needsInput: string[];
};

/**
 * What the person has done with the rewrites on screen: what they typed into the blanks,
 * which lines they kept, and which they passed.
 *
 * Keyed by the rewrite's `before` line, which is unique inside one analysis. This lives in
 * browser state only. Nothing here is saved, so a reload starts the blanks empty.
 */
export type RewriteDraft = {
  /** Answers for one line's blanks, in the order the blanks appear. */
  fills: Record<string, string[]>;
  /** The `before` lines the person chose to keep. */
  kept: string[];
  /** The `before` lines they passed on. Those stay as originally written. */
  passed: string[];
};

export type SkillGap = {
  priority: GapPriority;
  skill: string;
  /** What this gap costs the candidate for this role */
  impact: string;
  action: string;
  /** Showcase / portfolio projects to close the gap */
  suggestedProjects: string[];
};

export type AnalysisResult = {
  id: string;
  role: string;
  company: string;
  overall: number;
  analyzedAt: string;
  summary: string;
  recommendation: string;
  /** `count` is how many requirements the bar averages. 0 on analyses stored before it existed. */
  categories: { label: string; score: number; count: number; color: string }[];
  evidence: EvidenceRow[];
  gaps: SkillGap[];
  /** Null until generated. Empty array means generated and nothing to show. */
  rewrites?: BulletRewrite[] | null;
  workspaceScan?: GapSuggestion[] | null;
};

export type InterviewQuestion = {
  id: string;
  prompt: string;
  kind: InterviewQuestionKind;
  /** Short label shown in the bank, e.g. "Technical · SQL" */
  tag: string;
  /**
   * The theme the bank groups on, coarser than `tag`: a tag names one question, a topic
   * has to be worth reusing across several. Missing on runs saved before topics existed.
   */
  topic?: string;
  source: "generated" | "custom";
  followup: string;
  /** Career memory anchors used to generate this question */
  memoryAnchors?: string[];
};

export type InterviewFeedback = {
  score: number;
  verdict: string;
  strengths: string[];
  improve: string[];
  suggestedAnswer: string;
};

/** What the person said for one question, and what it scored. */
export type InterviewAnswer = {
  answer: string;
  followupAnswer: string;
  feedback: InterviewFeedback | null;
};

/**
 * One saved practice run.
 *
 * `results` is keyed by question id rather than by position, so generating a new bank
 * cannot overwrite a score the person already paid for.
 */
export type InterviewSession = {
  id: string;
  label: string;
  /** The Applied row this run prepares for. Null when practice started on its own. */
  applicationId: string | null;
  jdText: string;
  questions: InterviewQuestion[];
  results: Record<string, InterviewAnswer>;
  /** The question they stopped on. Resume opens here. */
  queueIndex: number;
  updatedAt: string;
};

/**
 * One question as the saved list needs it, without the answer text.
 *
 * The score comes along because the list is where they decide what to revisit. The answer
 * itself does not: that is a whole run's worth of prose behind a second request.
 */
export type InterviewSessionPreview = {
  /**
   * Position in the bank. Carried rather than inferred from this list, which skips
   * anything with no prompt and so does not line up with the queue.
   */
  index: number;
  prompt: string;
  topic: string;
  score?: number | null;
};

/** List row. Answers and scores stay behind a second request. */
export type InterviewSessionSummary = {
  id: string;
  label: string;
  applicationId: string | null;
  questionCount: number;
  scoredCount: number;
  averageScore: number | null;
  /** What the run covered, in bank order. Empty on runs saved before topics existed. */
  topics?: string[];
  /** Prompt plus topic, so Saved practice can fold by theme without loading each run. */
  previews?: InterviewSessionPreview[];
  updatedAt: string;
};
