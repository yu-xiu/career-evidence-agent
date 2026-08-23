import { apiGet, apiSend } from "./api";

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

/** Metadata helpers. The API stores kind-specific fields as free-form JSON. */
export function meta(entry: MemoryEntry, key: string): string {
  const value = entry.metadata?.[key];
  return typeof value === "string" ? value : "";
}

export function metaList(entry: MemoryEntry, key: string): string[] {
  const value = entry.metadata?.[key];
  return Array.isArray(value) ? value.map(String) : [];
}
