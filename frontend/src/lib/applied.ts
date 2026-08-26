import { apiGet, apiSend } from "./api";
import type { ApplicationStatus, JobApplication, PrepPlan } from "../types";

function uid(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export function loadApplications(): Promise<JobApplication[]> {
  return apiGet<JobApplication[]>("/applications");
}

export function createApplication(input: {
  company: string;
  title: string;
  status: ApplicationStatus;
  appliedDate: string;
  link?: string;
}): Promise<JobApplication> {
  return apiSend<JobApplication>("POST", "/applications", {
    company: input.company.trim(),
    title: input.title.trim(),
    status: input.status,
    appliedDate: input.appliedDate || new Date().toISOString().slice(0, 10),
    link: input.link?.trim() ?? "",
    rounds: [],
  });
}

export function saveApplication(app: JobApplication): Promise<JobApplication> {
  const { id, ...body } = app;
  return apiSend<JobApplication>("PATCH", `/applications/${id}`, body);
}

export function deleteApplication(id: string): Promise<void> {
  return apiSend<void>("DELETE", `/applications/${id}`);
}

export function createRound(roundNumber: number) {
  return {
    id: uid("round"),
    roundNumber,
    withWhom: "",
    questionsAsked: "",
    reflection: "",
    date: new Date().toISOString().slice(0, 10),
  };
}

/** Collect questions across rounds for prep planning. */
export function collectAskedQuestions(app: JobApplication): string[] {
  const items: string[] = [];
  for (const r of app.rounds) {
    const chunks = r.questionsAsked
      .split(/\n|;|\|/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4);
    items.push(...chunks);
  }
  return [...new Set(items)];
}

/**
 * Build a next-round prep plan from collected interview notes.
 * Frontend-only mock. Swap for LLM + backend later.
 */
export function buildPrepPlan(app: JobApplication): PrepPlan {
  const questions = collectAskedQuestions(app);
  const people = app.rounds
    .map((r) => r.withWhom.trim())
    .filter(Boolean);
  const uniquePeople = [...new Set(people)];
  const latestReflection = [...app.rounds]
    .reverse()
    .map((r) => r.reflection.trim())
    .find(Boolean);

  const encouragement =
    app.rounds.length === 0
      ? `You’ve already taken a real step by tracking ${app.company}. Showing up prepared for the first conversation is half the win. Everything in Experience is ready when you are.`
      : `You’ve already earned a seat at ${app.company} past round ${Math.max(...app.rounds.map((r) => r.roundNumber), 0)}. That means they see signal in your background. The next round is about clarity and specificity, not proving you belong from zero.`;

  const focusAreas: string[] = [];
  if (questions.some((q) => /sql|data|metric|a\/b|experiment/i.test(q))) {
    focusAreas.push("Rehearse one metrics / experimentation story with numbers from Experience");
  }
  if (questions.some((q) => /lead|team|conflict|stakeholder|priorit/i.test(q))) {
    focusAreas.push("Prep a cross-functional leadership STAR story (Synthex pod-style)");
  }
  if (questions.some((q) => /system|design|technical|architect/i.test(q))) {
    focusAreas.push("Sketch a simple architecture or tradeoff diagram for a past project");
  }
  if (focusAreas.length === 0) {
    focusAreas.push("Tighten one 90-second career narrative tied to this role’s top requirements");
    focusAreas.push("Prepare 2 thoughtful questions for the interviewers about their roadmap");
  }
  if (latestReflection) {
    focusAreas.push("Address the friction you noted in your last reflection before it shows up again");
  }

  const practiceQuestions =
    questions.length > 0
      ? questions.slice(0, 5)
      : [
          `Why ${app.company}, and why this ${app.title} role now?`,
          "Walk me through a project you’d highlight for this team.",
          "Tell me about a time you influenced without authority.",
        ];

  const nextActions = [
    uniquePeople.length
      ? `Look up ${uniquePeople.slice(0, 2).join(" & ")}, note one shared context to reference`
      : "Confirm interviewer names/roles if not yet known",
    "Add the toughest asked question into Interview → Custom Questions and practice once",
    "Write a 4-bullet leave-behind: impact, tradeoff, metric, lesson",
  ];

  return { encouragement, focusAreas, practiceQuestions, nextActions };
}
