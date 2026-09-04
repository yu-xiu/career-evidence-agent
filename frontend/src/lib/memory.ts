import { apiGet, apiSend, apiUploadMany } from "./api";

export type MemoryKind = "project" | "experience" | "skill" | "evidence";

export type MemoryEntry = {
  id: string;
  kind: MemoryKind;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  verified: boolean;
  createdAt: string;
};

export type MemoryEntryInput = {
  kind: MemoryKind;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
};

export function listMemory(): Promise<MemoryEntry[]> {
  return apiGet<MemoryEntry[]>("/memory");
}

export function createMemory(input: MemoryEntryInput): Promise<MemoryEntry> {
  return apiSend<MemoryEntry>("POST", "/memory", input);
}

export function updateMemory(id: string, input: Partial<MemoryEntryInput>): Promise<MemoryEntry> {
  return apiSend<MemoryEntry>("PATCH", `/memory/${id}`, input);
}

export function deleteMemory(id: string): Promise<void> {
  return apiSend<void>("DELETE", `/memory/${id}`);
}

/**
 * An entry read off a screenshot, waiting for the person to check it.
 *
 * Not saved yet, and it has no id for that reason. A screenshot crops and text can be
 * misread, so the draft is filled into the ordinary form and saved from there.
 */
export type MemoryDraft = {
  kind: MemoryKind;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
};

export function readScreenshots(files: File[]): Promise<MemoryDraft[]> {
  return apiUploadMany<MemoryDraft[]>("/memory/screenshots", "files", files);
}

/**
 * An ingested entry that looks like work already on file.
 *
 * Held back rather than filed, because the resemblance is judged by embedding similarity
 * and a wrong merge destroys real experience. The user decides.
 */
export type DuplicateCandidate = {
  id: string;
  kind: MemoryKind;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  /** Cosine similarity to `existing`, 0 to 1. */
  similarity: number;
  existing: MemoryEntry;
};

export type DuplicateAction = "merge" | "keep" | "discard";

export function listDuplicates(): Promise<DuplicateCandidate[]> {
  return apiGet<DuplicateCandidate[]>("/memory/duplicates");
}

export function resolveDuplicate(
  id: string,
  action: DuplicateAction,
): Promise<MemoryEntry | null> {
  return apiSend<MemoryEntry | null>("POST", `/memory/duplicates/${id}/resolve`, { action });
}

/**
 * Metadata helpers. The API stores kind-specific fields as free-form JSON.
 *
 * They take anything carrying metadata, because a saved entry and an unsaved draft read
 * the same fields.
 */
type HasMetadata = { metadata?: Record<string, unknown> };

export function meta(entry: HasMetadata, key: string): string {
  const value = entry.metadata?.[key];
  return typeof value === "string" ? value : "";
}

export function metaList(entry: HasMetadata, key: string): string[] {
  const value = entry.metadata?.[key];
  return Array.isArray(value) ? value.map(String) : [];
}
