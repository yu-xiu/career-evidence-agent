import { apiGet, apiSend } from "./api";
import { SAMPLE_JD } from "../data/sample";
import type {
  InterviewAnswer,
  InterviewFeedback,
  InterviewQuestion,
  InterviewSession,
  InterviewSessionSummary,
  JobApplication,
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

/** One run as the saved list draws it: the row, plus the questions under this heading. */
export type SavedRun = {
  session: InterviewSessionSummary;
  questions: { index: number; prompt: string; score?: number | null }[];
};

export type SavedTopicGroup = {
  topic: string;
  runs: SavedRun[];
};

/** A folder of practice for one application. */
export type SavedCompanyGroup = {
  /** Null is the pile of runs started on the Interview page itself. */
  applicationId: string | null;
  company: string;
  title: string;
  runs: SavedRun[];
};

export const NO_COMPANY = "No company";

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

/**
 * Saved practice by company, then by run.
 *
 * The same rows the topic grouping reads, filed under the job instead of the theme. A run
 * carries the application it was saved against, so this needs the cards only to put a
 * company name on the folder. A run whose card was deleted keeps an id that names nothing,
 * so it joins the loose pile rather than opening a folder nobody recognises.
 */
export function groupSessionsByCompany(
  sessions: InterviewSessionSummary[],
  apps: JobApplication[],
): SavedCompanyGroup[] {
  const byId = new Map(apps.map((a) => [a.id, a]));
  const out: SavedCompanyGroup[] = [];

  for (const session of sessions) {
    const app = session.applicationId ? byId.get(session.applicationId) : undefined;
    const key = app ? app.id : null;
    let group = out.find((g) => g.applicationId === key);
    if (!group) {
      group = {
        applicationId: key,
        company: app ? app.company : NO_COMPANY,
        title: app ? app.title : "",
        runs: [],
      };
      out.push(group);
    }
    group.runs.push({
      session,
      questions: (session.previews ?? []).map((p) => ({
        index: p.index ?? 0,
        prompt: p.prompt,
        score: p.score,
      })),
    });
  }

  // Folders with a name first, so the loose pile does not sit at the top just because it
  // happens to hold the newest run.
  return out.sort((a, b) => Number(a.applicationId === null) - Number(b.applicationId === null));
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

/**
 * The newest runs. `limit` is capped at 100 by the route.
 *
 * Applied asks for a bigger page than the Interview page does, because it files the whole
 * list into a folder per company in one pass.
 */
export function listInterviewSessions(
  applicationId?: string,
  limit?: number,
): Promise<InterviewSessionSummary[]> {
  const params = new URLSearchParams();
  if (applicationId) params.set("applicationId", applicationId);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return apiGet<InterviewSessionSummary[]>(`/interview/sessions${query ? `?${query}` : ""}`);
}

/** How many runs Applied asks for, so a folder is not cut off by the default page. */
export const FOLDER_SESSION_LIMIT = 100;

/** Every run saved for one application, newest first. */
export function sessionsForApplication(
  sessions: InterviewSessionSummary[],
  applicationId: string,
): InterviewSessionSummary[] {
  return sessions.filter((s) => s.applicationId === applicationId);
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
