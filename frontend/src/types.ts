export type Page = "landing" | "features" | "analysis" | "interview" | "memory" | "applied";
export type AnalysisTab = "match" | "evidence" | "gaps" | "followups";
export type InterviewPhase = "idle" | "answering" | "followup" | "feedback";
export type InterviewQuestionKind = "technical" | "behavioral" | "custom";
export type Strength = "strong" | "partial" | "missing";
export type EvidenceStatus = "match" | "partial" | "gap";
export type GapPriority = "critical" | "important" | "minor";
export type MemorySection = "projects" | "experience" | "skills" | "evidence";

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
};

export type PrepPlan = {
  encouragement: string;
  focusAreas: string[];
  practiceQuestions: string[];
  nextActions: string[];
};

/** Template shape for every analysis result page after a run. */
export type MemoryPickKind = "project" | "experience";

export type MemoryPick = {
  kind: MemoryPickKind;
  /** e.g. project name or "Title · Company" */
  name: string;
  /** Why this memory item is the best fit for the JD requirement */
  why: string;
  /** How to surface it on the resume / in interviews */
  howToUse: string;
};

export type EvidenceRow = {
  status: EvidenceStatus;
  requirement: string;
  /** What the resume currently shows (may be weak or empty) */
  resumeEvidence: string;
  /** What Career Memory adds beyond the resume */
  memoryEvidence: string;
  /** Best project or experience to lead with for this requirement */
  bestPick: MemoryPick | null;
};

export type FollowupAnswerKind = "yes" | "no" | "details";

export type EvidenceFollowup = {
  id: string;
  requirement: string;
  /** Snapshot of evidence strength when the follow-up was created */
  initialStatus: EvidenceStatus;
  resumeSummary: string;
  memorySummary: string;
  /** What we already found vs what's still missing */
  context: string;
  question: string;
  answer: {
    kind: FollowupAnswerKind;
    details: string;
    at: string;
  } | null;
  resolution: {
    previousStatus: EvidenceStatus;
    newStatus: EvidenceStatus;
    note: string;
  } | null;
};

export type SkillGap = {
  priority: GapPriority;
  skill: string;
  /** Assessed against resume + Career Memory overall capability */
  impact: string;
  action: string;
  /** Showcase / portfolio projects to close the gap */
  suggestedProjects: string[];
};

export type AnalysisResult = {
  role: string;
  company: string;
  overall: number;
  analyzedAt: string;
  summary: string;
  recommendation: string;
  categories: { label: string; score: number; color: string }[];
  evidence: EvidenceRow[];
  gaps: SkillGap[];
  followups: EvidenceFollowup[];
};

export type InterviewQuestion = {
  id: string;
  prompt: string;
  kind: InterviewQuestionKind;
  /** Short label shown in the bank, e.g. "Technical · SQL" */
  tag: string;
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
