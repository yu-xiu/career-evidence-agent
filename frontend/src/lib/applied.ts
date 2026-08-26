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

/** Listed field by field on purpose: prepPlan comes back on the row but is not ours to write. */
export function saveApplication(app: JobApplication): Promise<JobApplication> {
  return apiSend<JobApplication>("PATCH", `/applications/${app.id}`, {
    company: app.company,
    title: app.title,
    status: app.status,
    appliedDate: app.appliedDate,
    link: app.link,
    rounds: app.rounds,
  });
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
 * Ask the model to plan the next round.
 *
 * This used to be keyword matching in the browser, which meant an application with no
 * rounds written yet always got the same three questions. The server reads the rounds,
 * the practice bound to this application, and Experience.
 *
 * The result is stored on the row, so calling this with refresh false returns the plan
 * that already exists and costs nothing. Pass true to pay for a new one.
 */
export function generatePrepPlan(applicationId: string, refresh: boolean): Promise<PrepPlan> {
  return apiSend<PrepPlan>("POST", `/applications/${applicationId}/prep-plan`, { refresh });
}
