"use client";

import { DocumentTextViewer } from "@/components/documents/DocumentTextViewer";
import { useProject } from "@/components/projects/ProjectProvider";
import { use } from "react";

export default function DocumentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; docId: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { docId } = use(params);
  const { page } = use(searchParams);
  const { projectId, project } = useProject();
  if (!project) return null;

  const document = project.documents.find((d) => d.id === docId);
  if (!document) {
    return (
      <p className="text-sm text-slate-600">Document not found in this project.</p>
    );
  }

  return (
    <DocumentTextViewer
      key={`${document.id}:${page ?? ""}`}
      projectId={projectId}
      document={document}
      initialPage={page ? Number(page) : undefined}
    />
  );
}
