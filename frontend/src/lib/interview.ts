import { apiGet, apiSend } from "./api";
import { SAMPLE_JD } from "../data/sample";
import type {
  InterviewAnswer,
  InterviewFeedback,
  InterviewQuestion,
  InterviewSession,
  InterviewSessionSummary,
} from "../types";

function uid() {
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getSampleJd() {
  return SAMPLE_JD;
}

/**
 * Four questions per call.
 *
 * `exclude` is every prompt already in the bank. The server hands that list to the model
 * and drops anything that comes back looking like one of them, so asking for a second
 * batch widens the bank instead of rewording the first one.
 */
export async function generateInterviewQuestions(
  jdText: string,
  exclude: string[] = [],
): Promise<InterviewQuestion[]> {
  if (!jdText.trim()) throw new Error("Paste a job description first.");
  return apiSend<InterviewQuestion[]>("POST", "/interview/generate", {
    jdText,
    count: 4,
    exclude: exclude.slice(-60),
  });
}

export function parseCustomQuestions(raw: string): InterviewQuestion[] {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^\d+[\).\-\s]+/, "").trim())
    .filter((l) => l.length > 8);

  return lines.map((prompt) => ({
    id: uid(),
    prompt,
    kind: "custom" as const,
    tag: "Custom",
    source: "custom" as const,
    followup: "Can you go one level deeper. What tradeoffs did you make, and what would you measure next?",
  }));
}

export function evaluateInterviewAnswer(input: {
  question: InterviewQuestion;
  answer: string;
  followupAnswer: string;
}): Promise<InterviewFeedback> {
  return apiSend<InterviewFeedback>("POST", "/interview/evaluate", {
    question: input.question.prompt,
    answer: input.answer,
    followupAnswer: input.followupAnswer,
  });
}

// ---------------------------------------------------------------- sessions
// Saving and reopening a practice run touches no model, so none of these are billed.

export type SessionDraft = {
  label: string;
  applicationId: string | null;
  jdText: string;
  questions: InterviewQuestion[];
  results: Record<string, InterviewAnswer>;
  queueIndex: number;
};

/** Name a session after the job it is for, using the first real line of the JD. */
export function deriveSessionLabel(jdText: string): string {
  const first = jdText
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 2);
  if (!first) return "Practice session";
  return first.length > 70 ? `${first.slice(0, 67).trimEnd()}...` : first;
}

/** Drop answers whose question is no longer in the bank, so the row cannot grow forever. */
export function pruneResults(
  questions: InterviewQuestion[],
  results: Record<string, InterviewAnswer>,
): Record<string, InterviewAnswer> {
  const live = new Set(questions.map((q) => q.id));
  return Object.fromEntries(Object.entries(results).filter(([id]) => live.has(id)));
}

export function listInterviewSessions(applicationId?: string): Promise<InterviewSessionSummary[]> {
  const query = applicationId ? `?applicationId=${encodeURIComponent(applicationId)}` : "";
  return apiGet<InterviewSessionSummary[]>(`/interview/sessions${query}`);
}

/** How much practice one application has behind it, across all of its runs. */
export function practiceForApplication(
  sessions: InterviewSessionSummary[],
  applicationId: string,
): { questionCount: number; scoredCount: number; averageScore: number | null } | null {
  const mine = sessions.filter((s) => s.applicationId === applicationId);
  if (mine.length === 0) return null;
  const questionCount = mine.reduce((sum, s) => sum + s.questionCount, 0);
  const scoredCount = mine.reduce((sum, s) => sum + s.scoredCount, 0);
  // Weighted by how many answers each run scored, so a one question run does not
  // count as much as a full one.
  const total = mine.reduce((sum, s) => sum + (s.averageScore ?? 0) * s.scoredCount, 0);
  return {
    questionCount,
    scoredCount,
    averageScore: scoredCount > 0 ? Math.round(total / scoredCount) : null,
  };
}

export function loadInterviewSession(id: string): Promise<InterviewSession> {
  return apiGet<InterviewSession>(`/interview/sessions/${id}`);
}

export function createInterviewSession(draft: SessionDraft): Promise<InterviewSession> {
  return apiSend<InterviewSession>("POST", "/interview/sessions", draft);
}

export function saveInterviewSession(id: string, draft: SessionDraft): Promise<InterviewSession> {
  return apiSend<InterviewSession>("PATCH", `/interview/sessions/${id}`, draft);
}

export function deleteInterviewSession(id: string): Promise<void> {
  return apiSend<void>("DELETE", `/interview/sessions/${id}`);
}

export function formatSessionDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
