import { apiGet, apiSend, apiUpload } from "./api";
import type { AnalysisResult, FollowupAnswerKind } from "../types";

export type AnalysisSummary = {
  id: string;
  role: string;
  company: string;
  overall: number;
  analyzedAt: string;
  status: "running" | "done" | "error";
};

export function runAnalysis(input: {
  resumeText: string;
  jdText: string;
  resumeLabel: string;
}): Promise<AnalysisResult> {
  return apiSend<AnalysisResult>("POST", "/analyses", input);
}

export function getAnalysis(id: string): Promise<AnalysisResult> {
  return apiGet<AnalysisResult>(`/analyses/${id}`);
}

export function listAnalyses(): Promise<AnalysisSummary[]> {
  return apiGet<AnalysisSummary[]>("/analyses");
}

export function extractResumeText(file: File): Promise<{ text: string; label: string }> {
  return apiUpload<{ text: string; label: string }>("/analyses/resume-text", file);
}

/** Answering a follow-up re-scores the requirement and returns the updated analysis. */
export function answerFollowup(
  followupId: string,
  kind: FollowupAnswerKind,
  details: string,
): Promise<AnalysisResult> {
  return apiSend<AnalysisResult>("POST", `/followups/${followupId}/answer`, { kind, details });
}
