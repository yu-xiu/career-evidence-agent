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
 * batch widens the bank instead of rewording the first one. `knownTopics` does the same
 * job for the grouping: a second batch joins the themes already on screen rather than
 * opening a near duplicate group beside them.
 */
export async function generateInterviewQuestions(
  jdText: string,
  exclude: string[] = [],
  knownTopics: string[] = [],
): Promise<InterviewQuestion[]> {
  if (!jdText.trim()) throw new Error("Paste a job description first.");
  return apiSend<InterviewQuestion[]>("POST", "/interview/generate", {
    jdText,
    count: 4,
    exclude: exclude.slice(-60),
    knownTopics: knownTopics.slice(0, 20),
  });
}

/** A theme per typed question, in the order they were sent. Billed, it is a model call. */
export function classifyQuestions(
  prompts: string[],
  known: string[] = [],
): Promise<string[]> {
  return apiSend<string[]>("POST", "/interview/topics", {
    prompts: prompts.slice(0, 20),
    known: known.slice(0, 20),
  });
}

/** The themes a bank groups on, in the order they first appear. */
export function topicsOf(questions: InterviewQuestion[]): string[] {
  const seen: string[] = [];
  for (const q of questions) {
    if (q.topic && !seen.includes(q.topic)) seen.push(q.topic);
  }
  return seen;
}

/** Where questions land when the sort failed, or when the run predates topics. */
export const UNSORTED_TOPIC = "Unsorted";

export type SavedTopicGroup = {
  topic: string;
  runs: {
    session: InterviewSessionSummary;
    questions: { index: number; prompt: string; score?: number | null }[];
  }[];
};

/**
 * Saved practice by theme, then by run.
 *
 * A run that covered two themes appears in both groups. That is the point: find the
 * System Design work without opening every session to see whether it is in there.
 */
export function groupSessionsByTopic(sessions: InterviewSessionSummary[]): SavedTopicGroup[] {
  const out: SavedTopicGroup[] = [];

  function add(
    topic: string,
    session: InterviewSessionSummary,
    question: { index: number; prompt: string; score?: number | null },
  ) {
    let group = out.find((g) => g.topic === topic);
    if (!group) {
      group = { topic, runs: [] };
      out.push(group);
    }
    let run = group.runs.find((r) => r.session.id === session.id);
    if (!run) {
      run = { session, questions: [] };
      group.runs.push(run);
    }
    run.questions.push(question);
  }

  for (const session of sessions) {
    const peeks = session.previews ?? [];
    if (peeks.length > 0) {
      for (const p of peeks) {
        add(p.topic || UNSORTED_TOPIC, session, {
          index: p.index ?? 0,
          prompt: p.prompt,
          score: p.score,
        });
      }
      continue;
    }
    const topics = session.topics ?? [];
    if (topics.length > 0) {
      for (const topic of topics) add(topic, session, { index: 0, prompt: "" });
      continue;
    }
    add(UNSORTED_TOPIC, session, { index: 0, prompt: "" });
  }
  return out;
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
