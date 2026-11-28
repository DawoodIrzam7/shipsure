import type { ProjectData, ProjectDocument } from "@/types";

export function normalizeDocument(doc: ProjectDocument): ProjectDocument {
  return {
    ...doc,
    fileSizeBytes: doc.fileSizeBytes ?? 0,
    processingStatus:
      doc.processingStatus ?? (doc.lowTextWarning ? "warning" : "ready"),
  };
}

export function normalizeProjectDocuments(project: ProjectData): ProjectData {
  const needsNormalize = project.documents.some(
    (d) => d.fileSizeBytes === undefined || d.processingStatus === undefined
  );
  if (!needsNormalize) return project;
  return {
    ...project,
    documents: project.documents.map(normalizeDocument),
  };
}