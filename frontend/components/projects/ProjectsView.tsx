"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { deleteProject, listProjects } from "@/lib/local-storage";
import { LocalStorageNotice } from "@/components/ui/LocalStorageNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatDateTime } from "@/lib/format-date";
import type { ProjectMeta } from "@/types";

export function ProjectsView() {
  const [projects, setProjects] = useState<ProjectMeta[]>([]);

  useEffect(() => {
    setProjects(listProjects());
  }, []);

  function remove(id: string) {
    if (!confirm("Delete this project and local analysis data?")) return;
    deleteProject(id);
    setProjects(listProjects());
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Projects"
        subtitle="Create workspaces, upload PDF evidence, and prepare for multi-agent analysis."
        actions={
          <Link href="/projects/new" className="btn-primary">
            Create project
          </Link>
        }
      />

      <LocalStorageNotice compact />

      {projects.length === 0 ? (
        <div className="card flex flex-col items-center px-8 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-100 to-indigo-100 text-2xl">
            ◎
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">
            No projects yet
          </h2>
          <p className="mt-2 max-w-sm text-sm text-slate-500">
            Start by creating a project and uploading your RFP, architecture, and
            estimate PDFs.
          </p>
          <Link href="/projects/new" className="btn-primary mt-6">
            Create your first project
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <article key={p.id} className="card-hover flex flex-col p-5">
              <Link
                href={`/projects/${p.id}`}
                className="text-lg font-bold text-slate-900 hover:text-cyan-800"
              >
                {p.name}
              </Link>
              {p.description && (
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                  {p.description}
                </p>
              )}
              <dl className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
                <div>
                  <dt className="font-semibold uppercase tracking-wide">
                    Documents
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold text-slate-800">
                    {p.documentCount}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold uppercase tracking-wide">
                    Updated
                  </dt>
                  <dd className="mt-0.5 text-sm text-slate-700">
                    {formatDateTime(p.updatedAt)}
                  </dd>
                </div>
              </dl>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <Link href={`/projects/${p.id}`} className="btn-primary text-xs">
                  Open workspace
                </Link>
                <Link
                  href={`/projects/${p.id}/upload`}
                  className="btn-secondary text-xs"
                >
                  Upload PDFs
                </Link>
                <button
                  type="button"
                  className="btn-danger text-xs"
                  onClick={() => remove(p.id)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}