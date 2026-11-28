"use client";

import { useState } from "react";
import { DocumentLibrary } from "@/components/documents/DocumentLibrary";
import { useProject } from "@/components/projects/ProjectProvider";
import { loadProject } from "@/lib/local-storage";
import {
  removeDocumentFromProject,
  replaceDocument,
} from "@/lib/project-documents";

export default function DocumentLibraryPage() {
  const { projectId, project, persist } = useProject();
  const [error, setError] = useState<string | null>(null);

  if (!project) return null;

  async function handleReplace(id: string, file: File) {
    setError(null);
    const current = loadProject(projectId) ?? project;
    if (!current) return;
    try {
      persist(await replaceDocument(current, id, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Replace failed");
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="text-sm text-rose-600" role="alert">
          {error}
        </p>
      )}
      <DocumentLibrary
        projectId={projectId}
        documents={project.documents}
        onRemove={(id) => {
          const current = loadProject(projectId) ?? project;
          if (current) persist(removeDocumentFromProject(current, id));
        }}
        onReplace={handleReplace}
      />
    </div>
  );
}