"use client";

import Link from "next/link";
import { useState } from "react";
import { PdfUpload } from "@/components/documents/PdfUpload";
import { useProject } from "@/components/projects/ProjectProvider";
import { loadProject } from "@/lib/local-storage";
import {
  addDocumentToProject,
  removeDocumentFromProject,
} from "@/lib/project-documents";
import type { ProjectDocument } from "@/types";

export default function ProjectUploadPage() {
  const { projectId, project, persist } = useProject();
  const [error, setError] = useState<string | null>(null);

  if (!project) return null;

  function handleAdd(doc: ProjectDocument) {
    setError(null);
    const current = loadProject(projectId) ?? project;
    if (!current) return;
    try {
      persist(addDocumentToProject(current, doc));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add document");
    }
  }

  function handleRemove(id: string) {
    const current = loadProject(projectId) ?? project;
    if (!current) return;
    persist(removeDocumentFromProject(current, id));
  }

  return (
    <div className="space-y-4">
      <PdfUpload
        onAdd={handleAdd}
        existingNames={project.documents.map((d) => d.name)}
      />
      {error && (
        <p className="text-sm text-rose-600" role="alert">
          {error}
        </p>
      )}
      {project.documents.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-cyan-100 bg-cyan-50/40 p-4">
          <p className="text-sm text-slate-700">
            {project.documents.length}{" "}
            {project.documents.length === 1 ? "document" : "documents"} ready.
            Next: let the five agents analyse them.
          </p>
          <Link href={`/projects/${projectId}/agents`} className="btn-primary">
            Run analysis →
          </Link>
        </div>
      )}
      {project.documents.length > 0 && (
        <section className="card divide-y divide-slate-100">
          <p className="px-4 py-3 text-sm font-medium">In this project</p>
          {project.documents.map((d) => (
            <div
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <span>{d.name}</span>
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => handleRemove(d.id)}
              >
                Remove
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}