"use client";

import { STORAGE_KEYS } from "@/lib/constants";
import { addImpactEntry } from "@/lib/impact-map";
import { readJson, writeJson } from "@/lib/storage-utils";
import type {
  AnalysisResult,
  ChangeImpactEntry,
  ProjectData,
  ProjectMeta,
  RecommendationSet,
} from "@/types";

export { canUseStorage, readJson, writeJson, corruptStorageKey } from "@/lib/storage-utils";

export function listProjects(): ProjectMeta[] {
  return readJson<ProjectMeta[]>(STORAGE_KEYS.projects, []);
}

export function saveProjectList(projects: ProjectMeta[]): void {
  writeJson(STORAGE_KEYS.projects, projects);
}

export function loadProject(id: string): ProjectData | null {
  return readJson<ProjectData | null>(STORAGE_KEYS.project(id), null);
}

export function saveProject(project: ProjectData): void {
  writeJson(STORAGE_KEYS.project(project.meta.id), project);

  const list = listProjects();
  const idx = list.findIndex((p) => p.id === project.meta.id);
  const meta = {
    ...project.meta,
    documentCount: project.documents.length,
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = meta;
  else list.unshift(meta);
  saveProjectList(list);
}

export function updateProjectMeta(
  id: string,
  patch: { name: string; description?: string }
): ProjectData | null {
  const project = loadProject(id);
  if (!project) return null;
  const next: ProjectData = {
    ...project,
    meta: {
      ...project.meta,
      ...patch,
      updatedAt: new Date().toISOString(),
    },
  };
  saveProject(next);
  return next;
}

export function deleteProject(id: string): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEYS.project(id));
  localStorage.removeItem(STORAGE_KEYS.analysis(id));
  localStorage.removeItem(STORAGE_KEYS.history(id));
  localStorage.removeItem(STORAGE_KEYS.impacts(id));
  localStorage.removeItem(STORAGE_KEYS.recommendations(id));
  saveProjectList(listProjects().filter((p) => p.id !== id));
}

export function loadAnalysis(projectId: string): AnalysisResult | null {
  return readJson<AnalysisResult | null>(
    STORAGE_KEYS.analysis(projectId),
    null
  );
}

export function saveAnalysis(result: AnalysisResult): void {
  writeJson(STORAGE_KEYS.analysis(result.projectId), result);
  const project = loadProject(result.projectId);
  if (project) {
    project.meta.lastAnalysisAt = result.createdAt;
    saveProject(project);
  }
}

/** Newest first. Entries from older builds (history key, oldest first) are appended read-only. */
export function loadImpacts(projectId: string): ChangeImpactEntry[] {
  const current = readJson<ChangeImpactEntry[]>(STORAGE_KEYS.impacts(projectId), []);
  const legacy = readJson<ChangeImpactEntry[]>(STORAGE_KEYS.history(projectId), []);
  return [...current, ...[...legacy].reverse()];
}

/** Adds or updates one entry without touching the baseline analysis. */
export function saveImpact(entry: ChangeImpactEntry): void {
  const entries = readJson<ChangeImpactEntry[]>(STORAGE_KEYS.impacts(entry.projectId), []);
  const idx = entries.findIndex((e) => e.id === entry.id);
  const next =
    idx >= 0 ? entries.map((e, i) => (i === idx ? entry : e)) : addImpactEntry(entries, entry);
  writeJson(STORAGE_KEYS.impacts(entry.projectId), next);
}

export function loadRecommendations(projectId: string): RecommendationSet | null {
  return readJson<RecommendationSet | null>(STORAGE_KEYS.recommendations(projectId), null);
}

/** Stored separately so generating recommendations never alters the analysis or ledger. */
export function saveRecommendations(set: RecommendationSet): void {
  writeJson(STORAGE_KEYS.recommendations(set.projectId), set);
}

export function storageContainsBase64Pdf(projectId: string): boolean {
  const raw = typeof window !== "undefined"
    ? localStorage.getItem(STORAGE_KEYS.project(projectId))
  : null;
  if (!raw) return false;
  return /data:application\/pdf;base64/i.test(raw);
}