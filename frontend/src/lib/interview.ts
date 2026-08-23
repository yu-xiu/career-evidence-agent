import { apiSend } from "./api";
import { SAMPLE_JD } from "../data/sample";
import type { InterviewFeedback, InterviewQuestion } from "../types";

function uid() {
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getSampleJd() {
  return SAMPLE_JD;
}

export async function generateInterviewQuestions(jdText: string): Promise<InterviewQuestion[]> {
  if (!jdText.trim()) throw new Error("Paste a job description first.");
  return apiSend<InterviewQuestion[]>("POST", "/interview/generate", { jdText, count: 4 });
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
