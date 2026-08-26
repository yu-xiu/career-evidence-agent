import { apiGet, apiSend, apiUpload } from "./api";
import type { AnalysisResult, BulletRewrite, GapSuggestion } from "../types";

export type AnalysisSummary = {
  id: string;
  role: string;
  company: string;
  overall: number;
  analyzedAt: string;
  status: "running" | "done" | "error";
  /** Highest priority gap from that run, shown as the one line preview */
  topGap: string;
};

export type AnalysisInput = {
  resumeText: string;
  /** Typed by the user, because plenty of job descriptions never state the title. */
  jobTitle: string;
  jdText: string;
  resumeLabel: string;
  /** Default true. Phone, email, and street address are stripped before the model sees them. */
  privacyMode?: boolean;
};

export function runAnalysis(input: AnalysisInput): Promise<AnalysisResult> {
  return apiSend<AnalysisResult>("POST", "/analyses", input);
}

export function getAnalysis(id: string): Promise<AnalysisResult> {
  return apiGet<AnalysisResult>(`/analyses/${id}`);
}

/** Null unless this exact resume and job were already analysed. */
export function matchAnalysis(input: AnalysisInput): Promise<AnalysisSummary | null> {
  return apiSend<AnalysisSummary | null>("POST", "/analyses/match", input);
}

export function listAnalyses(): Promise<AnalysisSummary[]> {
  return apiGet<AnalysisSummary[]>("/analyses");
}

export function deleteAnalysis(id: string): Promise<void> {
  return apiSend<void>("DELETE", `/analyses/${id}`);
}

export function extractResumeText(file: File): Promise<{ text: string; label: string }> {
  return apiUpload<{ text: string; label: string }>("/analyses/resume-text", file);
}

/**
 * The resume text a saved run scored, for building the tailored copy in the browser.
 *
 * Fetched on its own rather than with the analysis, because only the download in Resume
 * Edits needs the whole document.
 */
export function getAnalysisResumeText(analysisId: string): Promise<string> {
  return apiGet<{ text: string }>(`/analyses/${analysisId}/resume-text`).then((r) => r.text);
}

/**
 * Ask the evidence agent to search Experience for anything that could close this run's gaps.
 * Costs a model call per gap, so it only happens when the user asks for it.
 */
export function scanWorkspace(analysisId: string): Promise<GapSuggestion[]> {
  return apiSend<GapSuggestion[]>("POST", `/analyses/${analysisId}/workspace-scan`, {});
}

/**
 * Rewrite the resume lines behind requirements this run judged half proven.
 *
 * Partial rows only, and every suggestion is checked against the stored resume server
 * side, so nothing comes back that the candidate did not already write.
 */
export function suggestRewrites(analysisId: string): Promise<BulletRewrite[]> {
  return apiSend<BulletRewrite[]>("POST", `/analyses/${analysisId}/rewrites`, {});
}
