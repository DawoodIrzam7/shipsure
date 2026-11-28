"use client";

import { ProjectSubNav } from "@/components/projects/ProjectSubNav";
import { useProject } from "@/components/projects/ProjectProvider";
import { LocalStorageNotice } from "@/components/ui/LocalStorageNotice";
import { updateProjectMeta } from "@/lib/local-storage";
import { formatDateTime } from "@/lib/format-date";
import { useState } from "react";

export function ProjectShell({ children }: { children: React.ReactNode }) {
  const { projectId, project, projectLoaded, persist } = useProject();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  if (!projectLoaded) {
    return (
      <p className="text-sm text-slate-600" role="status">
        Loading project…
      </p>
    );
  }

  if (!project) {
    return (
      <div className="space-y-2 text-sm text-slate-600">
        <p>
          Project not found. It may have been deleted or is unavailable in this
          browser.
        </p>
        <p className="text-slate-500">
          Data is stored per browser origin — use the same host and port you
          used when creating the project (e.g.{" "}
          <span className="font-mono text-slate-700">localhost:3000</span>, not
          a different port).
        </p>
      </div>
    );
  }

  function startEdit() {
    setName(project!.meta.name);
    setDescription(project!.meta.description ?? "");
    setEditing(true);
  }

  function saveEdit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = updateProjectMeta(projectId, {
      name: trimmed,
      description: description.trim() || undefined,
    });
    if (next) persist(next);
    setEditing(false);
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-6">
        <div>
          {editing ? (
            <div className="space-y-2">
              <input
                className="input text-lg font-bold"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <textarea
                className="input min-h-[60px] text-sm"
                placeholder="Optional description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="flex gap-2">
                <button type="button" className="btn-primary text-sm" onClick={saveEdit}>
                  Save
                </button>
                <button
                  type="button"
                  className="btn-secondary text-sm"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="page-title">{project.meta.name}</h1>
              {project.meta.description && (
                <p className="mt-1 text-sm text-slate-600">
                  {project.meta.description}
                </p>
              )}
              <p className="mt-1 text-sm text-slate-500">
                {project.documents.length} documents · updated{" "}
                {formatDateTime(project.meta.updatedAt)}
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!editing && (
            <button type="button" className="btn-secondary" onClick={startEdit}>
              Edit project
            </button>
          )}
        </div>
      </header>

      <LocalStorageNotice compact />
      <ProjectSubNav projectId={projectId} />
      {children}
    </div>
  );
}