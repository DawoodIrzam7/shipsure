"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { STORAGE_KEYS } from "@/lib/constants";
import {
  loadAnalysis,
  loadImpacts,
  loadProject,
  saveProject,
} from "@/lib/local-storage";
import type { AnalysisResult, ChangeImpactEntry, ProjectData } from "@/types";
import { normalizeProjectDocuments } from "@/lib/project-normalize";

type ProjectContextValue = {
  projectId: string;
  project: ProjectData | null;
  /** True after the first localStorage read for this projectId (client). */
  projectLoaded: boolean;
  analysis: AnalysisResult | null;
  history: ChangeImpactEntry[];
  refresh: () => void;
  persist: (next: ProjectData) => void;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const [project, setProject] = useState<ProjectData | null>(null);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<ChangeImpactEntry[]>([]);

  const refresh = useCallback(() => {
    const raw = loadProject(projectId);
    if (raw) {
      const normalized = normalizeProjectDocuments(raw);
      if (normalized !== raw) saveProject(normalized);
      setProject(normalized);
    } else setProject(null);
    setAnalysis(loadAnalysis(projectId));
    setHistory(loadImpacts(projectId));
    setProjectLoaded(true);
  }, [projectId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const keys = new Set([
      STORAGE_KEYS.project(projectId),
      STORAGE_KEYS.analysis(projectId),
      STORAGE_KEYS.history(projectId),
      STORAGE_KEYS.impacts(projectId),
    ]);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || keys.has(e.key)) refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [projectId, refresh]);

  const persist = useCallback((next: ProjectData) => {
    saveProject(next);
    setProject(next);
  }, []);

  const value = useMemo(
    () => ({
      projectId,
      project,
      projectLoaded,
      analysis,
      history,
      refresh,
      persist,
    }),
    [projectId, project, projectLoaded, analysis, history, refresh, persist]
  );

  return (
    <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
  );
}

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProject must be used within ProjectProvider");
  return ctx;
}